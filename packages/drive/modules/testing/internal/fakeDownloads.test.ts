// @vitest-environment node

import { describe, expect, it } from 'vitest';

import { AbortError } from '../../../sdk';
import { createFakeDriveVolume } from './fakeDriveVolume';

const createVolume = () => createFakeDriveVolume({ file: { name: 'a.txt', content: { type: 'size', size: '5MB' } } });

/** A stream that keeps what is written, as the app gives the downloader. */
const createSink = () => {
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    const stream = new WritableStream<Uint8Array<ArrayBuffer>>({
        write: (chunk) => {
            chunks.push(chunk);
        },
    });
    return { stream, size: () => chunks.reduce((total, chunk) => total + chunk.length, 0) };
};

describe('fake downloads', () => {
    it('writes the file size in blocks, with the progress, and leaves the stream open, as the SDK', async () => {
        const { drive } = createVolume();
        const sink = createSink();
        const progress: number[] = [];

        const downloader = await drive.getFileDownloader('volume~file');
        await downloader.downloadToStream(sink.stream, (bytes) => progress.push(bytes)).completion();

        expect(downloader.getClaimedSizeInBytes()).toBe(5 * 1024 * 1024);
        expect(sink.size()).toBe(5 * 1024 * 1024);
        expect(progress).toEqual([4 * 1024 * 1024, 5 * 1024 * 1024]);
        expect(sink.stream.locked).toBe(false);
    });

    it('fails with the network error of the block requests', async () => {
        const { drive, downloads } = createVolume();
        downloads.behaviour = 'fail';

        const downloader = await drive.getFileDownloader('volume~file');
        const completion = downloader.downloadToStream(createSink().stream).completion();

        await expect(completion).rejects.toMatchObject({ name: 'NetworkError', message: 'Failed to fetch' });
    });

    it('stays in progress until cancelled, then fails with an abort error, as the SDK', async () => {
        const { drive, downloads } = createVolume();
        downloads.behaviour = 'hang';
        const abortController = new AbortController();

        const downloader = await drive.getFileDownloader('volume~file', abortController.signal);
        const completion = downloader.downloadToStream(createSink().stream).completion();
        abortController.abort();

        await expect(completion).rejects.toBeInstanceOf(AbortError);
    });

    it.each([4, 5])('rejects when cancelled after %i MB of progress', async (megabytes) => {
        const { drive } = createVolume();
        const sink = createSink();
        const controller = new AbortController();
        const downloader = await drive.getFileDownloader('volume~file', controller.signal);
        const limit = megabytes * 1024 * 1024;

        const download = downloader.downloadToStream(sink.stream, (bytes) => {
            if (bytes === limit) {
                controller.abort();
            }
        });

        await expect(download.completion()).rejects.toBeInstanceOf(AbortError);
        expect(sink.size()).toBe(limit);
        expect(sink.stream.locked).toBe(false);
    });

    it('starts a download once, as the SDK', async () => {
        const { drive } = createVolume();

        const downloader = await drive.getFileDownloader('volume~file');
        await downloader.downloadToStream(createSink().stream).completion();

        expect(() => downloader.downloadToStream(createSink().stream)).toThrow('Download already started');
    });

    it('has no invitations', async () => {
        const { drive, photos } = createVolume();

        expect(await Array.fromAsync(drive.iterateInvitations())).toEqual([]);
        expect(await Array.fromAsync(photos.iterateInvitations())).toEqual([]);
    });
});
