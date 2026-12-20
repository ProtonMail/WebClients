/** Longest part: a file without blank lines, such as a CSV, is taken line by line. */
const MAX_PART_LENGTH = 2000;

interface Split {
    parts: string[];
    /** What lies between part i and part i + 1 */
    between: string[];
}

const splitAt = (text: string, separator: RegExp): Split => {
    const pieces = text.split(separator);
    return {
        parts: pieces.filter((_, index) => index % 2 === 0),
        between: pieces.filter((_, index) => index % 2 === 1),
    };
};

const BLANK_LINES = /(\n[ \t]*\n\s*)/;
const LINE_BREAKS = /(\r?\n)/;

export interface TextParts {
    originals: string[];
    translations: string[];
    /** What lies between the translated parts */
    between: string[];
}

export const pairParts = (original: string, translation: string): TextParts | undefined => {
    for (const separator of [BLANK_LINES, LINE_BREAKS]) {
        const originals = splitAt(original, separator);
        const translations = splitAt(translation, separator);
        const isShort = originals.parts.every((part) => part.length <= MAX_PART_LENGTH);
        if (isShort && originals.parts.length === translations.parts.length) {
            return { originals: originals.parts, translations: translations.parts, between: translations.between };
        }
        if (isShort) {
            return undefined;
        }
    }
    return undefined;
};

export const joinParts = (translations: string[], between: string[]) =>
    translations.map((part, index) => part + (between[index] ?? '')).join('');
