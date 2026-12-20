import type { PDFRef } from '@cantoo/pdf-lib';
import { Buffer, Feature, shape as run } from 'harfbuzzjs';

import type { Document } from './document';
import { embedFont } from './embedFont';
import type { CutFont, FontFile } from './fonts';
import type { Rect } from './geometry';
import { rect } from './geometry';
import type { Hyphenate } from './hyphenation';
import type { Leader } from './leaders';
import { OriginalFont, type Letter } from './originals';
import { DEEP, type Para, type Style } from './paragraphs';

const SUP = 0.68,
    RISE = 0.34, // raised text: size and height, relative to the text size
    DROP = -0.14; // lowered text
/** Wider gaps than this, relative to the text size, look worse than an uneven edge. */
const MAX_STRETCH = 0.55;

export type Face = OriginalFont | FontFile;
interface Piece {
    face: Face;
    style: Style;
    glyphs: Letter[];
    width: number;
} // width relative to the paragraph's size
/** What must stay on one line, and the space after it. */
export interface Atom {
    pieces: Piece[];
    width: number;
    space: Piece[];
    gap: number;
    /** Shown when a line ends here, in the middle of a word */
    hyphen?: Piece;
}
export type Run = readonly [string, Style];

const off = [new Feature('liga', 0), new Feature('clig', 0)],
    cache = new Map<FontFile, Map<string, Letter[]>>();
function shape(font: Face, text: string): Letter[] {
    if (font instanceof OriginalFont) {
        return font.set(text);
    }
    let known = cache.get(font);
    if (!known) {
        cache.set(font, (known = new Map()));
    }
    const had = known.get(text);
    if (had) {
        return had;
    }
    const b = new Buffer();
    b.addText(text);
    b.guessSegmentProperties();
    run(font.shaper, b, off);
    const g = b.getGlyphInfosAndPositions(),
        k = 1000 / font.face.upem;
    const made = g.map((x, i) => ({
        font,
        code: x.codepoint,
        moves: x.xAdvance! * k,
        width: font.shaper.glyphHAdvance(x.codepoint) * k,
        shift: x.xOffset! * k,
        letters: text.slice(x.cluster, g[i + 1]?.cluster ?? text.length),
    }));
    if (known.size > 20_000) {
        known.clear();
    }
    known.set(text, made);
    return made;
}

export function atoms(runs: Run[], getFace: (style: Style) => Face, hyphenate?: Hyphenate): Atom[] {
    const chars = runs.flatMap(([text, st]) => Array.from(text.normalize('NFC'), (c) => [c, st] as const)),
        out: Atom[] = [];
    let word: (typeof chars)[number][] = [];
    const pieces = (cs: typeof word): Piece[] => {
        const joined: [string, Style][] = [];
        for (const [c, st] of cs) {
            if (joined.at(-1)?.[1] === st) {
                joined.at(-1)![0] += c;
            } else {
                joined.push([c, st]);
            }
        }
        return joined.map(([text, st]) => {
            const face = getFace(st),
                glyphs = shape(face, text);
            return {
                face,
                style: st,
                glyphs,
                width: (glyphs.reduce((s, g) => s + g.moves, 0) / 1000) * (st.raise ? SUP : 1),
            };
        });
    };
    const total = (ps: Piece[]) => ps.reduce((s, p) => s + p.width, 0);
    const add = (letters: typeof word, gap: typeof word, hyphen?: Piece) => {
        const a = pieces(letters),
            s = pieces(gap);
        out.push({ pieces: a, width: total(a), space: s, gap: total(s), hyphen });
    };
    const close = (gap: typeof word) => {
        // Code stays in one piece.
        const isCode = word.some(([, { kind }]) => kind === 'mono');
        const parts = (!isCode && hyphenate?.(word.map(([c]) => c).join(''))) || [];
        let from = 0;
        for (const part of parts.slice(0, -1)) {
            const to = from + Array.from(part).length;
            add(word.slice(from, to), [], pieces([['-', word[to - 1]![1]]])[0]);
            from = to;
        }
        add(word.slice(from), gap);
        word = [];
    };
    chars.forEach(([c, st], i) => {
        if (/\s/.test(c) && c !== '\u00a0' && c !== '\u202f') {
            if (word.length && (':;!?»'.includes(chars[i + 1]?.[0] ?? ' ') || word.at(-1)![0] === '«')) {
                word.push(['\u00a0', st]);
            } // French sets these apart, but not on a line of their own
            else if (word.length) {
                // Spaces of a typewriter font are wide: beside other text, they take its width.
                let at = i + 1;
                while (chars[at] && /\s/.test(chars[at][0])) {
                    at++;
                }
                const next = chars[at]?.[1];
                close([[' ', st.kind === 'mono' && next && next.kind !== 'mono' ? next : st]]);
            }
            return;
        }
        word.push([c, st]);
        const after = chars[i + 1]?.[0];
        if (after === undefined || /\s/.test(after)) {
            return;
        }
        if ('-–/'.includes(c) && /\p{L}/u.test(after) && word.length > 3) {
            close([]);
        }
    });
    if (word.length) {
        close([]);
    }
    return out;
}

/** Width, and how far the first row and the others start inside it. Relative to the text size. */
export interface Measure {
    room: number;
    insets: [number, number];
    /** Width of the spaces, compared with the usual one */
    spaces: number;
}

/** Text can take a little less room without looking different: 1 is the usual width of spaces and letters. */
export interface Density {
    spaces: number;
    letters: number;
}
/** From loose to dense. Typesetting programs go further with the spaces, but not with the letters. */
export const DENSITIES: Density[] = [
    { spaces: 1, letters: 1 },
    { spaces: 0.9, letters: 1 },
    { spaces: 0.8, letters: 1 },
    { spaces: 0.8, letters: 0.975 },
];
export const DENSEST = DENSITIES[DENSITIES.length - 1];

export const toMeasure = (
    width: number,
    insets: [number, number],
    size: number,
    { spaces, letters }: Density = DENSITIES[0]
): Measure => ({
    room: width / size / letters,
    insets: [insets[0] / size / letters, insets[1] / size / letters],
    spaces,
});
const getInset = ({ insets }: Measure, row: number) => insets[row ? 1 : 0];

export function wrap(text: Atom[], measure: Measure): Atom[][] {
    const rows: Atom[][] = [[]];
    let used = 0;
    for (const a of text) {
        const width = a.width + (a.hyphen?.width ?? 0);
        if (rows.at(-1)!.length && used + width > measure.room - getInset(measure, rows.length - 1)) {
            rows.push([]);
            used = 0;
        }
        rows.at(-1)!.push(a);
        used += a.width + a.gap * measure.spaces;
    }
    return rows;
}
/** A space with more room, relative to the text size. */
const widen = (space: Piece, by: number): Piece => {
    if (!by || !space.glyphs.length) {
        return space;
    }
    const [first, ...others] = space.glyphs;
    const scale = space.style.raise ? SUP : 1;
    return {
        ...space,
        width: space.width + by,
        glyphs: [{ ...first, moves: first.moves + (by * 1000) / scale }, ...others],
    };
};
const wide = (row: Atom[], { spaces }: Measure) =>
    row.length
        ? row.reduce((s, a) => s + a.width + a.gap * spaces, 0) -
          row.at(-1)!.gap * spaces +
          (row.at(-1)!.hyphen?.width ?? 0)
        : 0;

/** Rows a text takes, and where the last one ends, relative to the text size. */
export const measureRows = (text: Atom[], measure: Measure) => {
    const rows = wrap(text, measure);
    return { count: rows.length, end: getInset(measure, rows.length - 1) + wide(rows.at(-1)!, measure) };
};

/** Where a text has to fit: the room from its first baseline down, and the distance of its lines */
export interface Space {
    width: number;
    height: number;
    insets: [number, number];
    pitch: number;
}

export function fits(text: Atom[], size: number, { width, height, insets, pitch }: Space, density: Density): boolean {
    const measure = toMeasure(width, insets, size, density),
        rows = wrap(text, measure),
        widest = Math.max(...rows.map((row, n) => getInset(measure, n) + wide(row, measure)));
    return widest * size * density.letters <= width + 0.2 && ((rows.length - 1) * pitch + DEEP) * size <= height + 0.2;
}

/** How much smaller than size this has to be set to fit */
export function shrink(text: Atom[], size: number, space: Space, density: Density): number {
    let k = 1;
    while (k > 0.3 && !fits(text, size * k, space, density)) {
        k -= 0.02;
    }
    return k;
}

/** Collects the letters used in a document; finish() embeds the fonts. */
export class Writer {
    private readonly doc: Document;
    private readonly fonts = new Map<
        Letter['font'],
        { name: string; ref: PDFRef; seen: Map<number, { width: number; letters: string }> }
    >();
    private readonly prefix: string;
    /** Where the words of links were set, on the page as seen, since this was last emptied. */
    linked: { link: number; place: Rect }[] = [];

    constructor(doc: Document) {
        this.doc = doc;
        this.prefix = doc.getFreeFontPrefix();
    }

    /** Drawing commands for a paragraph. y: its first baseline, on the page as seen. `used` gets the fonts this needs. */
    paragraph(
        text: Atom[],
        { x0, x1, y }: { x0: number; x1: number; y: number },
        { size, pitch, density, pageHeight }: { size: number; pitch: number; density: Density; pageHeight: number },
        { align, insets, isJustified, flow }: Pick<Para, 'align' | 'insets' | 'isJustified' | 'flow'>,
        used: Record<string, PDFRef>
    ): string {
        const out: string[] = [],
            n3 = (v: number) => v.toFixed(3),
            measure = toMeasure(x1 - x0, insets, size, density),
            // How wide the text's units are on the page
            unit = size * density.letters;
        let ink = -1;
        wrap(text, measure).forEach((row, n, rows) => {
            const inset = getInset(measure, n),
                free = measure.room - inset - wide(row, measure),
                gaps = row.slice(0, -1).filter((a) => a.gap > 0).length,
                // The last row ends where the text ends, unless it goes on elsewhere.
                isFull = n < rows.length - 1 || (flow && !flow.isLast),
                stretch = isJustified && isFull && gaps && free / gaps < MAX_STRETCH ? free / gaps : 0,
                line = y + n * size * pitch,
                pieces = row.flatMap((a, i) =>
                    i < row.length - 1
                        ? [...a.pieces, ...a.space.map((space) => widen(space, stretch - a.gap * (1 - density.spaces)))]
                        : [...a.pieces, ...(a.hyphen ? [a.hyphen] : [])]
                );
            let x = x0 + (inset + free * { left: 0, center: 0.5, right: 1 }[align]) * unit;
            for (let i = 0; i < pieces.length;) {
                const { face, style: st } = pieces[i]!,
                    same: Piece[] = [];
                while (pieces[i]?.face === face && pieces[i]!.style === st) {
                    same.push(pieces[i++]!);
                }
                const w = same.reduce((s, q) => s + q.width, 0) * unit,
                    s = st.raise ? size * SUP : size,
                    lift = { '1': RISE, '0': 0, '-1': DROP }[`${st.raise}`] * size,
                    base = pageHeight - line;
                const { color } = st;
                if (ink !== color) {
                    ink = color;
                    out.push([16, 8, 0].map((k) => n3(((color >> k) & 255) / 255)).join(' ') + ' rg');
                }
                const shown = this.show(
                    same.flatMap((q) => q.glyphs),
                    s,
                    used
                );
                out.push(`BT 1 0 0 1 ${n3(x)} ${n3(base + lift)} Tm ${shown} ET`);
                if (st.under) {
                    out.push(`${n3(x)} ${n3(base - size * 0.13)} ${n3(w)} ${n3(Math.max(size * 0.055, 0.4))} re f`);
                }
                if (st.link >= 0) {
                    this.linked.push({ link: st.link, place: rect(x, line - size * 0.8, x + w, line + size * 0.22) });
                }
                x += w;
            }
        });
        const scaled = density.letters === 1 ? [] : [`${n3(density.letters * 100)} Tz`];
        return [...scaled, ...out, ...(scaled.length ? ['100 Tz'] : [])].join('\n') + '\n';
    }

    /** Dots from a title to its page number. y is counted from the bottom of the page. */
    leader(
        { char, step, glyph: { size } }: Leader,
        { color: ink }: Style,
        face: Face,
        from: { x: number; count: number },
        y: number,
        used: Record<string, PDFRef>
    ) {
        const [dot] = shape(face, char),
            n3 = (v: number) => v.toFixed(3),
            color = [16, 8, 0].map((k) => n3(((ink >> k) & 255) / 255)).join(' '),
            moves = (step / size) * 1000,
            dots = this.show(Array<Letter>(from.count).fill({ ...dot, moves }), size, used);
        return `${color} rg BT 1 0 0 1 ${n3(from.x)} ${n3(y)} Tm ${dots} ET\n`;
    }

    private font(f: Letter['font'], used: Record<string, PDFRef>) {
        let had = this.fonts.get(f);
        if (!had) {
            const { context } = this.doc.file;
            had = {
                name: `${this.prefix}${this.fonts.size}`,
                ref: 'ref' in f ? f.ref : context.register(context.obj({ Type: 'Font' })),
                seen: new Map(),
            };
            this.fonts.set(f, had);
        }
        used[had.name] = had.ref;
        return had;
    }

    private show(glyphs: Letter[], size: number, used: Record<string, PDFRef>): string {
        const out: string[] = [];
        for (let i = 0; i < glyphs.length;) {
            const { font } = glyphs[i]!,
                { name, seen } = this.font(font, used),
                digits = 'codeSize' in font ? font.codeSize * 2 : 4,
                parts: string[] = [];
            let run = '';
            const flush = (by: number) => {
                if (run) {
                    parts.push(`<${run}>`);
                }
                parts.push(by.toFixed(1));
                run = '';
            };
            for (; glyphs[i]?.font === font; i++) {
                const { code, moves, width, shift, letters } = glyphs[i]!;
                if (!seen.has(code)) {
                    seen.set(code, { width, letters });
                }
                if (Math.abs(shift) > 0.5) {
                    flush(-shift);
                }
                run += code.toString(16).padStart(digits, '0');
                const d = width - moves + shift;
                if (Math.abs(d) > 0.5) {
                    flush(d);
                }
            }
            if (run) {
                parts.push(`<${run}>`);
            }
            out.push(`/${name} ${size.toFixed(3)} Tf [${parts.join(' ')}] TJ`);
        }
        return out.join(' ');
    }

    finish(cut: CutFont): void {
        let count = 0;
        for (const [font, { ref, seen }] of this.fonts) {
            // Those of the document are in it already.
            if (!('ref' in font)) {
                embedFont(this.doc, ref, font, seen, count++, cut);
            }
        }
    }
}
