/**
 * The fonts a PDF brings along. They contain only the letters of the original text, so a translation needs some they don't
 * have: an ü is built from their u and the dots of another letter, and what can't be built comes from a bundled font, in
 * the same height. These extra letters go into a small font of their own.
 */
import type { Drawing } from './cff';
import type { Font, Glyph } from './document';
import type { FontFile } from './fonts';
import type { Outline } from './outlines';
import { getBundledOutline, getExtent, getInk, merge, place, removeDot, subtract } from './outlines';
import type { StoredFont } from './storedFonts';

export class ExtraFont {
    readonly font: Font;
    readonly drawings: (Drawing & { letters: string })[] = [];

    /** Bytes per letter: 1 if the letters are stored as drawings, like those of the font they belong to. */
    readonly codeSize: 1 | 2;

    constructor(font: Font, codeSize: 1 | 2) {
        this.font = font;
        this.codeSize = codeSize;
    }

    get isFull() {
        return this.codeSize === 1 && this.drawings.length === 255;
    }

    /** Returns the letter's number. */
    add(letters: string, outline: Outline, width: number) {
        return this.drawings.push({ letters, outline, width });
    }
}

/** Lengths are thousandths of the font size. */
export interface Letter {
    font: FontFile | StoredFont | ExtraFont;
    code: number;
    letters: string;
    width: number;
    /** How far the next letter is */
    moves: number;
    shift: number;
}

interface Known extends Pick<Letter, 'font' | 'code' | 'width'> {
    outline?: Outline;
}

/** More than this, and the text would look patched. */
const MAX_BORROWED_SHARE = 0.1;
/** Letters of translated text that are enough to tell. */
const ENOUGH = 600;
const LOW = /^[acemnorsuvwxzı]$/;
const ACCENTS = /\p{M}+$/u;

const getMedian = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1];
const split = (char: string) => {
    const [base, ...marks] = char.normalize('NFD');
    return { base, marks: marks.join('') };
};

const hasSameStyle = (a: Font, b: Font) =>
    a.bold === b.bold && a.italic === b.italic && a.mono === b.mono && a.serif === b.serif;

export class OriginalFont {
    private readonly font: Font;
    private readonly known: Map<string, Known>;
    private readonly gaps: Map<string, number>;
    private readonly usualGap: number;
    private readonly usualWidth: number;
    private readonly space: number;
    private readonly bundled: FontFile;
    private extra: ExtraFont;
    private readonly added = new Map<string, Known & { base?: string }>();
    private readonly ratios = new Map<string, [number, number]>();
    private readonly borrowed = new Set<string>();

    constructor(font: Font, { known, gaps, spaces }: Collected, bundled: FontFile) {
        this.font = font;
        this.known = known;
        this.gaps = new Map([...gaps].map(([pair, all]) => [pair, getMedian(all)]));
        this.usualGap = getMedian([...this.gaps.values()]) ?? 0;
        this.usualWidth = known.values().next().value!.width;
        this.space = font.mono ? this.usualWidth : Math.min(Math.max(getMedian(spaces) ?? 280, 200), 400);
        this.bundled = bundled;
        const isDrawn = [...known.values()].some((letter) => 'drawn' in letter.font);
        this.extra = new ExtraFont(font, isDrawn ? 1 : 2);
    }

    /** How many letters the document has in this font */
    get size() {
        return this.known.size;
    }

    /** Whether a text could change from one font to the other without standing out */
    isLike(other: OriginalFont) {
        if (!hasSameStyle(this.font, other.font)) {
            return false;
        }
        const shared = [...this.known].flatMap(([char, own]) => {
            const theirs = other.known.get(char);
            return own.outline && theirs?.outline
                ? { ink: getInk(own.outline) / getInk(theirs.outline), width: own.width / theirs.width }
                : [];
        });
        const isClose = (ratio: number | undefined) => ratio !== undefined && ratio > 0.85 && ratio < 1.18;
        return isClose(getMedian(shared.map(({ ink }) => ink))) && isClose(getMedian(shared.map(({ width }) => width)));
    }

    set(text: string): Letter[] {
        // Marks such as soft hyphens are not to be seen.
        const chars = Array.from(text.normalize('NFC').replace(/\p{C}/gu, ''));
        const out: (Letter & { last: string; first: string })[] = [];
        for (let at = 0; at < chars.length;) {
            const length = [3, 2].find((count) => this.isLigature(chars.slice(at, at + count))) ?? 1;
            const letters = chars.slice(at, at + length).join('');
            const { font, code, width, base } = this.find(letters);
            out.push({
                font,
                code,
                letters,
                width,
                moves: width,
                shift: 0,
                first: base ?? letters[0],
                last: base ?? letters.slice(-1),
            });
            at += length;
        }
        // Letters are as close to each other as in the original.
        out.forEach((letter, index) => {
            const next = out[index + 1];
            if (next && /\S/.test(letter.letters) && /\S/.test(next.letters)) {
                letter.moves += this.gaps.get(letter.last + next.first) ?? this.usualGap;
            }
        });
        return out;
    }

    /** Letters that would have to come from another font. */
    countBorrowed(text: string) {
        return Array.from(text.normalize('NFC')).filter((char) => {
            if (/[\s\p{C}]/u.test(char)) {
                return false;
            }
            this.find(char);
            return this.borrowed.has(char);
        }).length;
    }

    /** Where the original has an fi in one piece, the translation has it too. */
    private isLigature(chars: string[]) {
        return chars.length > 1 && this.known.has(chars.join('')) && !this.gaps.has(chars[0] + chars[1]);
    }

    private find(letters: string): Known & { base?: string } {
        const found = this.known.get(letters) ?? this.added.get(letters);
        if (found) {
            return found;
        }
        const made = this.make(letters);
        this.added.set(letters, made);
        return made;
    }

    private make(char: string): Known & { base?: string } {
        if (/\s/.test(char)) {
            return this.known.get(' ') ?? this.addExtra(' ', [], this.space);
        }
        if (char === '‑' && this.known.has('-')) {
            return this.known.get('-')!;
        }
        return this.build(char) ?? this.borrow(char);
    }

    private addExtra(letters: string, outline: Outline, width: number): Known {
        if (this.extra.isFull) {
            this.extra = new ExtraFont(this.font, this.extra.codeSize);
        }
        return { font: this.extra, code: this.extra.add(letters, outline, width), width, outline };
    }

    private getOwnOutline(char: string) {
        return this.known.get(char)?.outline;
    }

    /** The letter under an accent: i and j lose their dot. */
    private getBase(base: string, marks: string, getOutline: (char: string) => Outline | undefined) {
        const isAbove = !/[̣-̨̱]/.test(marks);
        if (isAbove && (base === 'i' || base === 'j')) {
            const outline = getOutline(base);
            return getOutline(base === 'i' ? 'ı' : 'ȷ') ?? (outline && removeDot(outline));
        }
        return getOutline(base);
    }

    private build(char: string) {
        const { base, marks } = split(char);
        const letter = this.known.get(base);
        const own = marks && this.getBase(base, marks, (other) => this.getOwnOutline(other));
        if (!letter || !own) {
            return undefined;
        }
        const getSource = (other: string, isOwn: boolean) => {
            const getOutline = (letters: string) =>
                isOwn ? this.getOwnOutline(letters) : getBundledOutline(this.bundled, letters);
            const under = split(other).base;
            return {
                outline: getOutline(other),
                under: this.getBase(under, marks, getOutline),
                scale: isOwn ? 1 : this.getRatios(base)[1],
                wider: isOwn || other !== char ? 0 : this.getBundledWidth(other) - this.getBundledWidth(under),
            };
        };
        // The same accent on another letter of this font is best. In the bundled font, not every letter is drawn as two.
        const isSimilar = (other: string) => LOW.test(split(other).base) === LOW.test(base);
        const donors = [...this.known.keys()].filter((other) => split(other).marks === marks);
        const bundledDonors = Array.from(LOW.test(base) ? 'eouczn' : 'EOUCZN', (other) =>
            (other + marks).normalize('NFC')
        );
        const sources = [
            ...donors
                .toSorted((a, b) => Number(isSimilar(b)) - Number(isSimilar(a)))
                .map((other) => getSource(other, true)),
            ...[char, ...bundledDonors.filter((other) => other.length === 1)].map((other) => getSource(other, false)),
        ];
        for (const { outline, under, scale, wider } of sources) {
            const accent = outline && under && subtract(outline, under);
            if (!accent) {
                continue;
            }
            const [from, to, mark] = [getExtent(under), getExtent(own), getExtent(accent)];
            const center = (mark.x0 + mark.x1) / 2;
            const middle = (from.x0 + from.x1) / 2;
            const isBeside = center > from.x1 || center > middle + (from.x1 - from.x0) * 0.2;
            const dx = isBeside ? to.x1 - from.x1 * scale : (to.x0 + to.x1) / 2 - middle * scale;
            const isAbove = (mark.y0 + mark.y1) / 2 > (from.y0 + from.y1) / 2;
            const dy = isAbove ? to.y1 - from.y1 * scale : 0;
            const width = this.font.mono ? letter.width : letter.width + Math.max(wider, 0) * scale;
            return { ...this.addExtra(char, merge(own, place(accent, [scale, scale], dx, dy)), width), base };
        }
        return undefined;
    }

    private borrow(char: string) {
        this.borrowed.add(char);
        const ratios = this.getRatios(char);
        const outline = getBundledOutline(this.bundled, char) ?? [];
        const width = this.getBundledWidth(char) * ratios[0];
        const own = this.font.mono ? this.usualWidth : width;
        return this.addExtra(char, place(outline, ratios, (own - width) / 2, 0), own);
    }

    private getBundledWidth(char: string) {
        const { shaper, face } = this.bundled;
        return (shaper.glyphHAdvance(shaper.nominalGlyph(char.codePointAt(0)!) ?? 0) * 1000) / face.upem;
    }

    /** How wide and how high letters like this one are, compared with the bundled font */
    private getRatios(char: string) {
        const isLow = LOW.test(split(char).base);
        const key = isLow ? 'low' : 'high';
        let ratios = this.ratios.get(key);
        if (!ratios) {
            const compare = (pattern: RegExp) =>
                [...this.known].flatMap(([other, { outline, width }]) => {
                    const bundled = pattern.test(other) && outline && getBundledOutline(this.bundled, other);
                    return bundled
                        ? { x: width / this.getBundledWidth(other), y: getExtent(outline).y1 / getExtent(bundled).y1 }
                        : [];
                });
            const own = compare(isLow ? LOW : /^[A-Zbdhkl0-9]$/);
            const all = own.length ? own : compare(/^[A-Za-z0-9]$/);
            // Wider letters would be bolder too.
            ratios = [Math.min(getMedian(all.map(({ x }) => x)) ?? 1, 1), getMedian(all.map(({ y }) => y)) ?? 1];
            this.ratios.set(key, ratios);
        }
        return ratios;
    }
}

interface Collected {
    known: Map<string, Known>;
    /** Between two letters, beside their widths */
    gaps: Map<string, number[]>;
    /** Between two words */
    spaces: number[];
}

interface Seen {
    /** How often each code showed these letters. Commands PDFium reads differently than we do are outvoted. */
    codes: Map<string, Map<number, number>>;
    outlines: Map<string, Outline | undefined>;
}

/** What is known about the fonts of a document. Kept apart from the document, as previews are set in copies of it. */
export class Originals {
    private readonly seen = new Map<Font, Map<StoredFont, Seen>>();
    private readonly gaps = new Map<Font, Pick<Collected, 'gaps' | 'spaces'>>();
    private readonly ready = new Map<Font, OriginalFont | undefined>();
    private readonly chosen = new Map<Font, OriginalFont | FontFile>();

    note(
        font: Font,
        stored: StoredFont,
        glyphs: Glyph[],
        codes: number[],
        getOutline: (char: string, code: number) => Outline | undefined
    ) {
        const all = this.seen.get(font) ?? new Map<StoredFont, Seen>();
        this.seen.set(font, all);
        const seen = all.get(stored) ?? { codes: new Map(), outlines: new Map() };
        all.set(stored, seen);
        const { gaps, spaces } = this.gaps.get(font) ?? { gaps: new Map<string, number[]>(), spaces: [] };
        this.gaps.set(font, { gaps, spaces });
        glyphs.forEach(({ c, x0, size, y, space }, index) => {
            const votes = seen.codes.get(c) ?? new Map<number, number>();
            votes.set(codes[index], (votes.get(codes[index]) ?? 0) + 1);
            seen.codes.set(c, votes);
            if (!seen.outlines.has(c)) {
                seen.outlines.set(c, /^[\p{L}\p{N}]$/u.test(c) ? getOutline(c, codes[index]) : undefined);
            }
            const before = glyphs[index - 1];
            if (!before || before.y !== y || !/\S/.test(c) || !/\S/.test(before.c)) {
                return;
            }
            const gap = ((x0 - before.x0) / size) * 1000 - stored.getWidth(codes[index - 1]);
            if (space) {
                spaces.push(gap);
            } else if (Math.abs(gap) < 150) {
                const pair = before.c.slice(-1) + c[0];
                const all = gaps.get(pair) ?? [];
                all.push(gap);
                gaps.set(pair, all);
            }
        });
    }

    /** Undefined if it can't be used. */
    get(font: Font, bundled: FontFile): OriginalFont | undefined {
        if (!this.ready.has(font)) {
            const known = this.join(font);
            this.ready.set(font, known && new OriginalFont(font, { known, ...this.gaps.get(font)! }, bundled));
        }
        return this.ready.get(font);
    }

    /**
     * What to set texts in that had this font. Once there was enough text to tell, the answer stays, so that pages don't
     * change their font while they are watched.
     */
    choose(font: Font, texts: string[], bundled: FontFile): OriginalFont | FontFile {
        const had = this.chosen.get(font);
        if (had) {
            return had;
        }
        const all = texts.join('').replace(/\s/g, '');
        const own = this.get(font, bundled);
        const hasEnough = (original: OriginalFont) => original.countBorrowed(all) <= all.length * MAX_BORROWED_SHARE;
        const getOther = () =>
            [...this.seen.keys()]
                // Fonts of one style have the same bundled font: the letters they lack come from it.
                .filter((other) => hasSameStyle(other, font))
                .flatMap((other) => this.get(other, bundled) ?? [])
                .filter((other) => other !== own && own?.isLike(other) && hasEnough(other))
                .toSorted((a, b) => b.size - a.size)[0];
        const best = own && hasEnough(own) ? own : (getOther() ?? bundled);
        if (all.length >= ENOUGH) {
            this.chosen.set(font, best);
        }
        return best;
    }

    /** The letters of all fonts with this name. Undefined if they are different fonts: then their widths differ. */
    private join(font: Font) {
        const known = new Map<string, Known>();
        for (const [stored, { codes, outlines }] of this.seen.get(font) ?? []) {
            for (const [letters, votes] of codes) {
                const [code] = [...votes].reduce((best, vote) => (vote[1] > best[1] ? vote : best));
                const width = stored.getWidth(code);
                const had = known.get(letters);
                // Several signs are read as a hyphen.
                if (had && Math.abs(had.width - width) > 2 && letters !== '-') {
                    return undefined;
                }
                if (!had && (width > 0 || ACCENTS.test(letters))) {
                    known.set(letters, { font: stored, code, width, outline: outlines.get(letters) });
                }
            }
        }
        return known.size ? known : undefined;
    }
}
