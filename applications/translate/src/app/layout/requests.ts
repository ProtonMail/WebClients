export interface SheetLine {
    id: number;
    text: string;
}

export interface LineInfo extends SheetLine {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface GroupedLines {
    lines: number[];
    /** The first words of the original, copied, to check that the translation belongs to these lines. */
    startsWith: string;
    translation: string;
    bold: boolean;
    serif: boolean;
    italic: boolean;
    align: 'left' | 'center' | 'right';
    /** As `#rrggbb`. */
    color: string;
}

/** Where texts come from: a page of a document, an image, or the sidebar of a PDF. */
export type TextKind = 'document' | 'labels' | 'bookmarks';

export interface TextContext {
    before: string;
    after: string;
    terms?: Record<string, string>;
}

interface Glossary {
    language: string;
    terms: Record<string, string>;
}

export interface LongText {
    original: string;
    translation: string;
    wordsToSave: number;
}

/** The text whose translation is being written, and how many characters of it are there */
export interface TextWriting {
    id: string;
    written: number;
}

export interface LayoutRequests {
    /** Reads the numbered pieces of text on a sheet (a base64 JPEG). */
    readSheet: (sheet: string, ids: number[]) => Promise<SheetLine[]>;
    /**
     * Groups the lines of an image (a base64 JPEG) into texts and translates them. `onBlocks` gets new ones while the
     * answer is still arriving; the result holds all of them.
     */
    translateLines: (
        image: string,
        lines: LineInfo[],
        onBlocks?: (blocks: GroupedLines[]) => void
    ) => Promise<{ language: string; blocks: GroupedLines[] }>;
    /**
     * Translates texts by id. Ids that are missing in the answer stay as they were. `onTexts` gets new ones while the
     * answer is still arriving, and how far the one being written is.
     */
    translateTexts: (
        texts: Record<string, string>,
        kind: TextKind,
        context?: TextContext,
        onTexts?: (texts: Record<string, string>, writing?: TextWriting) => void
    ) => Promise<{ language: string; texts: Record<string, string> }>;
    findTerms: (phrases: string[], excerpt: string) => Promise<Glossary>;
    /** Says the same in fewer words. Returns only the texts that got shorter. */
    shortenTexts: (texts: Record<string, LongText>) => Promise<Record<string, string>>;
}
