import { PlaybackError } from './playbackError';
import { BLOCK_SIZE } from './rangeSize';

/** Serializes access to the file port. The cache belongs to this frame and dies with it. */
export function createFileReader(port: MessagePort, size: number) {
    const blocks = new Map<number, Uint8Array<ArrayBuffer>>();
    let tail = Promise.resolve();
    const getBlock = (offset: number, signal?: AbortSignal) => {
        const cached = blocks.get(offset);
        if (cached) {
            return cached;
        }
        const pending = tail.then(async () => {
            signal?.throwIfAborted();
            // A different caller may have loaded this block while the request was queued.
            const cached = blocks.get(offset);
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
            blocks.set(offset, bytes);
            if (blocks.size > 16) {
                const oldest = blocks.keys().next();
                if (!oldest.done) {
                    blocks.delete(oldest.value);
                }
            }
            return bytes;
        });
        tail = pending.then(
            () => {},
            () => {}
        );
        return pending;
    };
    return async (start: number, length: number, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> => {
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
            const block = await getBlock(offset, signal);
            signal?.throwIfAborted();
            const chunk = block.subarray(position - offset, position - offset + output.length - copied);
            output.set(chunk, copied);
            copied += chunk.length;
        }
        return output;
    };
}
