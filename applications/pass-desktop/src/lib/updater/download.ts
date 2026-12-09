import { type Session, app } from 'electron';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdir, rename, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream } from 'node:stream/web';

import type { Maybe } from '@proton/pass/types/utils';

const PROGRESS_THROTTLE_MS = 100;
const IDLE_TIMEOUT_MS = 60_000;
const UPDATE_EXTENSIONS = ['.msix', '.zip'];
const SHA512_HEX = /^[0-9a-f]{128}$/i;

export type UpdateFile = { url: string; sha512: string; version: string };

export const getUpdateDownloadDir = () => join(app.getPath('userData'), 'updates');

// manifest values end up in a file path: only a validated hash and a known extension get there
const getUpdateFilePath = ({ url, sha512 }: UpdateFile) => {
    const ext = extname(new URL(url).pathname).toLowerCase();
    if (!SHA512_HEX.test(sha512)) throw new Error('Invalid SHA-512 checksum');
    if (!UPDATE_EXTENSIONS.includes(ext)) throw new Error(`Unsupported update file type "${ext}"`);
    return join(getUpdateDownloadDir(), `${sha512.slice(0, 16).toLowerCase()}${ext}`);
};

const createIdleTimeout = (ms: number) => {
    const controller = new AbortController();
    let timer: Maybe<NodeJS.Timeout>;

    const reset = () => {
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort(new Error(`Download stalled for ${ms / 1_000}s`)), ms);
    };

    return { signal: controller.signal, reset, clear: () => clearTimeout(timer) };
};

const sha512FromFile = async (path: string) => {
    const hash = createHash('sha512');
    await pipeline(createReadStream(path), hash);
    return hash.digest('hex');
};

const isVerifiedFile = (path: string, sha512: string) =>
    access(path)
        .then(() => sha512FromFile(path))
        .then((actual) => actual === sha512.toLowerCase())
        .catch(() => false);

const createProgressReporter = (total: number, onProgress: (progress: number) => void) => {
    let received = 0;
    let lastReport = 0;

    return (chunkLength: number) => {
        received += chunkLength;
        const now = Date.now();
        if (total > 0 && now - lastReport >= PROGRESS_THROTTLE_MS) {
            lastReport = now;
            onProgress(Math.floor((received / total) * 100));
        }
    };
};

export const downloadUpdate = async (
    session: Session,
    file: UpdateFile,
    onProgress: (progress: number) => void
): Promise<string> => {
    const dest = getUpdateFilePath(file);
    if (await isVerifiedFile(dest, file.sha512)) return dest;

    await mkdir(getUpdateDownloadDir(), { recursive: true });
    const partial = `${dest}.part`;
    const idle = createIdleTimeout(IDLE_TIMEOUT_MS);

    try {
        idle.reset();
        const response = await session.fetch(file.url, { signal: idle.signal });
        if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);

        const hash = createHash('sha512');
        const report = createProgressReporter(Number(response.headers.get('content-length')) || 0, onProgress);

        await pipeline(
            Readable.fromWeb(response.body as ReadableStream<Uint8Array<ArrayBuffer>>),
            async function* (source: AsyncIterable<Buffer>) {
                for await (const chunk of source) {
                    idle.reset();
                    hash.update(chunk);
                    report(chunk.length);
                    yield chunk;
                }
            },
            createWriteStream(partial),
            { signal: idle.signal }
        );

        const actual = hash.digest('hex');
        if (actual !== file.sha512.toLowerCase()) {
            throw new Error(`SHA-512 mismatch for ${file.url}, expected=${file.sha512}, actual=${actual}`);
        }

        await rename(partial, dest);
        onProgress(100);
        return dest;
    } catch (err) {
        await rm(partial, { force: true });
        throw idle.signal.aborted ? idle.signal.reason : err;
    } finally {
        idle.clear();
    }
};

export const clearUpdateDownloads = () => rm(getUpdateDownloadDir(), { recursive: true, force: true });
