/**
 * The documents of a visit to the Documents mode, translated one after another: one at a time keeps to the plan's
 * limits and Lumo's, and the first is ready as soon as it would be alone. Nothing is stored.
 */
import type { OfficeKind } from './fileKinds';
import { DOCUMENT_EXTENSIONS, OFFICE_EXTENSIONS, PDF_EXTENSION } from './fileKinds';
import type { Language, LanguageCode, SourceLanguage } from './languages';
import type { TranslationStyle } from './translationStyle';

export type DocumentKind = 'pdf' | OfficeKind | 'text';

export const getDocumentKind = (name: string): DocumentKind | undefined => {
    const lowerName = name.toLowerCase();
    if (lowerName.endsWith(PDF_EXTENSION)) {
        return 'pdf';
    }
    const office = Object.entries(OFFICE_EXTENSIONS).find(([extension]) => lowerName.endsWith(extension))?.[1];
    if (office) {
        return office;
    }
    return DOCUMENT_EXTENSIONS.some((extension) => lowerName.endsWith(extension)) ? 'text' : undefined;
};

export interface DocumentSettings {
    source: SourceLanguage;
    target: Language;
    style: TranslationStyle;
    /** The model reasons before it translates: several times slower, with fewer mistakes of meaning */
    isCareful: boolean;
}

export type DocumentProgress =
    | { state: 'waiting' }
    /** `total` is 0 while the document is read. */
    | { state: 'working'; done: number; total: number; unit: 'pages' | 'paragraphs' | 'parts' }
    | { state: 'done'; result: Blob; name: string }
    | { state: 'failed'; message: string }
    /** Not translated: it is in the language asked for already (`language`), which isn't a failure. */
    | { state: 'inTarget'; language: Language }
    /** The plan's usage limit is reached: the documents after it wait until it is translated again. */
    | { state: 'limit' }
    /** Not taken, for this reason: a file type or size the plan doesn't take */
    /** `isUpgradable`: too large for the plan, and a paid plan would take it */
    | { state: 'refused'; message: string; isUpgradable?: boolean };

export interface QueuedDocument {
    /** A new one each time the document is translated again, so that it starts afresh */
    id: number;
    file: File;
    kind: DocumentKind;
    settings?: DocumentSettings;
    progress: DocumentProgress;
    detected?: LanguageCode;
    /** Downloaded or saved to Drive: leaving the page loses nothing of it */
    isSaved: boolean;
    /**
     * Changed by the reader after it was translated: it isn't translated again when the languages or the style change,
     * which would lose the changes.
     */
    isEdited?: boolean;
}

export const findNext = (documents: QueuedDocument[]) =>
    documents.some(({ progress }) => progress.state === 'working' || progress.state === 'limit')
        ? undefined
        : documents.find(({ progress }) => progress.state === 'waiting');

export const isStarted = ({ settings, progress }: QueuedDocument) =>
    !!settings && (progress.state === 'working' || progress.state === 'done');

/** Not after the usage limit, which the documents after it wait for. */
export const isFinished = ({ progress }: QueuedDocument) =>
    progress.state === 'done' ||
    progress.state === 'failed' ||
    progress.state === 'inTarget' ||
    progress.state === 'refused';

export interface DocumentsActivity {
    isTranslating: boolean;
    translated: number;
    /** The documents taken: those refused don't count */
    total: number;
    hasNews: boolean;
}

/** `news`: how many documents finished since Documents was last shown */
export const getActivity = (documents: QueuedDocument[], news: number): DocumentsActivity => {
    // After the usage limit, the documents that wait don't move.
    const isStopped = documents.some(({ progress }) => progress.state === 'limit');
    return {
        isTranslating: documents.some(
            ({ progress }) => progress.state === 'working' || (progress.state === 'waiting' && !isStopped)
        ),
        translated: documents.filter(({ progress }) => progress.state === 'done').length,
        total: documents.filter(({ progress }) => progress.state !== 'refused').length,
        hasNews: news > 0,
    };
};

export const getSettingsKey = ({ source, target, style, isCareful }: DocumentSettings) =>
    JSON.stringify([source, target, style, isCareful]);

/**
 * Whether a document stays as the reader changed it although other languages or another style are chosen now: it isn't
 * translated again by itself, which would lose the changes.
 */
export const isKeptForChanges = ({ settings, isEdited, progress }: QueuedDocument, chosen: DocumentSettings) =>
    !!isEdited && progress.state === 'done' && !!settings && getSettingsKey(settings) !== getSettingsKey(chosen);

/** A finished translation that was neither downloaded nor saved to Drive: nothing else keeps it. */
export const isUnsavedTranslation = ({ progress, isSaved }: QueuedDocument) => progress.state === 'done' && !isSaved;

export const hasUnsavedWork = (documents: QueuedDocument[]) =>
    documents.some(
        (document) =>
            document.progress.state === 'waiting' ||
            document.progress.state === 'working' ||
            isUnsavedTranslation(document)
    );

export const updateDocument = (
    documents: QueuedDocument[],
    id: number,
    change: (document: QueuedDocument) => QueuedDocument
) => documents.map((document) => (document.id === id ? change(document) : document));
