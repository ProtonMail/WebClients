import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFString } from '@cantoo/pdf-lib';

import type { Glyph, Page } from './document';
import type { Matrix, Rect } from './geometry';
import { box, contains, height, inverse, join, rect } from './geometry';

/** What lies over words and has to move with them: links, and the marks of readers. */
const FOLLOWING = ['Link', 'Highlight', 'Underline', 'StrikeOut', 'Squiggly'].map((name) => PDFName.of(name));
const RECT = PDFName.of('Rect');
const QUADS = PDFName.of('QuadPoints');

export interface Link {
    dict: PDFDict;
    /** Where it lies on the page as seen: one box per line. */
    places: Rect[];
}

const getNumbers = (array: PDFArray | undefined) =>
    array?.asArray().flatMap((_, i) => {
        const value = array.lookup(i);
        return value instanceof PDFNumber ? value.asNumber() : [];
    }) ?? [];

export const readLinks = (annotations: PDFArray | undefined, view: Matrix): Link[] => {
    const links: Link[] = [];
    for (let i = 0; i < (annotations?.size() ?? 0); i++) {
        const dict = annotations!.lookup(i);
        if (!(dict instanceof PDFDict) || !FOLLOWING.some((name) => dict.lookup(PDFName.of('Subtype')) === name)) {
            continue;
        }
        const area = getNumbers(dict.lookupMaybe(RECT, PDFArray));
        const quads = getNumbers(dict.lookupMaybe(QUADS, PDFArray));
        const places: Rect[] = [];
        for (let at = 0; at + 8 <= quads.length; at += 8) {
            const [xs, ys] = [0, 1].map((axis) => [0, 2, 4, 6].map((corner) => quads[at + corner + axis]));
            places.push(box(view, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)));
        }
        if (!places.length && area.length === 4) {
            places.push(box(view, area[0], area[1], area[2], area[3]));
        }
        if (places.length) {
            links.push({ dict, places });
        }
    }
    return links;
};

const findLink = (links: Link[], { x0, x1, y, size }: Glyph): number => {
    const [x, middle] = [(x0 + x1) / 2, y - size * 0.3];
    const point = rect(x, middle, x, middle);
    return links.findIndex(({ places }) => places.some((place) => contains(place, point)));
};

/**
 * The link each letter belongs to, as its position in the list, or -1. Links are rarely drawn to the letter: a word
 * belongs to one when most of it does.
 */
export const findLinks = (links: Link[], glyphs: Glyph[]): number[] => {
    if (!links.length) {
        return glyphs.map(() => -1);
    }
    const found = glyphs.map((glyph) => findLink(links, glyph));
    const isWord = ({ c }: Glyph) => /[\p{L}\p{N}]/u.test(c);
    for (let start = 0; start < glyphs.length; start++) {
        let end = start;
        while (end < glyphs.length && isWord(glyphs[end]) && glyphs[end].y === glyphs[start].y) {
            end++;
        }
        if (end - start > 1) {
            const word = found.slice(start, end);
            const middle = [...word].sort((a, b) => a - b)[Math.floor(word.length / 2)];
            const isMost = word.filter((link) => link === middle).length * 2 > word.length;
            found.fill(isMost ? middle : -1, start, end);
        }
        start = Math.max(start, end - 1);
    }
    return found;
};

export const moveLink = ({ dict }: Link, words: Rect[], { view }: Page) => {
    const rows: Rect[] = [];
    for (const word of words) {
        const row = rows.findIndex((other) => Math.abs(other.y1 - word.y1) < height(word) * 0.4);
        if (row >= 0) {
            rows[row] = join(rows[row], word);
        } else {
            rows.push(word);
        }
    }
    const { context } = dict;
    const toUser = inverse(view);
    const places = rows.map((row) => box(toUser, row.x0, row.y0, row.x1, row.y1));
    const whole = places.reduce(join);
    const round = (value: number) => Number(value.toFixed(2));
    dict.set(RECT, context.obj([whole.x0, whole.y0, whole.x1, whole.y1].map(round)));
    const isMark = dict.lookup(PDFName.of('Subtype')) !== FOLLOWING[0];
    if (places.length > 1 || isMark) {
        // Top left, top right, bottom left, bottom right, as readers expect it
        const corners = places.flatMap(({ x0, y0, x1, y1 }) => [x0, y1, x1, y1, x0, y0, x1, y0]);
        dict.set(QUADS, context.obj(corners.map(round)));
    } else {
        dict.delete(QUADS);
    }
    if (isMark) {
        // It shows the mark at its old place. Readers draw a new one.
        dict.delete(PDFName.of('AP'));
    }
};

export const readBookmarks = (catalog: PDFDict): { title: string; set: (title: string) => void }[] => {
    const NEXT = PDFName.of('Next');
    const FIRST = PDFName.of('First');
    const TITLE = PDFName.of('Title');
    const found: ReturnType<typeof readBookmarks> = [];
    const seen = new Set<PDFDict>();
    const visit = (first: PDFDict | undefined) => {
        for (let item = first; item && !seen.has(item); item = item.lookupMaybe(NEXT, PDFDict)) {
            seen.add(item);
            const own = item;
            const title = own.lookup(TITLE);
            if (title instanceof PDFString || title instanceof PDFHexString || title instanceof PDFName) {
                found.push({
                    title: title.decodeText(),
                    set: (text) => own.set(TITLE, PDFHexString.fromText(text)),
                });
            }
            visit(item.lookupMaybe(FIRST, PDFDict));
        }
    };
    visit(catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict)?.lookupMaybe(FIRST, PDFDict));
    return found;
};
