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

it.each([
    { buffering: true, order: [0, 2 * BLOCK_SIZE, BLOCK_SIZE] },
    { buffering: false, order: [0, BLOCK_SIZE, 2 * BLOCK_SIZE] },
])('prioritizes playback reads only while buffering ($buffering)', async ({ buffering, order }) => {
    const { port1, port2 } = new MessageChannel();
    const gate = Promise.withResolvers<void>();
    const started = Promise.withResolvers<void>();
    const read = vi.fn(async (offset: number, length: number) => {
        if (offset === 0) {
            started.resolve();
            await gate.promise;
        }
        return new Blob([new Uint8Array(length)]);
    });
    const close = serveFileRanges(port1 as unknown as MessagePort, 4 * BLOCK_SIZE, read, vi.fn());

    try {
        const file = createFileReader(port2 as unknown as MessagePort, 4 * BLOCK_SIZE);
        const first = file(0, 1);
        await started.promise;
        const subtitles = file.subtitles(BLOCK_SIZE, 1, undefined, () => buffering);
        const playback = file(2 * BLOCK_SIZE, 1);
        gate.resolve();
        await Promise.all([first, subtitles, playback]);
        expect(read.mock.calls.map(([offset]) => offset)).toEqual(order);
    } finally {
        gate.resolve();
        close();
        port2.close();
    }
});

it('keeps playback blocks cached during subtitle scans and reuses a prefetched subtitle block', async () => {
    const { port1, port2 } = new MessageChannel();
    const size = 22 * BLOCK_SIZE;
    const read = vi.fn(async (_offset: number, length: number) => new Blob([new Uint8Array(length)]));
    const close = serveFileRanges(port1 as unknown as MessagePort, size, read, vi.fn());

    try {
        const file = createFileReader(port2 as unknown as MessagePort, size);
        await file(0, 16 * BLOCK_SIZE);
        await file.subtitles(16 * BLOCK_SIZE, 6 * BLOCK_SIZE);
        read.mockClear();
        await file(0, 1);
        await file(21 * BLOCK_SIZE, 1);
        expect(read).not.toHaveBeenCalled();
    } finally {
        close();
        port2.close();
    }
});

it('keeps the file index available for subtitle discovery after the playback cache rolls over', async () => {
    const { port1, port2 } = new MessageChannel();
    const size = 24 * BLOCK_SIZE;
    const read = vi.fn(async (_offset: number, length: number) => new Blob([new Uint8Array(length)]));
    const close = serveFileRanges(port1 as unknown as MessagePort, size, read, vi.fn());
    try {
        const file = createFileReader(port2 as unknown as MessagePort, size);
        await file(size - BLOCK_SIZE - 1, 2);
        await file(0, 17 * BLOCK_SIZE);
        read.mockClear();
        await file.subtitles(size - BLOCK_SIZE - 1, 2);
        expect(read).not.toHaveBeenCalled();
    } finally {
        close();
        port2.close();
    }
});
