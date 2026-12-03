import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NodeType } from '@proton/drive/sdk';

import {
    clearAttachmentStore,
    downloadAttachment,
    getAttachmentSnapshot,
    openAttachment,
    pinAttachmentDownload,
    releaseAttachmentDownload,
    subscribeToAttachments,
} from './attachmentStore';

const driveMocks = vi.hoisted(() => ({ authURLAccess: vi.fn() }));

vi.mock('../../constants', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    CHAT_ATTACHMENT_MAX_SIZE: 1024,
    CHAT_ATTACHMENT_KEPT_MAX_SIZE: 1000,
}));

vi.mock('@proton/drive/sdk', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getDrive: () => ({ experimental: { authURLAccess: driveMocks.authURLAccess } }),
}));

const URL_FRAGMENT = 'abcdefghijkl';
const FILE_LINK = `https://drive.proton.me/urls/FILE1234#${URL_FRAGMENT}`;
const OTHER_FILE_LINK = `https://drive.proton.me/urls/OTHER1234#${URL_FRAGMENT}`;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

interface MockFileOptions {
    claimedSize?: number;
    chunks?: Uint8Array<ArrayBuffer>[];
    downloadError?: Error;
    mediaType?: string;
}

const mockFile = ({
    claimedSize = 10,
    chunks = [new Uint8Array(4)],
    downloadError,
    mediaType = 'application/pdf',
}: MockFileOptions = {}) => {
    const downloadSignals: AbortSignal[] = [];
    let pendingDownloadError = downloadError;
    const getFileDownloader = vi.fn(async (_nodeUid: string, signal: AbortSignal) => {
        downloadSignals.push(signal);

        return {
            downloadToStream: (stream: WritableStream<Uint8Array<ArrayBuffer>>) => ({
                completion: async () => {
                    if (pendingDownloadError) {
                        const error = pendingDownloadError;
                        pendingDownloadError = undefined;
                        throw error;
                    }

                    const writer = stream.getWriter();

                    for (const chunk of chunks) {
                        await writer.write(chunk);
                    }

                    await writer.close();
                },
            }),
        };
    });

    driveMocks.authURLAccess.mockResolvedValue({
        getRootNode: async () => ({
            type: NodeType.File,
            uid: 'node',
            name: { ok: true, value: 'report.pdf' },
            mediaType,
            activeRevision: { claimedSize },
        }),
        iterateThumbnails: () => [],
        getFileDownloader,
    });

    return { getFileDownloader, downloadSignals };
};

const open = async (report = vi.fn()) => {
    openAttachment(FILE_LINK, true, report);
    await vi.waitFor(() => expect(getAttachmentSnapshot(FILE_LINK).status).not.toBe('loading'));

    return report;
};

const getDownload = (url = FILE_LINK) => {
    const snapshot = getAttachmentSnapshot(url);

    return snapshot.status === 'ready' ? snapshot.download : undefined;
};

describe('attachmentStore', () => {
    const createObjectURL = vi.fn(() => 'blob:test');
    const revokeObjectURL = vi.fn();

    beforeEach(() => {
        Object.assign(URL, { createObjectURL, revokeObjectURL });
    });

    afterEach(() => {
        clearAttachmentStore();
        driveMocks.authURLAccess.mockReset();
        createObjectURL.mockClear();
        revokeObjectURL.mockClear();
    });

    it('notifies subscribers when an attachment changes state, until they unsubscribe', async () => {
        mockFile();
        const listener = vi.fn();
        const unsubscribe = subscribeToAttachments(listener);

        await open();

        expect(listener).toHaveBeenCalled();

        unsubscribe();
        listener.mockClear();
        clearAttachmentStore();

        expect(listener).not.toHaveBeenCalled();
    });

    it('stops listening to the session signal once a download finishes', async () => {
        mockFile();
        const report = await open();
        const addListener = vi.spyOn(AbortSignal.prototype, 'addEventListener');
        const removeListener = vi.spyOn(AbortSignal.prototype, 'removeEventListener');

        await downloadAttachment(FILE_LINK, report);

        const added = addListener.mock.calls.filter(([type]) => type === 'abort').map(([, listener]) => listener);
        const removed = removeListener.mock.calls.map(([, listener]) => listener);
        addListener.mockRestore();
        removeListener.mockRestore();

        expect(getDownload()?.status).toBe('done');
        expect(added).not.toHaveLength(0);
        expect(removed).toEqual(expect.arrayContaining(added));
    });

    describe('memory kept for downloads', () => {
        const openOther = async (report: Awaited<ReturnType<typeof open>>) => {
            openAttachment(OTHER_FILE_LINK, true, report);
            await vi.waitFor(() => expect(getAttachmentSnapshot(OTHER_FILE_LINK).status).toBe('ready'));
        };

        it('releases the oldest download once the kept bytes exceed the cap, and downloads it again when asked', async () => {
            const { getFileDownloader } = mockFile({ chunks: [new Uint8Array(600)] });
            const report = await open();
            await openOther(report);

            await downloadAttachment(FILE_LINK, report);
            await downloadAttachment(OTHER_FILE_LINK, report);

            expect(getDownload(FILE_LINK)).toEqual({ status: 'idle' });
            expect(getDownload(OTHER_FILE_LINK)?.status).toBe('done');
            expect(revokeObjectURL).toHaveBeenCalledTimes(1);

            await downloadAttachment(FILE_LINK, report);

            expect(getDownload(FILE_LINK)?.status).toBe('done');
            expect(getDownload(OTHER_FILE_LINK)).toEqual({ status: 'idle' });
            expect(getFileDownloader).toHaveBeenCalledTimes(3);
        });

        it('keeps the newest download even when it alone is above the cap', async () => {
            mockFile({ claimedSize: 1024, chunks: [new Uint8Array(1024)] });
            const report = await open();

            await downloadAttachment(FILE_LINK, report);

            expect(getDownload()?.status).toBe('done');
            expect(revokeObjectURL).not.toHaveBeenCalled();
        });

        it('keeps a download pinned twice until both pins end', async () => {
            mockFile({ chunks: [new Uint8Array(600)] });
            const report = await open();
            await openOther(report);
            await downloadAttachment(FILE_LINK, report);
            const unpinCard = pinAttachmentDownload(FILE_LINK, report);
            const unpinVideo = pinAttachmentDownload(FILE_LINK, report);
            await downloadAttachment(OTHER_FILE_LINK, report);

            unpinVideo();
            unpinVideo();

            expect(getDownload(FILE_LINK)?.status).toBe('done');

            unpinCard();

            expect(getDownload(FILE_LINK)).toEqual({ status: 'idle' });
            expect(getDownload(OTHER_FILE_LINK)?.status).toBe('done');
        });

        it('ignores a pin ended after the store was cleared', async () => {
            mockFile({ chunks: [new Uint8Array(600)] });
            let report = await open();
            const staleUnpin = pinAttachmentDownload(FILE_LINK, report);

            clearAttachmentStore();
            mockFile({ chunks: [new Uint8Array(600)] });
            report = await open();
            await openOther(report);
            await downloadAttachment(FILE_LINK, report);
            pinAttachmentDownload(FILE_LINK, report);
            await downloadAttachment(OTHER_FILE_LINK, report);

            staleUnpin();

            expect(getDownload(FILE_LINK)?.status).toBe('done');
        });

        it('downloads a released inline image again once its card is on screen', async () => {
            const { getFileDownloader } = mockFile({
                mediaType: 'image/png',
                chunks: [new Uint8Array([...PNG_SIGNATURE, ...new Array(592).fill(0)])],
            });
            const report = await open();
            await vi.waitFor(() => expect(getDownload()?.status).toBe('done'));
            await openOther(report);
            await vi.waitFor(() => expect(getDownload(OTHER_FILE_LINK)?.status).toBe('done'));

            expect(getDownload(FILE_LINK)).toEqual({ status: 'idle' });

            pinAttachmentDownload(FILE_LINK, report);

            await vi.waitFor(() => expect(getDownload(FILE_LINK)?.status).toBe('done'));
            expect(getDownload(OTHER_FILE_LINK)).toEqual({ status: 'idle' });
            expect(getFileDownloader).toHaveBeenCalledTimes(3);
        });

        it('frees a released download and fetches it again on the next download', async () => {
            const { getFileDownloader } = mockFile();
            const report = await open();
            await downloadAttachment(FILE_LINK, report);

            releaseAttachmentDownload(FILE_LINK);

            expect(getDownload()).toEqual({ status: 'idle' });
            expect(revokeObjectURL).toHaveBeenCalledTimes(1);

            await downloadAttachment(FILE_LINK, report);

            expect(getDownload()?.status).toBe('done');
            expect(getFileDownloader).toHaveBeenCalledTimes(2);
        });
    });

    describe('manual download cap', () => {
        it('stops buffering once the bytes received exceed the cap, whatever size the sender claimed', async () => {
            const { downloadSignals } = mockFile({
                claimedSize: 10,
                chunks: [new Uint8Array(600), new Uint8Array(600), new Uint8Array(600)],
            });
            const report = await open();

            await downloadAttachment(FILE_LINK, report);

            expect(getDownload()).toEqual({ status: 'failed', isTooLarge: true });
            expect(downloadSignals[0].aborted).toBe(true);
            expect(createObjectURL).not.toHaveBeenCalled();
            expect(report).not.toHaveBeenCalled();
        });

        it('does not request the file when the claimed size is above the cap', async () => {
            const { getFileDownloader } = mockFile({ claimedSize: 1025 });
            const report = await open();

            await downloadAttachment(FILE_LINK, report);

            expect(getFileDownloader).not.toHaveBeenCalled();
            expect(getDownload()).toEqual({ status: 'failed', isTooLarge: true });
        });

        it('gives a file that is not an inline image or video an opaque type, whatever its bytes', async () => {
            const html = new TextEncoder().encode('<svg onload="alert(1)"></svg>');
            mockFile({ chunks: [new Uint8Array(html)] });
            const report = await open();

            await downloadAttachment(FILE_LINK, report);

            const download = getDownload();
            expect(download?.status === 'done' && download.blob.type).toBe('application/octet-stream');
        });
    });

    describe('opening a link', () => {
        it('reports an unexpected error with a fixed message and without the link', async () => {
            driveMocks.authURLAccess.mockRejectedValue(new Error(`boom ${FILE_LINK}`));
            const report = await open();

            expect(getAttachmentSnapshot(FILE_LINK)).toEqual({ status: 'unavailable' });
            expect(report).toHaveBeenCalledTimes(1);
            expect(report).toHaveBeenCalledWith('Failed to open a chat attachment', expect.anything());
            expect(JSON.stringify(report.mock.calls)).not.toContain(URL_FRAGMENT);
        });
    });

    describe('downloading', () => {
        it('reports an unexpected download error without the link', async () => {
            mockFile({ downloadError: new Error(`boom ${FILE_LINK}`) });
            const report = await open();

            await downloadAttachment(FILE_LINK, report);

            expect(getDownload()).toEqual({ status: 'failed' });
            expect(report).toHaveBeenCalledWith('Failed to download a chat attachment', expect.anything());
            expect(JSON.stringify(report.mock.calls)).not.toContain(URL_FRAGMENT);
        });
    });
});
