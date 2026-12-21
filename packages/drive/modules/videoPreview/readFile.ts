import { PlaybackError } from './playbackError';
import { BLOCK_SIZE } from './rangeSize';

/** Serializes access to the file port. The cache belongs to this frame and dies with it. */
export function createFileReader(port: MessagePort, size: number) {
    const blocks = new Map<number, Uint8Array<ArrayBuffer>>();
    const subtitleBlocks = new Map<number, Uint8Array<ArrayBuffer>>();
    // The container index is often at EOF. Subtitle discovery revisits it after playback starts.
    const tailBlocks = new Map<number, Uint8Array<ArrayBuffer>>();
    let playbackPending = 0;
    let tail = Promise.resolve();
    function getCachedBlock(offset: number, forSubtitles: boolean) {
        const cached = blocks.get(offset) ?? subtitleBlocks.get(offset) ?? tailBlocks.get(offset);
        if (cached && !forSubtitles && subtitleBlocks.delete(offset)) {
            cacheBlock(blocks, 16, offset, cached);
        }
        return cached;
    }

    async function getBlock(
        offset: number,
        signal: AbortSignal | undefined,
        forSubtitles: boolean,
        yieldToPlayback?: () => boolean
    ) {
        const cached = getCachedBlock(offset, forSubtitles);
        if (cached) {
            return cached;
        }
        // An in-flight range cannot be preempted. At each block boundary let pending video reads go first.
        while (yieldToPlayback?.() && playbackPending > 0) {
            signal?.throwIfAborted();
            await tail;
        }
        if (!forSubtitles) {
            playbackPending++;
        }
        const pending = tail.then(async () => {
            signal?.throwIfAborted();
            const cached = getCachedBlock(offset, forSubtitles);
            if (cached) {
                return cached;
            }
            const length = Math.min(BLOCK_SIZE, size - offset);
            const blob = await new Promise<Blob>((resolve, reject) => {
                port.onmessageerror = () => reject(new PlaybackError('range_read'));
                port.onmessage = ({ data }: MessageEvent<unknown>) => {
                    if (data instanceof Blob && data.size === length) {
                        resolve(data);
                    } else {
                        reject(new PlaybackError('invalid_range'));
                    }
                };
                port.postMessage({ offset, length });
            });
            // Keep a completed block for the next track even if its caller was cancelled.
            const bytes = new Uint8Array(await blob.arrayBuffer());
            if (size - offset <= 2 * BLOCK_SIZE) {
                tailBlocks.set(offset, bytes);
            }
            if (forSubtitles) {
                cacheBlock(subtitleBlocks, 4, offset, bytes);
            } else {
                cacheBlock(blocks, 16, offset, bytes);
            }
            return bytes;
        });
        const finished = pending.finally(() => {
            if (!forSubtitles) {
                playbackPending--;
            }
        });
        tail = finished.then(
            () => {},
            () => {}
        );
        return finished;
    }

    async function read(
        start: number,
        length: number,
        signal?: AbortSignal,
        forSubtitles = false,
        yieldToPlayback?: () => boolean
    ): Promise<Uint8Array<ArrayBuffer>> {
        if (
            !Number.isSafeInteger(start) ||
            start < 0 ||
            !Number.isSafeInteger(length) ||
            length < 0 ||
            length > 16 * 1024 * 1024
        ) {
            throw new PlaybackError('invalid_range');
        }
        signal?.throwIfAborted();
        const output = new Uint8Array(Math.max(0, Math.min(length, size - start)));
        let copied = 0;
        while (copied < output.length) {
            const position = start + copied;
            const offset = position - (position % BLOCK_SIZE);
            const block = await getBlock(offset, signal, forSubtitles, yieldToPlayback);
            signal?.throwIfAborted();
            const chunk = block.subarray(position - offset, position - offset + output.length - copied);
            output.set(chunk, copied);
            copied += chunk.length;
        }
        return output;
    }

    return Object.assign(read, {
        subtitles: (start: number, length: number, signal?: AbortSignal, yieldToPlayback: () => boolean = () => true) =>
            read(start, length, signal, true, yieldToPlayback),
    });
}

function cacheBlock(
    cache: Map<number, Uint8Array<ArrayBuffer>>,
    limit: number,
    offset: number,
    bytes: Uint8Array<ArrayBuffer>
) {
    cache.set(offset, bytes);
    if (cache.size > limit) {
        const oldest = cache.keys().next();
        if (!oldest.done) {
            cache.delete(oldest.value);
        }
    }
}
