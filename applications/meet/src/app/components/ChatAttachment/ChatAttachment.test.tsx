import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConnectionError, NodeType, ValidationError } from '@proton/drive/sdk';
// Loaded up front so the lazy FilePreview resolves at once instead of racing the findBy timeout.
import '@proton/file-preview/FilePreview';
import { participantsReducer } from '@proton/meet/store/slices/participants/participantsSlice';
import { meetUserReducer } from '@proton/meet/store/slices/userSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import noop from '@proton/utils/noop';

import { CHAT_ATTACHMENT_INLINE_MAX_SIZE, CHAT_ATTACHMENT_MAX_SIZE } from '../../constants';
import {
    clearAttachmentStore,
    prepareLocalAttachment,
    releaseAttachmentDownload,
} from '../../utils/chatAttachments/attachmentStore';
import { ChatMessageContent } from '../ChatMessageContent';

const driveMocks = vi.hoisted(() => ({
    authURLAccess: vi.fn(),
    reportMeetError: vi.fn(),
    announce: vi.fn(),
    downloadFile: vi.fn(),
}));

vi.mock('@proton/components/components/liveAnnouncer/useAnnounce', () => ({ useAnnounce: () => driveMocks.announce }));

vi.mock('@proton/shared/lib/helpers/downloadFile', () => ({ default: driveMocks.downloadFile }));

vi.mock('../../constants', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    CHAT_ATTACHMENT_MAX_SIZE: 4096,
    CHAT_ATTACHMENT_INLINE_MAX_SIZE: 2048,
}));

vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError: driveMocks.reportMeetError }),
}));

vi.mock('@proton/drive/sdk', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getDrive: () => ({ experimental: { authURLAccess: driveMocks.authURLAccess } }),
}));

const FILE_LINK = 'https://drive.proton.me/urls/FILE1234#abcdefghijkl';
const FOLDER_LINK = 'https://drive.proton.me/urls/FOLDER1234#abcdefghijkl';

const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const MP4_BYTES = Uint8Array.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);
const MOV_BYTES = Uint8Array.from([0, 0, 0, 0x14, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20, 0, 0, 0, 0]);

interface FileOptions {
    name: string;
    mediaType: string;
    claimedSize?: number;
    content?: Uint8Array<ArrayBuffer>;
    neverFinishes?: boolean;
    holdUntil?: Promise<void>;
    downloadError?: Error;
}

const mockFile = ({
    name,
    mediaType,
    claimedSize = 1024,
    content = new Uint8Array(4),
    neverFinishes,
    holdUntil,
    downloadError,
}: FileOptions) => {
    const getFileDownloader = vi.fn(async () => ({
        getClaimedSizeInBytes: () => claimedSize,
        downloadToStream: (stream: WritableStream<Uint8Array<ArrayBuffer>>) => ({
            completion: async () => {
                if (neverFinishes) {
                    return new Promise<void>(noop);
                }

                await holdUntil;

                if (downloadError) {
                    throw downloadError;
                }

                const writer = stream.getWriter();
                await writer.write(content);
                await writer.close();
            },
        }),
    }));

    driveMocks.authURLAccess.mockResolvedValue({
        getRootNode: async () => ({
            type: NodeType.File,
            uid: 'node',
            name: { ok: true, value: name },
            mediaType,
            activeRevision: { claimedSize },
        }),
        iterateThumbnails: () => [],
        getFileDownloader,
    });

    return getFileDownloader;
};

const renderAttachment = (url: string, caption = '') => {
    const store = configureStore({
        reducer: { ...participantsReducer, ...meetUserReducer },
        preloadedState: { meetUser: { isGuest: true, guestBackgroundId: null } },
    });

    return render(
        <Provider context={ProtonStoreContext} store={store}>
            <ChatMessageContent message={caption} attachment={{ url, expires: 1_800_000_000 }} />
            <button type="button">Elsewhere</button>
        </Provider>
    );
};

describe('chat attachment', () => {
    beforeEach(() => {
        Object.assign(URL, { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} });
    });

    afterEach(() => {
        cleanup();
        clearAttachmentStore();
        driveMocks.authURLAccess.mockReset();
        driveMocks.reportMeetError.mockReset();
        driveMocks.announce.mockReset();
        driveMocks.downloadFile.mockReset();
    });

    it('shows the caption and offers a document as a card with its size, type and a named download button', async () => {
        mockFile({ name: 'report.pdf', mediaType: 'application/pdf', claimedSize: 1536 });
        renderAttachment(FILE_LINK, 'here');

        expect(await screen.findByRole('button', { name: 'Download report.pdf' })).toBeEnabled();
        expect(screen.getByText('report.pdf')).toBeInTheDocument();
        expect(screen.getByText('1.5 KB · PDF')).toBeInTheDocument();
        expect(screen.getByText('here')).toBeInTheDocument();
    });

    it('shows only the size of a document whose name has no extension', async () => {
        mockFile({ name: 'README', mediaType: 'text/plain', claimedSize: 1536 });
        renderAttachment(FILE_LINK);

        expect(await screen.findByText('1.5 KB')).toBeInTheDocument();
    });

    it('shows a small image inline, its name, and a download button that saves it', async () => {
        mockFile({ name: 'photo.png', mediaType: 'image/png', content: PNG_BYTES });
        renderAttachment(FILE_LINK);

        expect(await screen.findByRole('img', { name: 'photo.png' })).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', { name: 'Download photo.png' }));

        await waitFor(() => expect(driveMocks.downloadFile).toHaveBeenCalledWith(expect.any(Blob), 'photo.png'));
    });

    it.each([
        {
            closeWith: 'Close',
            close: (dialog: HTMLElement) => userEvent.click(within(dialog).getByRole('button', { name: 'Close' })),
        },
        { closeWith: 'Escape', close: () => userEvent.keyboard('{Escape}') },
    ])(
        'opens an image in the shared file preview named after the file, and $closeWith returns focus to the image',
        async ({ close }) => {
            mockFile({ name: 'photo.png', mediaType: 'image/png', content: PNG_BYTES });
            renderAttachment(FILE_LINK);

            const image = await screen.findByRole('button', { name: 'Open photo.png' });
            await userEvent.click(image);

            const dialog = await screen.findByRole('dialog', { name: 'photo.png' });

            expect(await within(dialog).findByTestId('file-preview')).toBeInTheDocument();
            expect(await within(dialog).findByRole('img', { name: 'photo.png: full-size image' })).toBeInTheDocument();

            await close(dialog);

            expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
            expect(image).toHaveFocus();
        }
    );

    it('saves a downloaded file through downloadFile and frees it, since the card does not show it', async () => {
        const getFileDownloader = mockFile({ name: 'report.pdf', mediaType: 'application/pdf' });
        renderAttachment(FILE_LINK);

        const button = await screen.findByRole('button', { name: 'Download report.pdf' });
        await userEvent.click(button);

        await waitFor(() => expect(driveMocks.downloadFile).toHaveBeenCalledTimes(1));
        expect(driveMocks.downloadFile).toHaveBeenCalledWith(expect.any(Blob), 'report.pdf');

        await userEvent.click(button);

        await waitFor(() => expect(driveMocks.downloadFile).toHaveBeenCalledTimes(2));
        expect(getFileDownloader).toHaveBeenCalledTimes(2);
    });

    it('shows the file name without control characters', async () => {
        mockFile({ name: 'inv\u0001oice.pdf', mediaType: 'application/pdf' });
        renderAttachment(FILE_LINK);

        expect(await screen.findByRole('button', { name: 'Download invoice.pdf' })).toBeInTheDocument();
        expect(screen.getByText('invoice.pdf')).toBeInTheDocument();
    });

    it('keeps the Download button focusable and focused while downloading', async () => {
        mockFile({ name: 'report.pdf', mediaType: 'application/pdf', neverFinishes: true });
        renderAttachment(FILE_LINK);

        const button = await screen.findByRole('button', { name: 'Download report.pdf' });
        await userEvent.click(button);

        await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
        expect(button).toBeEnabled();
        expect(button).toHaveFocus();
    });

    it('moves focus to the video once Play has loaded it', async () => {
        mockFile({ name: 'clip.mp4', mediaType: 'video/mp4', content: MP4_BYTES });
        renderAttachment(FILE_LINK);

        await userEvent.click(await screen.findByRole('button', { name: 'Play clip.mp4' }));

        await waitFor(() => expect(document.querySelector('video')).toHaveFocus());
    });

    it('offers a QuickTime video as a video, and plays it once its bytes are a video', async () => {
        mockFile({ name: 'clip.mov', mediaType: 'video/quicktime', content: MOV_BYTES });
        renderAttachment(FILE_LINK);

        await userEvent.click(await screen.findByRole('button', { name: 'Play clip.mov' }));

        await waitFor(() => expect(document.querySelector('video')).toBeInTheDocument());
        expect(screen.getByRole('button', { name: 'Download clip.mov' })).toBeInTheDocument();
        expect(screen.getByText('clip.mov')).toBeInTheDocument();
    });

    it('offers a video the player cannot play as a file card from the start', async () => {
        mockFile({ name: 'clip.mkv', mediaType: 'video/x-matroska', content: PNG_BYTES });
        renderAttachment(FILE_LINK);

        expect(await screen.findByRole('button', { name: 'Download clip.mkv' })).toBeInTheDocument();
        expect(screen.getByText('1 KB · MKV')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Play clip.mkv' })).not.toBeInTheDocument();
        expect(document.querySelector('video')).not.toBeInTheDocument();
    });

    it('keeps Play focusable while the video loads', async () => {
        mockFile({ name: 'clip.mp4', mediaType: 'video/mp4', neverFinishes: true });
        renderAttachment(FILE_LINK);

        const button = await screen.findByRole('button', { name: 'Play clip.mp4' });
        await userEvent.click(button);

        await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
        expect(button).toBeEnabled();
        expect(button).toHaveFocus();
    });

    it('says the file is no longer available when the link opens a folder', async () => {
        driveMocks.authURLAccess.mockResolvedValue({
            getRootNode: async () => ({ type: NodeType.Folder, uid: 'folder', name: { ok: true, value: 'Q3' } }),
        });
        renderAttachment(FOLDER_LINK);

        expect(await screen.findByText('File no longer available')).toBeInTheDocument();
    });

    it('says the file is no longer available when the link cannot be opened', async () => {
        driveMocks.authURLAccess.mockRejectedValue(new ValidationError('expired', 2501));
        renderAttachment(FILE_LINK);

        expect(await screen.findByText('File no longer available')).toBeInTheDocument();
        expect(driveMocks.reportMeetError).not.toHaveBeenCalled();
    });

    it('offers a Retry button instead of "no longer available" on a transient error', async () => {
        driveMocks.authURLAccess.mockRejectedValue(new ConnectionError('offline'));
        renderAttachment(FILE_LINK);

        expect(await screen.findByRole('button', { name: 'Retry' })).toBeEnabled();
        expect(screen.queryByText('File no longer available')).not.toBeInTheDocument();
        expect(driveMocks.reportMeetError).not.toHaveBeenCalled();
    });

    it('reopens the link on Retry, keeps focus on Retry and announces a repeated failure', async () => {
        driveMocks.authURLAccess.mockRejectedValue(new ConnectionError('offline'));
        renderAttachment(FILE_LINK);

        const retry = await screen.findByRole('button', { name: 'Retry' });
        await userEvent.click(retry);

        await waitFor(() => expect(driveMocks.authURLAccess).toHaveBeenCalledTimes(2));
        await waitFor(() => expect(driveMocks.announce).toHaveBeenCalledWith('Could not load the file'));
        expect(screen.getByRole('button', { name: 'Retry' })).toHaveFocus();
    });

    it('moves focus to the Download button when Retry resolves to a file card', async () => {
        driveMocks.authURLAccess.mockRejectedValue(new ConnectionError('offline'));
        renderAttachment(FILE_LINK);

        const retry = await screen.findByRole('button', { name: 'Retry' });
        mockFile({ name: 'report.pdf', mediaType: 'application/pdf' });
        await userEvent.click(retry);

        const download = await screen.findByRole('button', { name: 'Download report.pdf' });

        await waitFor(() => expect(download).toHaveFocus());
        expect(driveMocks.announce).not.toHaveBeenCalled();
    });

    it('moves focus to the Download button when Play fails and the video card turns into a file card', async () => {
        mockFile({ name: 'clip.mp4', mediaType: 'video/mp4', downloadError: new Error('boom') });
        renderAttachment(FILE_LINK);

        await userEvent.click(await screen.findByRole('button', { name: 'Play clip.mp4' }));

        const download = await screen.findByRole('button', { name: 'Download clip.mp4' });

        await waitFor(() => expect(download).toHaveFocus());
    });

    it('does not move focus to the video when focus left the card before the download resolved', async () => {
        let release: () => void = noop;
        mockFile({
            name: 'clip.mp4',
            mediaType: 'video/mp4',
            content: MP4_BYTES,
            holdUntil: new Promise<void>((resolve) => {
                release = resolve;
            }),
        });
        renderAttachment(FILE_LINK);

        await userEvent.click(await screen.findByRole('button', { name: 'Play clip.mp4' }));
        const elsewhere = screen.getByRole('button', { name: 'Elsewhere' });
        elsewhere.focus();
        release();

        await waitFor(() => expect(document.querySelector('video')).toBeInTheDocument());
        expect(elsewhere).toHaveFocus();
    });

    it('says a file above the size limit cannot be downloaded in the call, with the limit from the constant', async () => {
        const getFileDownloader = mockFile({
            name: 'huge.zip',
            mediaType: 'application/zip',
            claimedSize: CHAT_ATTACHMENT_MAX_SIZE + 1,
        });
        renderAttachment(FILE_LINK);

        expect(
            await screen.findByText('This file is over 4 KB and can’t be downloaded in the call.')
        ).toBeInTheDocument();
        expect(screen.getByText('4 KB · ZIP')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /huge\.zip/ })).not.toBeInTheDocument();
        expect(getFileDownloader).not.toHaveBeenCalled();
    });

    it('reports an unexpected open error without the link', async () => {
        driveMocks.authURLAccess.mockRejectedValue(new Error(`boom ${FILE_LINK}`));
        renderAttachment(FILE_LINK);

        expect(await screen.findByText('File no longer available')).toBeInTheDocument();
        expect(driveMocks.reportMeetError).toHaveBeenCalledWith('Failed to open a chat attachment', expect.anything());
        expect(JSON.stringify(driveMocks.reportMeetError.mock.calls)).not.toContain('abcdefghijkl');
    });

    it('does not auto-download an image whose claimed size is above the inline limit', async () => {
        const getFileDownloader = mockFile({
            name: 'big.png',
            mediaType: 'image/png',
            claimedSize: CHAT_ATTACHMENT_INLINE_MAX_SIZE + 1,
            content: PNG_BYTES,
        });
        renderAttachment(FILE_LINK);

        expect(await screen.findByRole('button', { name: 'Download big.png' })).toBeEnabled();
        await new Promise((resolve) => setTimeout(resolve, 50));

        expect(getFileDownloader).not.toHaveBeenCalled();
        expect(screen.queryByRole('img', { name: 'big.png' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Open big.png' })).not.toBeInTheDocument();
    });

    it('says and announces the size limit when the bytes received exceed it, and drops the download button', async () => {
        mockFile({
            name: 'report.pdf',
            mediaType: 'application/pdf',
            content: new Uint8Array(CHAT_ATTACHMENT_MAX_SIZE + 1),
        });
        renderAttachment(FILE_LINK);

        await userEvent.click(await screen.findByRole('button', { name: 'Download report.pdf' }));

        const message = 'This file is over 4 KB and can’t be downloaded in the call.';

        expect(await screen.findByText(message)).toBeInTheDocument();
        expect(driveMocks.announce).toHaveBeenCalledWith(message);
        expect(screen.queryByRole('button', { name: 'Download report.pdf' })).not.toBeInTheDocument();
    });

    it('downloads a released image again once its card is back on screen', async () => {
        const observerCallbacks: IntersectionObserverCallback[] = [];
        vi.stubGlobal(
            'IntersectionObserver',
            class {
                constructor(callback: IntersectionObserverCallback) {
                    observerCallbacks.push(callback);
                }
                observe = noop;
                disconnect = noop;
            }
        );
        const setOnScreen = (isIntersecting: boolean) =>
            act(() =>
                observerCallbacks.at(-1)?.(
                    [{ isIntersecting } as IntersectionObserverEntry],
                    {} as IntersectionObserver
                )
            );

        try {
            const getFileDownloader = mockFile({ name: 'small.png', mediaType: 'image/png', content: PNG_BYTES });
            renderAttachment(FILE_LINK);
            await screen.findByRole('button', { name: 'Open small.png' });

            setOnScreen(false);
            act(() => releaseAttachmentDownload(FILE_LINK));

            expect(screen.queryByRole('button', { name: 'Open small.png' })).not.toBeInTheDocument();

            setOnScreen(true);

            expect(await screen.findByRole('button', { name: 'Open small.png' })).toBeInTheDocument();
            expect(getFileDownloader).toHaveBeenCalledTimes(2);
        } finally {
            vi.unstubAllGlobals();
        }
    });

    it("saves the sender's document from the link, opened signed in, once it opens, not from the file on disk", async () => {
        const sentBytes = new Uint8Array(new TextEncoder().encode('the bytes that were sent'));
        const getFileDownloader = mockFile({ name: 'report.pdf', mediaType: 'application/pdf', content: sentBytes });
        const openLinkNow = driveMocks.authURLAccess.getMockImplementation();
        let openLink: () => void = noop;
        const linkOpens = new Promise<void>((resolve) => {
            openLink = resolve;
        });
        driveMocks.authURLAccess.mockImplementation(async (...args: unknown[]) => {
            await linkOpens;

            return openLinkNow?.(...args);
        });
        const file = new File(['edited since'], 'report.pdf', { type: 'application/pdf' });
        const show = await prepareLocalAttachment(FILE_LINK, file, undefined, driveMocks.reportMeetError);
        show();
        renderAttachment(FILE_LINK);

        const button = screen.getByRole('button', { name: 'Download report.pdf' });
        await userEvent.click(button);

        await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));

        openLink();

        await waitFor(() => expect(driveMocks.downloadFile).toHaveBeenCalledWith(expect.any(Blob), 'report.pdf'));
        const [saved] = driveMocks.downloadFile.mock.calls[0];
        expect(new Uint8Array(await saved.arrayBuffer())).toEqual(sentBytes);
        expect(driveMocks.authURLAccess).toHaveBeenCalledWith(FILE_LINK, undefined, false);
        expect(getFileDownloader).toHaveBeenCalledTimes(1);
    });
});
