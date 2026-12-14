/**
 * The worker highlights a message in its indexed text: the subject as indexed, the body stripped of its HTML, emails
 * lowercased. Its runs are positions in that text, so they can only be shown where that exact text is displayed: the
 * list's subject, and the body snippet the worker cut itself. Everywhere else the displayed text differs: the open
 * message renders the HTML, a row shows a contact's name or the address as the message spells it, the subject may have
 * changed since it was indexed. Positions in one text don't carry over to another, so the worker also returns its
 * terms, the text its runs cover. Here they are found again in the displayed text, which gives runs for that text.
 *
 * The terms are what the engine matched in this message, so the query's fuzziness, wildcards and fields are already
 * resolved: they are found literally. Case is ignored, as the engine ignores it when matching. Accents are not: a term
 * is text from the message, accents included. The cost: every occurrence of a matched word is marked, not only the
 * ones the engine reported, and a term is also found inside a longer word.
 */
import type { HighlightedText } from '../../search/highlights';

/** `[start, end)` offsets of a term found in the displayed text. */
export type TextRange = [start: number, end: number];

/** Sorts the ranges and merges those that overlap or touch, so each character is marked at most once. */
const mergeRanges = (ranges: TextRange[]): TextRange[] => {
    if (ranges.length < 2) {
        return ranges;
    }
    const sorted = [...ranges].sort((a, b) => {
        return a[0] - b[0];
    });
    const merged: TextRange[] = [];
    let current = sorted[0];
    for (const range of sorted.slice(1)) {
        if (current[1] >= range[0]) {
            current = [current[0], Math.max(current[1], range[1])];
        } else {
            merged.push(current);
            current = range;
        }
    }
    merged.push(current);
    return merged;
};

const escapeRegExp = (text: string) => {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

/**
 * Where `terms` occur in the displayed `text`, sorted and merged. A case-insensitive regex rather than lowercasing both
 * sides: its match offsets are offsets in `text` itself, where lowercasing can change the length of a few characters
 * and put every offset after them out of place.
 */
export const findTermRanges = (text: string, terms: string[]): TextRange[] => {
    const ranges: TextRange[] = [];
    for (const term of new Set(terms)) {
        if (!term) {
            continue;
        }
        for (const match of text.matchAll(new RegExp(escapeRegExp(term), 'giu'))) {
            ranges.push([match.index, match.index + match[0].length]);
        }
    }
    return mergeRanges(ranges);
};

/** `text` cut at `ranges` (from `findTermRanges`), in order: joined, the runs give `text` back. */
export const termRangesToRuns = (text: string, ranges: TextRange[]): HighlightedText => {
    const runs: HighlightedText = [];
    let previousEnd = 0;
    for (const [start, end] of ranges) {
        if (start > previousEnd) {
            runs.push({ text: text.slice(previousEnd, start), highlighted: false });
        }
        runs.push({ text: text.slice(start, end), highlighted: true });
        previousEnd = end;
    }
    if (previousEnd < text.length) {
        runs.push({ text: text.slice(previousEnd), highlighted: false });
    }
    return runs;
};
