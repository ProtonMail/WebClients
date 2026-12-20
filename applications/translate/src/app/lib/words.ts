export interface TextToken {
    text: string;
    start: number;
    isWord: boolean;
}

const WORD = /[\p{L}\p{N}\p{M}]+(?:['’][\p{L}\p{M}]+)*/gu;

const createSegmenter = (locale?: string) => {
    if (typeof Intl === 'undefined' || !('Segmenter' in Intl)) {
        return undefined;
    }
    try {
        return new Intl.Segmenter(locale, { granularity: 'word' });
    } catch {
        // A language code the browser doesn't know: its default rules still find the words.
        return new Intl.Segmenter(undefined, { granularity: 'word' });
    }
};

/** One segmenter for each language: making one costs more than cutting a short text with it. */
const segmenters = new Map<string, Intl.Segmenter | undefined>();

const getSegmenter = (locale = '') => {
    if (!segmenters.has(locale)) {
        segmenters.set(locale, createSegmenter(locale || undefined));
    }
    return segmenters.get(locale);
};

const splitBySpaces = (text: string): TextToken[] => {
    const tokens: TextToken[] = [];
    let position = 0;
    for (const match of text.matchAll(WORD)) {
        if (match.index > position) {
            tokens.push({ text: text.slice(position, match.index), start: position, isWord: false });
        }
        tokens.push({ text: match[0], start: match.index, isWord: true });
        position = match.index + match[0].length;
    }
    if (position < text.length) {
        tokens.push({ text: text.slice(position), start: position, isWord: false });
    }
    return tokens;
};

/**
 * Cuts a text into its words and what is between them, in order and without losing a character. The browser's
 * segmenter is used when there is one: it also finds the words of languages written without spaces.
 */
export const splitWords = (text: string, locale?: string): TextToken[] => {
    const segmenter = getSegmenter(locale);
    if (!segmenter) {
        return splitBySpaces(text);
    }
    const tokens: TextToken[] = [];
    for (const { segment, index, isWordLike } of segmenter.segment(text)) {
        const isWord = Boolean(isWordLike);
        const previous = tokens.at(-1);
        // Spaces and punctuation in a row make one token.
        if (previous && !previous.isWord && !isWord) {
            previous.text += segment;
        } else {
            tokens.push({ text: segment, start: index, isWord });
        }
    }
    return tokens;
};

/**
 * Where a text is cut the same whatever comes before: a space, a line break, or the end of a sentence in a language
 * written without spaces. Not other punctuation, which can turn out to be inside a word ("3." before "3.5").
 */
const FRESH_START = /^[\s。！？]/u;

/**
 * The tokens of a text that goes on from the one `tokens` were cut from, as `splitWords` would give them. Only the end
 * is cut again: the tokens before it are the same objects.
 */
export const extendWords = (tokens: TextToken[], text: string, locale?: string): TextToken[] => {
    let index = tokens.length - 1;
    while (index > 0 && (tokens[index].isWord || !FRESH_START.test(tokens[index].text))) {
        index--;
    }
    if (index <= 0) {
        return splitWords(text, locale);
    }
    const { start } = tokens[index];
    const end = splitWords(text.slice(start), locale);
    for (const token of end) {
        token.start += start;
    }
    return [...tokens.slice(0, index), ...end];
};
