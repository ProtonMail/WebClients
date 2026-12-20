import { act } from 'react';
import type { Root } from 'react-dom/client';
import { createRoot } from 'react-dom/client';

import type { DocumentProgress, QueuedDocument } from '../lib/documentQueue';
import { FileQueue } from './FileQueue';

const queued = (id: number, name: string, progress: DocumentProgress): QueuedDocument => ({
    id,
    file: new File(['text'], name),
    kind: 'word',
    progress,
    isSaved: false,
});

let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

const renderQueue = (documents: QueuedDocument[]) =>
    act(() =>
        root.render(
            <FileQueue
                documents={documents}
                selectedId={documents[0].id}
                isWide
                onSelect={vi.fn()}
                onRemove={vi.fn()}
                onDownload={vi.fn()}
                onDownloadAll={vi.fn()}
                onAdd={vi.fn()}
            />
        )
    );

const findText = (text: string) =>
    [...container.querySelectorAll('*')].find(
        (element) => element.childElementCount === 0 && element.textContent === text
    );

describe('FileQueue', () => {
    it('says a document in the language asked for already is, without calling it a failure', () => {
        renderQueue([
            queued(1, 'one.docx', { state: 'inTarget', language: 'en' }),
            queued(2, 'two.docx', { state: 'failed', message: 'The work stopped answering.' }),
        ]);
        const inTarget = findText('Already in English');
        expect(inTarget).toBeDefined();
        expect(inTarget?.className).not.toContain('lumo-color-signal-danger');
        expect(findText("Couldn't be translated")?.className).toContain('lumo-color-signal-danger');
    });
});
