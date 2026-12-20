/**
 * Sentences that are cut off at the end of a page or a column and go on in the next. They are translated in one piece, as
 * their halves make no sense on their own, and divided again where the first page is full.
 */
import type { Font } from './document';
import { width } from './geometry';
import type { Para, Sheet, Style } from './paragraphs';
import { TAG, fontsOf, whole, withoutLink } from './paragraphs';

export interface Flow {
    parts: { sheet: Sheet; paragraph: Para }[];
    /** All of it, with one numbering for the styles */
    source: string;
}

export interface FlowPart {
    id: number;
    index: number;
    isLast: boolean;
    base: Style;
    styles: Map<number, Style>;
    fonts: Map<Style, Font>;
}

const END_OF_SENTENCE = /[.!?:;…。！？][\p{Pe}\p{Pf}"'”’]*$/u;
/** Shorter texts are more likely headings, labels or entries of a list. */
const MIN_LENGTH = 40;
/** It is sent in one request. */
const MAX_LENGTH = 6000;

const getPlain = (text: string) => text.replace(TAG, '').trim();

const isCutOff = (paragraph: Para, next: Para) => {
    const { segs, source, align, size } = paragraph;
    const last = segs[segs.length - 1];
    const text = getPlain(source);
    if (align !== 'left' || segs.some(({ leader }) => leader) || END_OF_SENTENCE.test(text)) {
        return false;
    }
    // The last line of a paragraph is rarely full. One that is cut off always is.
    const { x0, x1 } = whole(paragraph);
    // Without straight edges, there can be room for a long word.
    const gap = size * (paragraph.isJustified ? 2 : 7);
    const isFull = segs.length > 1 ? last.rect.x1 > x1 - gap : x1 - x0 > width(whole(next)) * 0.85;
    return isFull && text.length > MIN_LENGTH;
};

const goesOn = ({ segs, source, insets, align, size }: Para, from: Para) => {
    const text = getPlain(source);
    // What is left of a sentence has an end. Labels have none.
    const hasEnd = /[.!?:;…。！？]/.test(text) || text.length > MIN_LENGTH * 2;
    if (align !== 'left' || segs.some(({ leader }) => leader) || !hasEnd) {
        return false;
    }
    // Nouns and names have capitals too. Then it has to look like the middle of a paragraph: the first line isn't indented.
    const isIndented = insets[0] > size * 0.5;
    return /^\p{Ll}/u.test(text) || (/^[\p{L}\p{N}([„“"'‘«]/u.test(text) && !isIndented && from.isJustified);
};

const join = (parts: Para[]) => {
    const { base } = parts[0];
    const styles = new Map<number, Style>();
    const add = (style: Style) => {
        styles.set(styles.size + 1, style);
        return styles.size;
    };
    let source = '';
    for (const part of parts) {
        const numbers = new Map([...part.styles].map(([number, style]) => [number, add(style)]));
        let text = part.source.replace(TAG, (_, slash: string, number: string) =>
            numbers.has(Number(number)) ? `<${slash}x${numbers.get(Number(number))}>` : ''
        );
        if (part.base !== base) {
            const number = add(part.base);
            text = `<x${number}>${text}</x${number}>`;
        }
        // A word can be cut off too.
        source =
            /\p{L}-$/u.test(source) && /^\p{Ll}/u.test(text) ? source.slice(0, -1) + text : `${source} ${text}`.trim();
    }
    return { base, styles, source };
};

/** Headers and footers: the same words at the same height of several pages, apart from numbers */
const findRunningLines = (sheets: Sheet[]) => {
    const getKey = ({ segs, source }: Para) => `${Math.round(segs[0].y / 2)} ${getPlain(source).replace(/\d+/g, '#')}`;
    const counts = new Map<string, number>();
    for (const paragraph of sheets.flatMap(({ paras }) => paras)) {
        counts.set(getKey(paragraph), (counts.get(getKey(paragraph)) ?? 0) + 1);
    }
    return (paragraph: Para) => paragraph.segs.length < 3 && counts.get(getKey(paragraph))! > 1;
};

export const findFlows = (sheets: Sheet[]): Flow[] => {
    const isRunning = findRunningLines(sheets);
    const all = sheets.flatMap((sheet) =>
        sheet.paras.filter((paragraph) => !isRunning(paragraph)).map((paragraph) => ({ sheet, paragraph }))
    );
    const flows: Flow[] = [];
    const flowOf = new Map<Para, Flow>();
    all.forEach((from, index) => {
        // The next text in the same style. Notes and captions lie in between.
        const next = all.slice(index + 1).find(({ paragraph }) => paragraph.key === from.paragraph.key);
        if (!next) {
            return;
        }
        const isNextPage = next.sheet.page.number === from.sheet.page.number + 1;
        const isNextColumn =
            next.sheet === from.sheet &&
            next.paragraph.segs[0].y < from.paragraph.segs[from.paragraph.segs.length - 1].y;
        if (
            !(isNextPage || isNextColumn) ||
            !isCutOff(from.paragraph, next.paragraph) ||
            !goesOn(next.paragraph, from.paragraph)
        ) {
            return;
        }
        // A long paragraph can fill a whole page in between.
        const flow = flowOf.get(from.paragraph) ?? { parts: [from], source: '' };
        const length = [...flow.parts, next].reduce((sum, { paragraph }) => sum + paragraph.source.length, 0);
        if (length > MAX_LENGTH) {
            return;
        }
        if (flow.parts.length === 1) {
            flows.push(flow);
            flowOf.set(from.paragraph, flow);
        }
        flow.parts.push(next);
        flowOf.set(next.paragraph, flow);
    });
    flows.forEach((flow, id) => {
        const paragraphs = flow.parts.map(({ paragraph }) => paragraph);
        const { base, styles, source } = join(paragraphs);
        const fonts = new Map(paragraphs.toReversed().flatMap((paragraph) => [...fontsOf(paragraph)]));
        flow.source = source;
        flow.parts.forEach(({ sheet, paragraph }, index) => {
            // Links belong to their page.
            const own = new Set(
                flow.parts
                    .filter((part) => part.sheet === sheet)
                    .flatMap((part) => [part.paragraph.base, ...part.paragraph.styles.values()])
            );
            const toOwn = (style: Style) => (own.has(style) ? style : withoutLink(style));
            paragraph.flow = {
                id,
                index,
                isLast: index === flow.parts.length - 1,
                base: toOwn(base),
                styles: new Map([...styles].map(([number, style]) => [number, toOwn(style)])),
                fonts: new Map(
                    [...fonts].flatMap(([style, font]) => [
                        [style, font],
                        [toOwn(style), font],
                    ])
                ),
            };
        });
    });
    return flows;
};

/** Divides a text with tags between words. Each share is a part of its length. Tags that are open go on in the next part. */
export const divide = (text: string, shares: number[]): string[] => {
    const words = text.match(/\S+\s*|\s+/g) ?? [];
    const total = getPlain(text).length;
    const parts = shares.map(() => '');
    const open: string[] = [];
    let length = 0;
    let index = 0;
    let end = shares[0] * total;
    for (const word of words) {
        const own = word.replace(TAG, '').length;
        if (index < shares.length - 1 && length + own / 2 > end) {
            parts[index] += open
                .toReversed()
                .map((number) => `</x${number}>`)
                .join('');
            index++;
            end += shares[index] * total;
            parts[index] += open.map((number) => `<x${number}>`).join('');
        }
        parts[index] += word;
        length += own;
        for (const [, slash, number] of word.matchAll(TAG)) {
            if (!slash) {
                open.push(number);
            } else if (open.includes(number)) {
                open.length = open.lastIndexOf(number);
            }
        }
    }
    return parts.map((part) => part.trim());
};

/** Gives each paragraph about as much of the translation as it had of the original. */
export const setFlow = ({ parts }: Flow, translation: string) => {
    const lengths = parts.map(({ paragraph }) => getPlain(paragraph.source).length);
    const total = lengths.reduce((sum, length) => sum + length, 0);
    const texts = divide(
        translation,
        lengths.map((length) => length / total)
    );
    parts.forEach(({ paragraph }, index) => {
        paragraph.target = texts[index];
    });
};
