import type { DownloadController, FileDownloader, NodeEntity } from '@protontech/drive-sdk';

/**
 * The downloader of a file of a fake volume: its content is zeros, as many as its size. As the SDK, the download writes
 * the content to the stream and releases it, without closing it.
 */
export const createFakeFileDownloader = (node: NodeEntity): FileDownloader => {
    const size = node.activeRevision?.storageSize ?? 0;
    const content = () => new Uint8Array(size);

    const download = (stream: WritableStream, onProgress?: (downloadedBytes: number) => void): DownloadController => {
        const writer = stream.getWriter();
        const done = (async () => {
            if (size > 0) {
                await writer.write(content());
                onProgress?.(size);
            }
            writer.releaseLock();
        })();
        return {
            pause: () => {},
            resume: () => {},
            completion: () => done,
            isDownloadCompleteWithSignatureIssues: () => false,
        };
    };

    return {
        getClaimedSizeInBytes: () => size,
        downloadToStream: download,
        unsafeDownloadToStream: download,
        getSeekableStream: () => {
            throw new Error('Seekable streams are not served by the fake: stub getFileDownloader in the test');
        },
    };
};
