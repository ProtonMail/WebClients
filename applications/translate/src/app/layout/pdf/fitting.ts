import type { Rect } from './geometry';
import { width } from './geometry';
import type { Para } from './paragraphs';
import { DEEP, whole } from './paragraphs';
import type { Atom, Density, Space } from './typeset';
import { DENSEST, DENSITIES, fits, shrink, toMeasure, wrap } from './typeset';

export interface PlacedText {
    paragraph: Para;
    /** With whole words, with divided ones, or both. The last one takes the least room. */
    texts: Atom[][];
    room: Rect;
    align: Para['align'];
}

export interface Setting {
    text: Atom[];
    size: number;
    /** Distance of the lines, compared with the original */
    tightness: number;
    density: Density;
}

/** Lines this close together, relative to the text size, are still easy to read. */
const MIN_PITCH = 1.2;
const MIN_TIGHTNESS = 0.84;
const MIN_SIZE = 0.8;
/** Texts that fit this well look as large as the original. */
const ALMOST = 0.97;
/**
 * From here on, smaller letters stand out. Shorter wordings can lose a nuance, so they are only for texts that would have
 * to be smaller than this.
 */
const STANDS_OUT = 0.88;

/** A text that goes on elsewhere ends where the original did. */
const getBottom = ({ segs, size, flow }: Para, room: Rect) =>
    flow && !flow.isLast ? segs[segs.length - 1].y + size * DEEP : room.y1;

const toSpace = ({ paragraph, room }: PlacedText, tightness: number) => ({
    width: width(room),
    height: getBottom(paragraph, room) - paragraph.segs[0].y,
    insets: paragraph.insets,
    pitch: paragraph.pitch * tightness,
});

/** How much smaller a translation has to be, when everything else was tried */
const getFit = (placed: PlacedText, tightness = 1) =>
    shrink(placed.texts[placed.texts.length - 1], placed.paragraph.size, toSpace(placed, tightness), DENSEST);

export const placeText = (paragraph: Para, texts: Atom[][]): PlacedText => {
    const { segs, size, pitch, room, align, left, source } = paragraph;
    const placed = { paragraph, texts, room, align };
    if (segs.length > 1) {
        return placed;
    }
    // Stay on one line if at all possible. A sentence goes on below or gets smaller.
    const { y } = segs[0];
    const line = { ...placed, room: { ...room, y1: y + size * (DEEP + 0.15) } };
    if (segs[0].leader) {
        return line;
    }
    const isSentence = source.length > 40;
    const goesOnBelow = isSentence && room.y1 - y > size * (pitch + DEEP) * 0.9;
    const box = whole(paragraph);
    if (!isSentence && align === 'left' && box.x0 - left > size * 4 && getFit(line) < 0.92) {
        // Short texts, such as table cells, may be aligned to the right.
        line.align = 'right';
        line.room = { ...line.room, x0: left, x1: box.x1 + 1 };
    }
    return getFit(line) < (goesOnBelow ? 0.92 : 0.75) ? { ...line, room: { ...line.room, y1: room.y1 } } : line;
};

/**
 * Chooses how texts are set. What is hard to see comes first: narrower spaces and letters, divided words, then closer
 * lines, and smaller letters last. Texts of one style get one common size, which keeps the document even. Only those far longer than the rest
 * get smaller than that.
 */
export const chooseSettings = (texts: PlacedText[]): Map<PlacedText, Setting> => {
    const groups = new Map<string, PlacedText[]>();
    for (const placed of texts) {
        const { key } = placed.paragraph;
        groups.set(key, [...(groups.get(key) ?? []), placed]);
    }
    const settings = new Map<PlacedText, Setting>();
    for (const group of groups.values()) {
        const getLow = (tightness: number) =>
            group.map((placed) => getFit(placed, tightness)).sort((a, b) => a - b)[Math.floor(group.length / 6)];
        const pitch = Math.min(...group.map(({ paragraph }) => paragraph.pitch));
        const tightest = Math.max(MIN_TIGHTNESS, Math.min(1, MIN_PITCH / pitch));
        const tightness = [1, 0.96, 0.92, 0.88].find((step) => step > tightest && getLow(step) > ALMOST) ?? tightest;
        const common = Math.max(MIN_SIZE, getLow(tightness));
        for (const placed of group) {
            const size = placed.paragraph.size * Math.min(common, getFit(placed, tightness));
            const space = toSpace(placed, tightness);
            const ways = placed.texts.flatMap((text) => DENSITIES.map((density) => ({ text, density })));
            const way = ways.find(({ text, density }) => fits(text, size, space, density)) ?? ways[ways.length - 1];
            settings.set(placed, { ...way, size, tightness });
        }
    }
    return settings;
};

/** The next part always keeps a few words. */
const MIN_LEFT = 4;

/** Words that fill a place. One that would be divided goes to the next. */
const countFilling = (text: Atom[], size: number, space: Space, density: Density) => {
    const rows = wrap(text, toMeasure(space.width, space.insets, size, density));
    const maxRows = Math.max(1, Math.floor(((space.height + 0.2) / size - DEEP) / space.pitch) + 1);
    let count = rows.slice(0, maxRows).reduce((sum, row) => sum + row.length, 0);
    while (count > 1 && text[count - 1].hyphen) {
        count--;
    }
    return count;
};

/** Lets a text run through several places, as large as possible: each is filled before the next one gets the rest. */
export const runThrough = (parts: PlacedText[]) => {
    const space = parts.flatMap(({ texts }) => texts[0]).find(({ gap }) => gap > 0);
    const words = parts.flatMap(({ texts: [text] }, index) =>
        text.map((atom, at) =>
            space && index < parts.length - 1 && at === text.length - 1
                ? { ...atom, space: space.space, gap: space.gap }
                : atom
        )
    );
    for (let share = 1; share > MIN_SIZE / 2; share -= 0.02) {
        for (const density of DENSITIES) {
            let rest = words;
            const texts = parts.map((part, index) => {
                const after = parts.length - 1 - index;
                const size = part.paragraph.size * share;
                const count = after
                    ? Math.min(countFilling(rest, size, toSpace(part, 1), density), rest.length - after * MIN_LEFT)
                    : rest.length;
                const own = rest.slice(0, Math.max(count, 1));
                rest = rest.slice(own.length);
                return own;
            });
            const last = parts[parts.length - 1];
            if (fits(texts[texts.length - 1], last.paragraph.size * share, toSpace(last, 1), density)) {
                parts.forEach((part, index) => {
                    part.texts = [texts[index]];
                });
                return;
            }
        }
    }
};

/** When the sizes are known, the last line of each part is filled up with the next words. */
export const fillUp = (parts: [PlacedText, Setting][]) => {
    parts.slice(0, -1).forEach(([placed, setting], index) => {
        const [, next] = parts[index + 1];
        const words = [...setting.text, ...next.text];
        const { size, tightness, density } = setting;
        const count = Math.min(countFilling(words, size, toSpace(placed, tightness), density), words.length - MIN_LEFT);
        if (count > setting.text.length) {
            setting.text = words.slice(0, count);
            next.text = words.slice(count);
        }
    });
};

/** The part of a translation that has room in the size of the original. 1: all of it */
export const getShare = (placed: PlacedText) => {
    const tightness = 0.94;
    if (getFit(placed, tightness) > STANDS_OUT) {
        return 1;
    }
    const text = placed.texts[placed.texts.length - 1];
    const count = countFilling(text, placed.paragraph.size, toSpace(placed, tightness), DENSEST);
    const getWidth = (some: Atom[]) => some.reduce((sum, { width: own, gap }) => sum + own + gap, 0);
    return Math.min(getWidth(text.slice(0, count)) / getWidth(text), getFit(placed, tightness));
};
