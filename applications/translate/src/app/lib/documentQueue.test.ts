import type { DocumentProgress, QueuedDocument } from './documentQueue';
import {
    findNext,
    getActivity,
    getDocumentKind,
    hasUnsavedWork,
    isFinished,
    isKeptForChanges,
    isStarted,
    isUnsavedTranslation,
    updateDocument,
} from './documentQueue';
import { DEFAULT_STYLE } from './translationStyle';

const settings = { source: 'auto', target: 'fr', style: DEFAULT_STYLE, isCareful: false } as const;
const queued = (id: number, progress: DocumentProgress, isSaved = false): QueuedDocument => ({
    id,
    file: new File(['text'], `file-${id}.txt`),
    kind: 'text',
    settings: progress.state === 'waiting' ? undefined : settings,
    progress,
    isSaved,
});
const done: DocumentProgress = { state: 'done', result: new Blob(['texte']), name: 'file.fr.txt' };

describe('documentQueue', () => {
    it('tells the kind of a document from its name', () => {
        expect(getDocumentKind('Report.PDF')).toBe('pdf');
        expect(getDocumentKind('notes.docx')).toBe('word');
        expect(getDocumentKind('deck.pptx')).toBe('slides');
        expect(getDocumentKind('subtitles.srt')).toBe('text');
        expect(getDocumentKind('picture.png')).toBeUndefined();
    });

    it('starts the first document that waits, once none is being translated', () => {
        const working: DocumentProgress = { state: 'working', done: 1, total: 4, unit: 'pages' };
        expect(findNext([queued(1, done), queued(2, { state: 'waiting' }), queued(3, { state: 'waiting' })])?.id).toBe(
            2
        );
        expect(findNext([queued(1, working), queued(2, { state: 'waiting' })])).toBeUndefined();
        expect(findNext([queued(1, { state: 'failed', message: '' }), queued(2, { state: 'waiting' })])?.id).toBe(2);
    });

    it('waits after the usage limit, until that document is translated again', () => {
        expect(findNext([queued(1, { state: 'limit' }), queued(2, { state: 'waiting' })])).toBeUndefined();
    });

    it('keeps a view for the documents being translated and translated only', () => {
        expect(isStarted(queued(1, done))).toBe(true);
        expect(isStarted(queued(2, { state: 'waiting' }))).toBe(false);
        expect(isStarted(queued(3, { state: 'refused', message: '' }))).toBe(false);
    });

    it('knows when nothing more is to come for a document', () => {
        expect(isFinished(queued(1, done))).toBe(true);
        expect(isFinished(queued(2, { state: 'failed', message: '' }))).toBe(true);
        expect(isFinished(queued(3, { state: 'refused', message: '' }))).toBe(true);
        expect(isFinished(queued(4, { state: 'working', done: 0, total: 0, unit: 'parts' }))).toBe(false);
        expect(isFinished(queued(5, { state: 'waiting' }))).toBe(false);
        expect(isFinished(queued(6, { state: 'limit' }))).toBe(false);
        expect(isFinished(queued(7, { state: 'inTarget', language: 'en' }))).toBe(true);
    });

    it("goes on after a document in the language asked for already, which isn't translated or unsaved", () => {
        const inTarget = queued(1, { state: 'inTarget', language: 'en' });
        const waiting = queued(2, { state: 'waiting' });
        expect(findNext([inTarget, waiting])).toBe(waiting);
        expect(getActivity([inTarget, queued(3, done)], 0)).toEqual({
            isTranslating: false,
            translated: 1,
            total: 2,
            hasNews: false,
        });
        expect(hasUnsavedWork([inTarget])).toBe(false);
    });

    it('says how far the documents are, for the tab of Documents', () => {
        const working: DocumentProgress = { state: 'working', done: 1, total: 4, unit: 'pages' };
        const refused: DocumentProgress = { state: 'refused', message: '' };
        expect(getActivity([queued(1, done), queued(2, working), queued(3, refused)], 0)).toEqual({
            isTranslating: true,
            translated: 1,
            total: 2,
            hasNews: false,
        });
        expect(getActivity([queued(1, done), queued(2, done)], 1)).toMatchObject({
            isTranslating: false,
            hasNews: true,
        });
        expect(getActivity([queued(1, { state: 'limit' }), queued(2, { state: 'waiting' })], 0).isTranslating).toBe(
            false
        );
    });

    it('keeps a translation the reader changed when other languages are chosen', () => {
        const german = { ...settings, target: 'de' } as const;
        const edited = { ...queued(1, done), isEdited: true };
        expect(isKeptForChanges(edited, german)).toBe(true);
        expect(isKeptForChanges(queued(2, done), german)).toBe(false);
        expect(isKeptForChanges(edited, settings)).toBe(false);
        expect(isKeptForChanges({ ...queued(3, { state: 'waiting' }), isEdited: true }, german)).toBe(false);
    });

    it('knows when leaving the page would lose a translation', () => {
        expect(hasUnsavedWork([queued(1, done, true), queued(2, { state: 'failed', message: '' })])).toBe(false);
        expect(hasUnsavedWork([queued(1, done)])).toBe(true);
        expect(hasUnsavedWork([queued(1, { state: 'waiting' })])).toBe(true);
    });

    it('knows when removing a document would lose its translation', () => {
        expect(isUnsavedTranslation(queued(1, done))).toBe(true);
        expect(isUnsavedTranslation(queued(1, done, true))).toBe(false);
        expect(isUnsavedTranslation(queued(1, { state: 'waiting' }))).toBe(false);
        expect(isUnsavedTranslation(queued(1, { state: 'failed', message: '' }))).toBe(false);
    });

    it('changes one document only', () => {
        const documents = [queued(1, done), queued(2, { state: 'waiting' })];
        const changed = updateDocument(documents, 2, (document) => ({ ...document, isSaved: true }));
        expect(changed.map(({ isSaved }) => isSaved)).toEqual([false, true]);
        expect(changed[0]).toBe(documents[0]);
    });
});
