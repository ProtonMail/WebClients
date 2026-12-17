// @vitest-environment node
import { MessageChannel } from 'node:worker_threads';

import { BLOCK_SIZE } from './rangeSize';
import { serveFileRanges } from './ranges';
import { createFileReader } from './readFile';

it('skips queued reads for a cancelled request and reuses a block already in flight', async () => {
    const size = BLOCK_SIZE * 3;
    const { port1, port2 } = new MessageChannel();
    const reading = Promise.withResolvers<void>();
    const done = Promise.withResolvers<Blob>();
    const read = vi.fn(async (start: number, length: number) => {
        if (!start) {
            reading.resolve();
            return done.promise;
        }
        return new Blob([new Uint8Array(length)]);
    });
    const onFailure = vi.fn();
    const close = serveFileRanges(port1 as unknown as MessagePort, size, read, onFailure);

    try {
        const file = createFileReader(port2 as unknown as MessagePort, size);
        const oldTrack = new AbortController();
        const active = file(0, BLOCK_SIZE + 1, oldTrack.signal);
        await reading.promise;
        const queued = file(BLOCK_SIZE, 1, oldTrack.signal);
        oldTrack.abort();
        const replacement = file(BLOCK_SIZE * 2, 1);
        const reuse = file(0, 1);
        done.resolve(new Blob([new Uint8Array(BLOCK_SIZE).fill(42)]));
        await expect(active).rejects.toMatchObject({ name: 'AbortError' });
        await expect(queued).rejects.toMatchObject({ name: 'AbortError' });
        expect(await replacement).toEqual(Uint8Array.of(0));
        expect(await reuse).toEqual(Uint8Array.of(42));
        expect(read.mock.calls).toEqual([
            [0, BLOCK_SIZE],
            [BLOCK_SIZE * 2, BLOCK_SIZE],
        ]);
        expect(onFailure).not.toHaveBeenCalled();
    } finally {
        close();
        port2.close();
    }
});
