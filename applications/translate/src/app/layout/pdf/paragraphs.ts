import type { Font, Glyph, Page } from './document';
import type { FlowPart } from './flows';
import { area, contains, height, join, overlap, rect, width, type Rect } from './geometry';
import type { Leader } from './leaders';
import { findLeaders } from './leaders';
import type { Link } from './links';
import { findLinks } from './links';

/** Room below a baseline, relative to the text size. */
export const DEEP = 0.25;
/** The box around a line above and below its baseline, relative to the text size. */
const UP = 0.8;
const DOWN = 0.22;
export const TAG = /<(\/?)x(\d+)>/g;
const BULLET = /^\s*(?:[•·▪◦‣●○■□–—*-]|\(?\p{Nd}{1,3}[.)]|\(?[a-zA-Z][.)]|\[\p{Nd}+\])\s/u;
const MARK = /^\s*(?:[•·▪◦‣●○■□–—*-]|\(?[\p{L}\p{N}_]{1,3}[.)])\s*$/u;
const HANGING = /^(?:und|oder|bzw|sowie|and|or|en|of|och|og|eller|ja|tai|et|ou|y|o|e|a|i|nebo|lub)(?![\p{L}\p{N}_])/u; // "Vor- und Nachname"

type Raise = 1 | 0 | -1;

export interface Style {
    kind: 'sans' | 'serif' | 'mono';
    bold: boolean;
    italic: boolean;
    color: number;
    /** 1: raised, as in m². -1: lowered, as in H₂O. */
    raise: Raise;
    under: boolean;
    /** The link these words belong to, by its position in the page's list, or -1. */
    link: number;
}
const styles = new Map<string, Style>(); // equal styles are the same object
function style(
    kind: Style['kind'] = 'sans',
    bold = false,
    italic = false,
    color = 0,
    raise: Raise = 0,
    under = false,
    link = -1
): Style {
    const key = `${kind}|${bold}|${italic}|${color}|${raise}|${under}|${link}`,
        had = styles.get(key);
    if (had) {
        return had;
    }
    const made = { kind, bold, italic, color, raise, under, link };
    styles.set(key, made);
    return made;
}

export const withoutLink = (s: Style) => style(s.kind, s.bold, s.italic, s.color, s.raise, s.under);

interface Span {
    font: Font;
    size: number;
    color: number;
    y: number;
    raise: Raise;
    under: boolean;
    link: number;
    text: string;
    box?: Rect;
    ops: Set<number>;
}
/** A stretch of text on one baseline, without wide gaps. */
export interface Seg {
    rect: Rect;
    spans: Span[];
    text: string;
    size: number;
    y: number;
    bold: boolean;
    /** Dots that follow, up to a page number. They are not part of the text. */
    leader?: Leader;
}
export interface Para {
    segs: Seg[];
    align: 'left' | 'center' | 'right';
    isJustified: boolean;
    /** How far the first line and the others start from the left edge. One of them is 0. */
    insets: [number, number];
    styles: Map<number, Style>;
    base: Style;
    source: string;
    target: string;
    size: number;
    pitch: number;
    room: Rect;
    left: number; // how far left a single line could reach
    key: string;
    /** Set when it is a part of a longer text: then the styles of its translation are the ones in here. */
    flow?: FlowPart;
}
/** A page with real text. */
export interface Sheet {
    page: Page;
    segs: Seg[];
    paras: Para[];
    lines: { rect: Rect; op: number }[];
} // lines: underlines and the commands that draw them

const max = <T>(xs: T[], by: (x: T) => number) => xs.reduce((a, b) => (by(b) > by(a) ? b : a));
const solid = (s: string) => s.trim().length;

function update(s: Seg): Seg {
    s.text = s.spans.map((x) => x.text).join('');
    const main = max(s.spans, (x) => solid(x.text));
    s.size = main.size;
    s.y = main.y;
    s.bold = s.spans.every((x) => x.font.bold || !solid(x.text));
    return s;
}

function family(f: Font): Style['kind'] {
    const low = f.name.toLowerCase(),
        sans = ['sans', 'arial', 'helvet', 'gothic', 'inter', 'roboto', 'calibri', 'verdana', 'segoe'].some((w) =>
            low.includes(w)
        );
    if (f.mono) {
        return 'mono';
    }
    return f.serif && !sans ? 'serif' : 'sans';
}
const look = (s: Span) => style(family(s.font), s.font.bold, s.font.italic, s.color, s.raise, s.under, s.link);
export const opsOf = (s: Seg) => new Set([...s.spans.flatMap((x) => [...x.ops]), ...(s.leader?.ops ?? [])]);
/** The document's font for each style of a paragraph: the one with the most letters, if there are several. */
export function fontsOf({ segs, flow }: Pick<Para, 'segs' | 'flow'>): Map<Style, Font> {
    if (flow) {
        return flow.fonts;
    }
    const weight = new Map<Style, Map<Font, number>>();
    for (const x of segs.flatMap((s) => s.spans)) {
        const own = weight.get(look(x)) ?? new Map<Font, number>();
        own.set(x.font, (own.get(x.font) ?? 0) + solid(x.text));
        weight.set(look(x), own);
    }
    return new Map([...weight].map(([k, own]) => [k, max([...own], (w) => w[1])[0]]));
}
export const leaderStyle = ({ glyph: { font, color } }: Leader) => style(family(font), font.bold, font.italic, color);

function close(segs: Seg[], spans: Span[]): void {
    const boxes = spans.flatMap((s) => s.box ?? []);
    if (!boxes.length) {
        return;
    }
    const r = boxes.reduce(join),
        made = update({ rect: r, spans, text: '', size: 0, y: 0, bold: false }),
        last = segs.at(-1),
        size = spans[0]!.size;
    // pieces of one line that the PDF stores separately
    if (
        last &&
        Math.abs(last.y - made.y) < 1.5 &&
        r.x0 >= last.rect.x1 &&
        r.x0 - last.rect.x1 < size * 0.6 &&
        Math.abs(last.size - size) < 0.5
    ) {
        if (r.x0 - last.rect.x1 > size * 0.12 && !last.text.endsWith(' ')) {
            last.spans.at(-1)!.text += ' ';
        }
        last.spans.push(...spans);
        last.rect = join(last.rect, r);
        update(last);
    } else {
        segs.push(made);
    }
}

/** Horizontal text runs; a gap as wide as the text is high starts a new one (table cells, labels). known: can the new fonts
 * show this symbol? If not, it stays where it is, as pictures from icon fonts do. */
export function segments(glyphs: Glyph[], known: (code: number) => boolean, links: Link[] = []): Seg[] {
    const segs: Seg[] = [];
    let cur: Span[] = [],
        base = 0,
        size = 0,
        end = 0;
    const finish = () => {
        close(segs, cur);
        cur = [];
    };
    const leaders = findLeaders(glyphs),
        linkOf = findLinks(links, glyphs);
    for (let i = 0; i < glyphs.length; i++) {
        const g = glyphs[i],
            found = leaders.get(i);
        if (found) {
            finish();
            const { leader } = found,
                title = segs.at(-1);
            if (
                title &&
                !title.leader &&
                Math.abs(title.y - leader.y) < title.size * 0.1 &&
                title.rect.x1 < leader.start + title.size * 0.2 &&
                leader.start - title.rect.x1 < title.size * 3
            ) {
                title.leader = leader;
                i = found.next - 1;
                continue;
            }
        }
        if (/^[\p{Co}\p{Cn}\p{So}]/u.test(g.c) && !known(g.c.codePointAt(0)!)) {
            finish();
            continue;
        }
        const blank = !g.c.trim();
        let raise: Raise = 0;
        const link = blank ? (cur.at(-1)?.link ?? -1) : linkOf[i];
        if (cur.length) {
            const gap = g.x0 - end,
                rise = base - g.y,
                near = -0.6 * size < gap && gap <= Math.max(size, 6);
            if (near && Math.abs(rise) < size * 0.12) {
                /* goes on */
            } else if (near && gap < size * 0.5 && g.size < size * 0.86 && -size * 0.35 < rise && rise < size * 0.65) {
                raise = rise > 0 ? 1 : -1;
            } else if (
                near &&
                gap < size * 0.5 &&
                size < g.size * 0.86 &&
                0 < -rise &&
                -rise < g.size * 0.65 &&
                cur.length === 1 &&
                solid(cur[0]!.text) < 4
            ) {
                cur[0]!.raise = 1; // the line starts with a raised number
                base = g.y;
                size = g.size;
            } else if (blank) {
                continue;
            } else {
                finish();
            }
        }
        if (!cur.length) {
            if (blank) {
                continue;
            }
            base = g.y;
            size = g.size;
            end = g.x0;
        }
        let last = cur.at(-1);
        if (
            !last ||
            last.font !== g.font ||
            last.color !== g.color ||
            last.raise !== raise ||
            last.link !== link ||
            Math.abs(last.size - g.size) > 0.2
        ) {
            cur.push(
                (last = {
                    font: g.font,
                    size: g.size,
                    color: g.color,
                    y: g.y,
                    raise,
                    link,
                    under: false,
                    text: '',
                    ops: new Set(),
                })
            );
        }
        const before = !last.text && cur.length > 1 ? cur.at(-2)! : last;
        if (g.x0 - end > g.size * (g.space ? 0.1 : 0.15) && !blank && before.text && !/\s$/.test(before.text)) {
            before.text += ' ';
        }
        last.text += blank ? ' ' : g.c;
        last.ops.add(g.op);
        if (!blank) {
            end = g.x1;
            const b = rect(g.x0, g.y - UP * g.size, g.x1, g.y + DOWN * g.size);
            last.box = last.box ? join(last.box, b) : b;
        }
    }
    finish();
    return segs;
}

/** A long line that breaks off, so that "1." at the start of the next one is a number and not an entry of a list. */
const isMidSentence = (p: Para, a: Seg, s: Seg) =>
    a.text.length > 45 &&
    /[\p{Ll},]$/u.test(a.text.trim()) &&
    !BULLET.test(p.segs[0].text) &&
    Math.abs(s.rect.x0 - a.rect.x0) < a.size * 0.3;

const isMono = (s: Seg) => s.spans.every((x) => x.font.mono || !solid(x.text));
/** Whole pages in a typewriter font, such as a screenplay, are text. On others, it marks code. */
const isMonoPage = (segs: Seg[]) => {
    const length = (some: Seg[]) => some.reduce((n, s) => n + solid(s.text), 0);
    return length(segs.filter(isMono)) > length(segs) * 0.5;
};

export const para = (segs: Seg[]): Para => ({
    segs,
    align: 'left',
    isJustified: false,
    insets: [0, 0],
    styles: new Map(),
    base: style(),
    source: '',
    target: '',
    size: 0,
    pitch: 1.2,
    room: rect(0, 0, 0, 0),
    left: 0,
    key: '',
});

export const whole = (p: Para) => p.segs.map((s) => s.rect).reduce(join);

function runIn(a: Seg, s: Seg): boolean {
    return (
        (a.spans.some((x) => x.font.bold) && s.spans.some((x) => x.font.bold)) ||
        (!a.bold && !s.bold) ||
        (a.bold &&
            !s.bold &&
            width(a.rect) > width(s.rect) * 0.6 &&
            !/[.:!?]$/.test(a.spans.at(-1)!.text.trim()) &&
            solid(a.spans.at(-1)!.text) > 0)
    );
}

/** Join lines that continue each other: same size, one line below, aligned, and the line above was full (the next word would
 * not have fitted), so headings, list entries and short lines stay apart. */
function paragraphs(segs: Seg[], dots: Rect[], hasCode: boolean): Para[] {
    const byHeight = [...segs].sort((a, b) => a.y - b.y),
        find = (y: number, after: boolean) => {
            let lo = 0,
                hi = byHeight.length;
            while (lo < hi) {
                const m = (lo + hi) >> 1;
                if (after ? byHeight[m]!.y <= y : byHeight[m]!.y < y) {
                    lo = m + 1;
                } else {
                    hi = m;
                }
            }
            return lo;
        };
    const around = (y: number, d: number) => byHeight.slice(find(y - d, false), find(y + d, true));
    // a table row: a number or a short value stands beside it
    const cell = (t: Seg) =>
        t.text.length < 45 && around(t.y, t.size * 0.12).some((o) => o !== t && solid(o.text) < 14);
    // its bullet or number is a piece of its own, or a small drawing, just to the left
    const listed = (t: Seg) =>
        dots.some((d) => {
            const g = t.rect.x0 - d.x1,
                m = (d.y0 + d.y1) / 2;
            return g >= 0 && g < t.size * 2.5 && t.rect.y0 < m && m < t.rect.y1;
        }) ||
        around(t.y, t.size * 0.4).some((o) => {
            const g = t.rect.x0 - o.rect.x1;
            return g >= 0 && g < t.size * 3 && MARK.test(o.text);
        });
    // a term whose explanation starts beside it, as in a glossary
    const explained = (t: Seg) =>
        around(t.y, t.size * 0.12).some((o) => o.rect.x0 > t.rect.x1 && o.rect.x0 - t.rect.x1 < t.size * 6);
    // the first line of a paragraph, when others near it start further left
    const indented = (t: Seg) =>
        around(t.y, t.size * 8).filter((o) => {
            const by = t.rect.x0 - o.rect.x0;
            return (
                by > t.size * 0.5 && by < t.size * 3 && Math.abs(o.size - t.size) < t.size * 0.07 && o.text.length > 45
            );
        }).length > 1;
    const colors = (t: Seg) => new Set(t.spans.filter((x) => solid(x.text)).map((x) => x.color));

    const paras: Para[] = [];
    const goesOn = (p: Para, s: Seg): boolean => {
        const a = p.segs.at(-1)!,
            { size } = s,
            step = s.y - a.y;
        if (
            a.leader ||
            Math.abs(a.size - size) > size * 0.07 ||
            !(size * 0.85 < step && step < size * (a.text.length > 45 ? 2.2 : 1.7)) ||
            (a.bold !== s.bold && !runIn(a, s))
        ) {
            return false;
        }
        if (
            (p.segs.length > 1 && Math.abs(step - (a.y - p.segs.at(-2)!.y)) > size * 0.35) ||
            (BULLET.test(s.text) && !isMidSentence(p, a, s)) ||
            listed(s) ||
            (width(s.rect) < width(a.rect) * 0.5 && explained(s) && !explained(a)) ||
            (p.segs.length === 1 &&
                Math.abs(s.rect.x0 - a.rect.x0) < size * 0.3 &&
                /[.!?:]["”’»)]*$/.test(a.text.trim()) &&
                indented(a) &&
                indented(s))
        ) {
            return false;
        }
        const ca = colors(a);
        if (![...colors(s)].some((c) => ca.has(c)) || (cell(a) && cell(s))) {
            return false;
        }
        const left = Math.min(...(p.segs.length > 1 ? p.segs.slice(1) : p.segs).map((x) => x.rect.x0)),
            r = whole(p),
            off = s.rect.x0 - left;
        const flush = Math.abs(off) < size * 0.5 || (p.segs.length === 1 && -size * 3 < off && off < size * 2.5);
        const centred =
            Math.abs(s.rect.x0 + s.rect.x1 - (a.rect.x0 + a.rect.x1)) < size * 0.8 &&
            Math.abs(s.rect.x0 - a.rect.x0) > size * 0.5;
        if (!flush && !centred) {
            return false;
        }
        // Each line of code is its own, and so is the text before and after it. Code inside a sentence may fill a line.
        if (hasCode && (isMono(a) || isMono(s))) {
            const isInside = isMono(a) ? !p.segs.every(isMono) : Math.abs(off) < size * 0.5;
            if (!isInside) {
                return false;
            }
        }
        const word = s.text.trim().split(/\s+/)[0]!,
            need = (word.length * width(s.rect)) / Math.max(s.text.length, 1) + size * 0.2;
        let column = r.x1;
        for (const o of around(a.y, size * 14)) {
            if (
                o.rect.x1 > column &&
                Math.abs(o.rect.x0 - left) < size * 2.5 &&
                Math.abs(o.size - size) < size * 0.07 &&
                o.rect.x0 < r.x1
            ) {
                column = o.rect.x1;
            }
        }
        if ((centred ? Math.max(0, width(s.rect) - width(a.rect)) : column - a.rect.x1) > need + size * 1.2) {
            return false;
        }
        p.segs.push(s);
        if (centred && !flush) {
            p.align = 'center';
        }
        return true;
    };
    for (const s of segs) {
        if (
            !paras
                .slice(-12)
                .reverse()
                .some((p) => goesOn(p, s))
        ) {
            paras.push(para([s]));
        }
    }
    return paras;
}

/**
 * The last word of a text: what comes after its last white space. Found from the end, a character at a time, because a
 * regular expression over the whole text takes time that grows with the square of its length.
 */
export const getLastWord = (text: string) => {
    let start = text.length;
    while (start > 0 && !/\s/.test(text[start - 1])) {
        start--;
    }
    return text.slice(start);
};

/**
 * A web address that goes on in the next line: "https://" + "example.com/a", "example.com/a/" + "b.html". Only the last
 * word before the break is looked at: an address has no spaces.
 */
export const isBrokenAddress = (before: string, after: string) => {
    const word = getLastWord(before);
    if (word.endsWith('://')) {
        return true;
    }
    // "//" or "www.", then at least the character it ends with, one of those an address breaks after
    const starts = [word.indexOf('//'), word.indexOf('www.')].map((at, index) =>
        at < 0 ? Infinity : at + [2, 4][index]
    );
    return Math.min(...starts) < word.length && /[/_=&?%-]$/.test(word) && /^\S*[./_=&?%]\S/.test(after);
};

/** Source text with formatting that differs from the paragraph's main style marked as <xN>. */
export function describe(p: Para): void {
    const weight = new Map<Style, number>(),
        numbers = new Map<Style, number>();
    for (const s of p.segs) {
        for (const x of s.spans) {
            weight.set(look(x), (weight.get(look(x)) ?? 0) + solid(x.text));
        }
    }
    const base = max([...weight], (w) => w[1])[0];
    let out = '',
        prev = base;
    p.segs.forEach((s, i) => {
        for (const x of s.spans) {
            const k = solid(x.text) ? look(x) : prev;
            if (k !== prev) {
                if (prev !== base) {
                    out += `</x${numbers.get(prev)}>`;
                }
                if (k !== base) {
                    if (!numbers.has(k)) {
                        numbers.set(k, numbers.size + 1);
                    }
                    out += `<x${numbers.get(k)}>`;
                }
                prev = k;
            }
            out += x.text;
        }
        const after = p.segs[i + 1]?.text;
        if (after === undefined) {
            return;
        }
        // Only the end of the text so far is looked at: it grows with every line.
        const hyphen = /\p{L}-$/u.test(out.slice(-3)) && !HANGING.test(after);
        if (hyphen && /^\p{Ll}/u.test(after)) {
            out = out.slice(0, -1);
        } // a word broken at the line end
        else if (!hyphen && !isBrokenAddress(out, after) && !/[\s぀-ヿ一-鿿]$/.test(out.slice(-1))) {
            out += ' ';
        }
    });
    if (prev !== base) {
        out += `</x${numbers.get(prev)}>`;
    }
    p.source = p.target = out.replace(/[ \t­]+/g, (m) => (m === '­' ? '' : ' ')).trim();
    p.base = base;
    p.styles = new Map([...numbers].map(([k, n]) => [n, k]));
    p.size = max(p.segs, (s) => s.text.length).size;
    const steps = p.segs.slice(1).map((s, i) => s.y - p.segs[i]!.y);
    p.pitch = steps.length
        ? Math.min(Math.max(steps.reduce((a, b) => a + b) / steps.length / p.size, 1.05), 1.9)
        : 1.15;
    p.key = `${Math.round(p.size * 2)}|${base.bold}|${base.kind}`;
}

const leaderRect = ({ start, end, y, glyph: { size } }: Leader) => rect(start, y - UP * size, end, y + DOWN * size);

/** Indents, and whether both edges are straight. Two lines alone don't tell: they go by the paragraphs around them. */
function edges(paras: Para[]): void {
    const columns: Rect[] = [];
    for (const p of paras) {
        const [first, ...others] = p.segs;
        if (p.align !== 'left' || !others.length) {
            continue;
        }
        const r = whole(p),
            rest = Math.min(...others.map((s) => s.rect.x0));
        const indent = first.rect.x0 - rest;
        if (Math.abs(indent) > p.size * 0.5) {
            p.insets = [first.rect.x0 - r.x0, rest - r.x0];
        }
        const ends = p.segs.slice(0, -1).filter((s) => Math.abs(s.rect.x1 - r.x1) < p.size * 0.12).length;
        if (p.segs.length > 3 && ends >= (p.segs.length - 1) * 0.8) {
            p.isJustified = true;
            columns.push(r);
        }
    }
    for (const p of paras) {
        const r = whole(p);
        if (p.align === 'left' && p.segs.length > 1 && !p.isJustified) {
            p.isJustified =
                p.segs.slice(0, -1).every((s) => Math.abs(s.rect.x1 - r.x1) < p.size * 0.12) &&
                columns.some((column) => Math.abs(column.x1 - r.x1) < p.size * 0.15);
        }
    }
}

/** The space each paragraph may use: to the next text, box edge or page margin, on the side it can grow to. */
function rooms(page: Page, paras: Para[], segs: Seg[]): void {
    const upright: { x: number; a: number; b: number }[] = [],
        level: { y: number; a: number; b: number }[] = [];
    for (const { rect: r } of page.drawings) {
        const w = width(r),
            h = height(r);
        if (h > 3) {
            upright.push({ x: r.x0, a: r.y0, b: r.y1 }, ...(w > 3 ? [{ x: r.x1, a: r.y0, b: r.y1 }] : []));
        }
        if (w > 3) {
            level.push({ y: r.y0, a: r.x0, b: r.x1 }, ...(h > 3 ? [{ y: r.y1, a: r.x0, b: r.x1 }] : []));
        }
    }
    if (!segs.length) {
        return;
    }
    let marginL = Infinity,
        marginR = -Infinity;
    for (const s of segs) {
        marginL = Math.min(marginL, s.rect.x0);
        marginR = Math.max(marginR, s.rect.x1);
    }
    const blocks = page.images.filter((b) => area(b) < page.width * page.height * 0.6);
    for (const p of paras) {
        const r = whole(p),
            own = new Set(p.segs),
            walls = [
                ...segs
                    .filter((s) => !own.has(s))
                    .flatMap((s) => [s.rect, ...(s.leader ? [leaderRect(s.leader)] : [])]),
                ...blocks.filter((b) => !contains(b, r)),
            ];
        const leader = p.segs.at(-1)!.leader;
        let left = marginL,
            right = marginR;
        for (const w of walls) {
            if (w.y0 < r.y1 - 1 && w.y1 > r.y0 + 1) {
                if (w.x0 >= r.x1 - 1) {
                    right = Math.min(right, w.x0 - p.size * 0.6);
                }
                if (w.x1 <= r.x0 + 1) {
                    left = Math.max(left, w.x1 + p.size * 0.6);
                }
            }
        }
        for (const { x, a, b } of upright) {
            if (a < r.y1 && b > r.y0) {
                if (x >= r.x1 - 1) {
                    right = Math.min(right, x - 2.5);
                }
                if (x <= r.x0 + 1) {
                    left = Math.max(left, x + 2.5);
                }
            }
        }
        if (leader) {
            // Room for the title and at least two dots
            right = Math.min(right, leader.end - leader.step * 2);
        } else if (p.segs.length === 1) {
            const tall = upright.filter((e) => e.a < r.y0 + 2 && e.b > r.y1 - 2),
                after = new Map<string, number>(); // the nearest edge to the right, by its top and bottom
            for (const { x, a, b } of tall) {
                if (x > r.x1) {
                    after.set(`${a}|${b}`, Math.min(x, after.get(`${a}|${b}`) ?? x));
                }
            }
            const gapL = r.x0 - left,
                gapR = right - r.x1,
                boxes = tall.flatMap((e) =>
                    e.x < r.x0 && after.has(`${e.a}|${e.b}`) ? [[e.x, after.get(`${e.a}|${e.b}`)!] as const] : []
                );
            if (boxes.length) {
                const [x0, x1] = boxes.reduce((m, b) => (b[1] - b[0] < m[1] - m[0] ? b : m));
                if (Math.abs(r.x0 - x0 - (x1 - r.x1)) < 2.5 && r.x0 - x0 > 1) {
                    p.align = 'center';
                    left = Math.max(left, x0 + 2);
                    right = Math.min(right, x1 - 2);
                }
            }
            if (p.align === 'left') {
                let ends = 0,
                    starts = 0;
                for (const s of segs) {
                    if (!own.has(s) && Math.abs(s.rect.y0 - r.y0) < p.size * 8) {
                        if (Math.abs(s.rect.x1 - r.x1) < 1) {
                            ends++;
                        }
                        if (Math.abs(s.rect.x0 - r.x0) < 1) {
                            starts++;
                        }
                    }
                }
                if (ends > starts && gapL > p.size && p.segs[0].text.length <= 40) {
                    p.align = 'right';
                } else if (Math.abs((r.x0 + r.x1) / 2 - page.width / 2) < 2 && gapL > p.size * 2 && gapR > p.size * 2) {
                    p.align = 'center';
                }
            }
        }
        let x0 = p.align === 'left' ? r.x0 : Math.min(r.x0, left),
            x1 = p.align === 'right' ? r.x1 : Math.max(r.x1, right);
        if (p.align === 'center') {
            const m = (r.x0 + r.x1) / 2,
                half = Math.min(m - x0, x1 - m);
            x0 = m - half;
            x1 = m + half;
        }
        if (p.segs.length > 1 && p.align === 'left' && !leader) {
            x1 = p.isJustified ? r.x1 - 1 : Math.min(x1, Math.max(r.x1, r.x0 + width(r) * 1.04));
        }
        let below = page.height - 18;
        for (const w of walls) {
            if (w.y0 >= r.y1 - 1.5 && w.x0 < x1 && w.x1 > x0) {
                below = Math.min(below, w.y0 - 1);
            }
        }
        for (const { y, a, b } of level) {
            if (y >= r.y1 - 1 && a < x1 && b > x0) {
                below = Math.min(below, y - 1.5);
            }
        }
        p.left = left;
        p.room = rect(
            x0,
            r.y0,
            x1 + 1,
            Math.max(r.y1 + p.size * 0.15, Math.min(below, r.y1 + p.size * p.pitch * Math.max(1, p.segs.length * 0.5)))
        );
    }
}

/** Underlines are separate line drawings in a PDF: note them on their text and return them for removal. */
function underlines(page: Page, segs: Seg[]): { rect: Rect; op: number }[] {
    const found: { rect: Rect; op: number }[] = [];
    for (const { rect: r, op } of page.drawings) {
        if (op === undefined || height(r) > 2 || width(r) < 3) {
            continue;
        }
        const m = (r.y0 + r.y1) / 2,
            s = segs.find(
                (s) => s.y - s.size * 0.15 < m && m < s.y + s.size * 0.4 && r.x0 > s.rect.x0 - 2 && r.x1 < s.rect.x1 + 2
            );
        if (!s) {
            continue;
        }
        for (const x of s.spans) {
            if (x.box && Math.min(x.box.x1, r.x1) - Math.max(x.box.x0, r.x0) > width(x.box) * 0.5) {
                x.under = true;
            }
        }
        found.push({ rect: r, op });
    }
    return found;
}

/**
 * Code stays as it is: "done" would become "fertig". A term in a typewriter font, as in a glossary, is translated: it
 * stands at the margin, without signs and without other code around it.
 */
function isCode(s: Seg, segs: Seg[]): boolean {
    if (!isMono(s)) {
        return false;
    }
    const margin = Math.min(...segs.flatMap((o) => (isMono(o) ? [] : [o.rect.x0])));
    return (
        /[^\p{L}\p{N}\s.,'’()-]/u.test(s.text) ||
        s.rect.x0 > margin + s.size * 1.2 ||
        segs.some((o) => o !== s && isMono(o) && Math.abs(Math.abs(o.y - s.y) - s.size * 1.2) < s.size * 0.4)
    );
}

export function scanned(page: Page): boolean {
    const all = rect(0, 0, page.width, page.height);
    return page.images.reduce((s, b) => s + area(overlap(b, all)), 0) >= area(all) * 0.6 && page.glyphs.length < 25;
}

export function sheet(page: Page, known: (code: number) => boolean): Sheet {
    const segs = segments(page.glyphs, known, page.links),
        lines = underlines(page, segs);
    const dots = page.drawings
        .map((d) => d.rect)
        .filter((r) => width(r) > 1 && width(r) < 12 && height(r) > 1 && height(r) < 12);
    const hasCode = !isMonoPage(segs);
    const paras = paragraphs(segs, dots, hasCode).filter(
        (p) =>
            p.segs.reduce((n, s) => n + (s.text.match(/\p{L}/gu)?.length ?? 0), 0) > 1 &&
            !(hasCode && isCode(p.segs[0], segs))
    );
    paras.forEach(describe);
    edges(paras);
    rooms(page, paras, segs);
    return { page, segs, paras, lines };
}
