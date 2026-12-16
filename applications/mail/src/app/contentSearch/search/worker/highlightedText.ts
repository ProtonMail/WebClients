import type { HighlightedText } from '../highlights';

/** How much of the body a snippet shows before its first match, as the v1 snippet does. */
const SNIPPET_LEAD_CHARS = 20;
/** How much of the body a snippet holds at most: more than a row shows, which truncates it. */
const SNIPPET_MAX_CHARS = 300;

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

/** The spans sorted, overlapping or touching ones joined. */
const consolidate = (spans: { start: number; end: number }[]) => {
    const sorted = [...spans].sort((a, b) => {
        return a.start - b.start || a.end - b.end;
    });
    const result: { start: number; end: number }[] = [];
    for (const span of sorted) {
        const last = result.at(-1);
        if (last && span.start <= last.end) {
            last.end = Math.max(last.end, span.end);
        } else {
            result.push({ ...span });
        }
    }
    return result;
};

/** `text` cut at `spans`, UTF-8 byte offsets into it, each piece decoded on its own. */
export const cutAtSpans = (text: string, spans: { start: number; end: number }[]): HighlightedText => {
    const bytes = utf8Encoder.encode(text);
    const runs: HighlightedText = [];
    const push = (start: number, end: number, highlighted: boolean) => {
        if (end > start) {
            runs.push({ text: utf8Decoder.decode(bytes.subarray(start, end)), highlighted });
        }
    };
    let position = 0;
    for (const { start, end } of consolidate(spans)) {
        const clampedEnd = Math.min(end, bytes.length);
        push(position, start, false);
        push(Math.max(start, position), clampedEnd, true);
        position = Math.max(position, clampedEnd);
    }
    push(position, bytes.length, false);
    return runs;
};

/** The start of a body without matches, unmarked, as v1 shows it: empty for a blank body. */
const startOf = (runs: HighlightedText): HighlightedText => {
    const text = runs
        .map((run) => {
            return run.text;
        })
        .join('')
        .trimStart();
    if (!text) {
        return [];
    }
    return [
        { text: text.length > SNIPPET_MAX_CHARS ? `${text.slice(0, SNIPPET_MAX_CHARS)}…` : text, highlighted: false },
    ];
};

/**
 * The body runs from a little before the first match, cut at a word, to at most `SNIPPET_MAX_CHARS` characters; without
 * a match, the start of the body. Whitespace is collapsed, as the row shows a single line.
 */
export const toSnippet = (runs: HighlightedText): HighlightedText => {
    const collapsed = runs.map((run) => {
        return { ...run, text: run.text.replace(/\s+/g, ' ') };
    });
    const firstMatch = collapsed.findIndex((run) => {
        return run.highlighted;
    });
    if (firstMatch === -1) {
        return startOf(collapsed);
    }
    const lead = collapsed
        .slice(0, firstMatch)
        .map((run) => {
            return run.text;
        })
        .join('');
    let leadText = lead.trimStart();
    if (lead.length > SNIPPET_LEAD_CHARS) {
        const tail = lead.slice(-SNIPPET_LEAD_CHARS);
        const space = tail.indexOf(' ');
        leadText = `…${space === -1 ? tail : tail.slice(space + 1)}`;
    }

    const snippet: HighlightedText = leadText ? [{ text: leadText, highlighted: false }] : [];
    let length = leadText.length;
    for (const run of collapsed.slice(firstMatch)) {
        const remaining = SNIPPET_MAX_CHARS - length;
        if (remaining <= 0) {
            break;
        }
        const text = run.text.length > remaining && !run.highlighted ? `${run.text.slice(0, remaining)}…` : run.text;
        snippet.push({ text, highlighted: run.highlighted });
        length += run.text.length;
    }
    return snippet;
};
