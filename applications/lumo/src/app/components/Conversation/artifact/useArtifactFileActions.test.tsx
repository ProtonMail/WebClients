import type { ReactNode } from 'react';

import { fireEvent, render, renderHook, screen } from '@testing-library/react';

import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';

import { IsGuestProvider } from '../../../providers/IsGuestProvider';
import { triggerFileDownload } from '../../../util/triggerFileDownload';
import type { ArtifactSaveFormat } from './artifactSaveFormats';
import type { ParsedArtifact } from './parseArtifacts';
import { useArtifactFileActions } from './useArtifactFileActions';

vi.mock('@proton/app-context/useNotifications', () => {
    return { useNotifications: () => ({ createNotification: vi.fn() }) };
});
vi.mock('../../../util/triggerFileDownload', () => {
    return { triggerFileDownload: vi.fn() };
});
vi.mock('../../../util/telemetry', async () => {
    return { ...(await vi.importActual('../../../util/telemetry')), sendArtifactDownloadedEvent: vi.fn() };
});
vi.mock('./artifactFileBytes', () => {
    return { buildArtifactFileForSave: vi.fn() };
});
vi.mock('./artifactSourceDownload', () => {
    return { buildArtifactSourceDownloadFile: vi.fn() };
});
vi.mock('./artifactPdfExport', () => {
    return { exportArtifactPdf: vi.fn() };
});
vi.mock('./artifactPptxExport', () => {
    return { downloadArtifactPptx: vi.fn() };
});
const driveModalImport = vi.hoisted(() => Promise.withResolvers<void>());

vi.mock('./SaveArtifactToDriveModal', async () => {
    await driveModalImport.promise;
    return {
        default: ({
            artifact,
            format,
            open,
            onClose,
            onExit,
        }: ModalStateProps & { artifact: ParsedArtifact; format: ArtifactSaveFormat }) => (
            <div role="dialog">
                <span>{artifact.content}</span>
                <span>{format}</span>
                <button onClick={open ? onClose : onExit}>{open ? 'Close' : 'Finish exit'}</button>
            </div>
        ),
    };
});

const document: ParsedArtifact = { id: 'memo', type: 'document', title: 'Memo', content: '# Memo' };
const deck: ParsedArtifact = { id: 'deck', type: 'presentation', title: 'Deck', content: '<html>built deck</html>' };

const renderFileActions = (options: Parameters<typeof useArtifactFileActions>[0], isGuest = false) => {
    const wrapper = ({ children }: { children: ReactNode }) => {
        return <IsGuestProvider isGuest={isGuest}>{children}</IsGuestProvider>;
    };
    return renderHook(
        () => {
            return useArtifactFileActions(options);
        },
        { wrapper }
    ).result.current;
};

const keys = (options: { key: string }[]) => {
    return options.map((option) => {
        return option.key;
    });
};

describe('useArtifactFileActions', () => {
    it('offers the source and the exports a document supports, and Drive formats', () => {
        const actions = renderFileActions({ artifact: document, layout: 'docked', viewedOlderVersion: false });
        expect(keys(actions.downloadOptions)).toEqual(['source', 'pdf', 'docx']);
        expect(keys(actions.saveToDriveOptions)).toEqual(['docx', 'pdf', 'md', 'txt']);
    });

    it('keeps the source and Drive while exports are disabled', () => {
        const actions = renderFileActions({
            artifact: document,
            layout: 'docked',
            viewedOlderVersion: false,
            exportsDisabled: true,
        });
        expect(keys(actions.downloadOptions)).toEqual(['source']);
        expect(keys(actions.saveToDriveOptions)).toEqual(['docx', 'pdf', 'md', 'txt']);
    });

    it('offers only the stored file when sourceOnly, and downloads it as is', () => {
        const sourceFile = { data: deck.content, fileName: 'Deck.html', mimeType: 'text/html;charset=utf-8' };
        const actions = renderFileActions({
            artifact: deck,
            layout: 'library',
            viewedOlderVersion: false,
            sourceOnly: true,
            sourceFile,
        });
        expect(keys(actions.downloadOptions)).toEqual(['source']);
        expect(actions.downloadOptions[0].extension).toBe('.html');
        expect(actions.saveToDriveOptions).toEqual([]);

        actions.downloadOptions[0].onSelect();
        expect(triggerFileDownload).toHaveBeenCalledWith(expect.any(Blob), 'Deck.html');
    });

    // D18: a JSON deck's source is the deck itself; D26: its PDF is written from the layout.
    it('offers a JSON deck its data, PDF and PowerPoint, and both on Drive', () => {
        const jsonDeck: ParsedArtifact = {
            id: 'deck',
            type: 'presentation',
            title: 'Deck',
            content: JSON.stringify({ slides: [{ layout: 'title', title: 'Deck' }] }),
        };
        const actions = renderFileActions({ artifact: jsonDeck, layout: 'docked', viewedOlderVersion: false });
        expect(keys(actions.downloadOptions)).toEqual(['source', 'pdf', 'pptx']);
        expect(actions.downloadOptions[0].extension).toBe('.json');
        expect(actions.downloadOptions[0].label).toBe('Slide data');
        expect(keys(actions.saveToDriveOptions)).toEqual(['pdf', 'pptx']);
    });

    it('opens Save to Drive for the version selected before the modal finished loading', async () => {
        const newerVersion = { ...document, content: '# Revised memo' };
        const FileActions = ({ artifact }: { artifact?: ParsedArtifact }) => {
            const { saveToDriveOptions, saveToDriveModal } = useArtifactFileActions({
                artifact,
                layout: 'docked',
                viewedOlderVersion: artifact === document,
            });
            return (
                <>
                    {saveToDriveOptions.map(({ key, label, onSelect }) => (
                        <button key={key} onClick={onSelect}>
                            {label}
                        </button>
                    ))}
                    {saveToDriveModal}
                </>
            );
        };

        const { rerender } = render(<FileActions artifact={document} />, {
            wrapper: ({ children }) => <IsGuestProvider isGuest={false}>{children}</IsGuestProvider>,
        });

        fireEvent.click(screen.getByRole('button', { name: 'Markdown' }));
        rerender(<FileActions artifact={newerVersion} />);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        driveModalImport.resolve();

        expect(await screen.findByRole('dialog')).toHaveTextContent(document.content);
        expect(screen.getByRole('dialog')).toHaveTextContent('md');
        expect(screen.getByRole('dialog')).not.toHaveTextContent(newerVersion.content);

        fireEvent.click(screen.getByRole('button', { name: 'Close' }));
        rerender(<FileActions />);
        expect(screen.getByRole('dialog')).toHaveTextContent(document.content);
        fireEvent.click(screen.getByRole('button', { name: 'Finish exit' }));
        rerender(<FileActions artifact={newerVersion} />);
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('hides Save to Drive from guests', () => {
        const actions = renderFileActions({ artifact: document, layout: 'docked', viewedOlderVersion: false }, true);
        expect(actions.saveToDriveOptions).toEqual([]);
    });

    it('offers nothing until there is an artifact', () => {
        const actions = renderFileActions({ artifact: undefined, layout: 'library', viewedOlderVersion: false });
        expect(actions.downloadOptions).toEqual([]);
        expect(actions.saveToDriveOptions).toEqual([]);
    });
});
