import { z } from 'zod';

import { BLOCK_SIZE } from './rangeSize';

const readRequest = z.strictObject({
    offset: z.int().nonnegative(),
    length: z.int().positive().max(BLOCK_SIZE),
});

/** This port can read only through the closure for the displayed file. One request at a time. */
export function serveFileRanges(
    port: MessagePort,
    size: number,
    read: (start: number, length: number) => Promise<Blob>,
    onFailure: () => void
) {
    let closed = false;
    let busy = false;
    const close = () => {
        closed = true;
        port.close();
    };
    const fail = () => {
        if (!closed) {
            close();
            onFailure();
        }
    };
    port.onmessageerror = fail;
    port.onmessage = async ({ data }: MessageEvent<unknown>) => {
        if (closed) {
            return;
        }
        if (data === 'playback-failed') {
            fail();
            return;
        }
        const request = readRequest.safeParse(data);
        if (busy || !request.success || request.data.offset > size - request.data.length) {
            fail();
            return;
        }
        busy = true;
        try {
            const { offset, length } = request.data;
            const blob = await read(offset, length);
            if (blob.size !== length) {
                throw new Error('Incomplete video range');
            }
            if (!closed) {
                port.postMessage(blob);
            }
        } catch {
            fail();
        } finally {
            busy = false;
        }
    };
    return close;
}
