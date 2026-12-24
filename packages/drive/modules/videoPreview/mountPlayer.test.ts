import { Blob as NodeBlob } from 'node:buffer';
import { MessageChannel as NodeMessageChannel } from 'node:worker_threads';

import { createSandbox } from '../sandbox/host';
import { mountVideoPlayer } from './mountPlayer';
import { createPlayerApi } from './startPlayer';
import { getVideoLabels } from './videoLabels';
import type { PlayerApi } from './videoPlayer.sandboxed';

const { frame, createDriver, mount } = vi.hoisted(() => ({
    frame: {
        mountPlayer: vi.fn<(...args: Parameters<PlayerApi['mountPlayer']>) => Promise<unknown>>(),
        destroy: vi.fn(),
    },
    createDriver: vi.fn(),
    mount: vi.fn(),
}));

vi.mock('../sandbox/host', () => ({ createSandbox: vi.fn(() => frame) }));
vi.mock('./ffmpeg/asset', () => ({ ffmpegAssetUrl: '/assets/proton-stream-ffmpeg.wasm' }));
vi.mock('./mountPlayback', () => ({ mountPlayback: mount }));

beforeEach(() => {
    vi.stubGlobal('MessageChannel', NodeMessageChannel);
    vi.clearAllMocks();
    mount.mockReturnValue(vi.fn());
    frame.mountPlayer.mockImplementation(createPlayerApi(createDriver).mountPlayer);
});

afterEach(() => {
    window.dispatchEvent(new Event('pagehide'));
    vi.unstubAllGlobals();
});

function requestRange(port: MessagePort, offset: number, length: number) {
    return new Promise<Blob>((resolve) => {
        port.onmessage = ({ data }: MessageEvent<Blob>) => resolve(data);
        port.postMessage({ offset, length });
    });
}

it('mounts only one player per frame and disposes it once on pagehide', async () => {
    const dispose = vi.fn();
    mount.mockReturnValueOnce(dispose);
    const { mountPlayer } = createPlayerApi(createDriver);
    const first = new MessageChannel();
    const second = new MessageChannel();
    try {
        await expect(mountPlayer(first.port2, 42, undefined, false, true, getVideoLabels())).resolves.toMatchObject({
            ok: true,
        });
        await expect(mountPlayer(second.port2, 42, undefined, false, true, getVideoLabels())).resolves.toEqual({
            ok: false,
            error: 'duplicate_mount',
        });
        expect(mount).toHaveBeenCalledOnce();
        expect(dispose).not.toHaveBeenCalled();
        window.dispatchEvent(new Event('pagehide'));
        window.dispatchEvent(new Event('pagehide'));
        expect(dispose).toHaveBeenCalledOnce();
    } finally {
        first.port1.close();
        second.port1.close();
    }
});

it('returns a safe result for a driver startup exception and falls back once', async () => {
    createDriver.mockImplementationOnce(() => {
        throw new Error('Private parser details');
    });
    const fail = vi.fn();
    const dispose = mountVideoPlayer(document.createElement('div'), 42, vi.fn(), fail);
    await expect(frame.mountPlayer.mock.results[0].value).resolves.toEqual({ ok: false, error: 'startup' });
    dispose();
    expect(fail).toHaveBeenCalledOnce();
    expect(frame.destroy).toHaveBeenCalledOnce();
    expect(fail).toHaveBeenCalledWith({ code: 'startup', phase: 'startup' });
    expect(mount).not.toHaveBeenCalled();
});

it('keeps the splash until the sandbox reports playable data', async () => {
    mount.mockReturnValueOnce(vi.fn());
    const onReady = vi.fn();
    const dispose = mountVideoPlayer(document.createElement('div'), 42, vi.fn(), vi.fn(), { onReady });
    try {
        await frame.mountPlayer.mock.results[0].value;
        expect(onReady).not.toHaveBeenCalled();
        frame.mountPlayer.mock.calls[0][0].postMessage({ event: 'canplay' });
        await vi.waitFor(() => expect(onReady).toHaveBeenCalledOnce());
    } finally {
        dispose();
    }
});

it('uses the same fallback for playback failures after startup', async () => {
    mount.mockReturnValueOnce(vi.fn());
    const fail = vi.fn();
    const dispose = mountVideoPlayer(document.createElement('div'), 42, vi.fn(), fail);
    try {
        await expect(frame.mountPlayer.mock.results[0].value).resolves.toEqual({ ok: true, value: true });
        expect(fail).not.toHaveBeenCalled();
        const reportFailure = mount.mock.calls[0][4];
        reportFailure('unsupported_video', 'playback');
        reportFailure('unsupported_video', 'playback');
        await vi.waitFor(() => expect(fail).toHaveBeenCalledOnce());
        expect(fail).toHaveBeenCalledWith({ code: 'unsupported_video', phase: 'playback' });
    } finally {
        dispose();
    }
    expect(frame.destroy).toHaveBeenCalledOnce();
});

it('ignores a startup rejection after the preview closes', async () => {
    const pending = Promise.withResolvers<Awaited<ReturnType<PlayerApi['mountPlayer']>>>();
    frame.mountPlayer.mockReturnValueOnce(pending.promise);
    const fail = vi.fn();
    const dispose = mountVideoPlayer(document.createElement('div'), 42, vi.fn(), fail);
    dispose();
    pending.reject(new Error('Closed'));
    await expect(pending.promise).rejects.toThrow('Closed');
    expect(fail).not.toHaveBeenCalled();
    expect(frame.destroy).toHaveBeenCalledOnce();
});

it('rejects untrusted startup error text before calling the host', async () => {
    frame.mountPlayer.mockResolvedValueOnce({ ok: false, error: 'private-file.mov' });
    const fail = vi.fn();
    const dispose = mountVideoPlayer(document.createElement('div'), 42, vi.fn(), fail);
    try {
        await vi.waitFor(() => expect(fail).toHaveBeenCalledWith({ code: 'protocol', phase: 'startup' }));
    } finally {
        dispose();
    }
});

it('serves the inspected header and only requests missing bytes from the SDK', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    mount.mockReturnValueOnce(vi.fn());
    const seek = vi.fn().mockResolvedValue(undefined);
    const read = vi.fn().mockResolvedValue({ value: Uint8Array.of(5, 6), done: false });
    const createStream = vi.fn(() => Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), { seek, read }));
    const fail = vi.fn();
    const dispose = mountVideoPlayer(document.createElement('div'), 6, createStream, fail, {
        initialBytes: Uint8Array.of(1, 2, 3, 4),
    });

    try {
        const port = frame.mountPlayer.mock.calls[0][0];
        const cached = await requestRange(port, 0, 4);
        expect(new Uint8Array(await cached.arrayBuffer())).toEqual(Uint8Array.of(1, 2, 3, 4));
        expect(createStream).not.toHaveBeenCalled();

        const overlap = await requestRange(port, 2, 4);
        expect(new Uint8Array(await overlap.arrayBuffer())).toEqual(Uint8Array.of(3, 4, 5, 6));
        expect(createStream).toHaveBeenCalledOnce();
        expect(seek).toHaveBeenCalledExactlyOnceWith(4);
        expect(read).toHaveBeenCalledExactlyOnceWith(2);
        expect(fail).not.toHaveBeenCalled();
    } finally {
        dispose();
    }
});

it('reuses downloaded bytes when seeking between distant blocks and evicts the least recent page', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    const pageSize = 4 * 1024 * 1024;
    let position = 0;
    const seek = vi.fn((offset: number) => {
        position = offset;
    });
    const read = vi.fn(async (length: number) => ({
        value: new Uint8Array(length).fill(position / pageSize),
        done: false,
    }));
    const createStream = () => Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), { seek, read });
    const fail = vi.fn();
    const onDiagnostic = vi.fn();
    const onPageRead = vi.fn();
    const dispose = mountVideoPlayer(document.createElement('div'), 12 * pageSize + 2, createStream, fail, {
        onDiagnostic,
        onPageRead,
    });

    try {
        const port = frame.mountPlayer.mock.calls[0][0];
        for (const [page, offset] of [
            [0, 256],
            [11, 256],
            [0, 512],
            [11, 512],
            [0, 768],
        ] as const) {
            const result = await requestRange(port, page * pageSize + offset, 1);
            expect(new Uint8Array(await result.arrayBuffer())).toEqual(Uint8Array.of(page));
        }
        expect(seek.mock.calls).toEqual([[0], [11 * pageSize]]);
        expect(read).toHaveBeenCalledTimes(2);

        expect(onPageRead).toHaveBeenCalledTimes(2);
        expect(onDiagnostic.mock.calls.filter(([event]) => event === 'page_hit')).toHaveLength(3);
        expect(onDiagnostic.mock.calls.filter(([event]) => event === 'page_miss')).toHaveLength(2);

        const spanning = await requestRange(port, 12 * pageSize - 1, 3);
        expect(new Uint8Array(await spanning.arrayBuffer())).toEqual(Uint8Array.of(11, 12, 12));
        expect(read).toHaveBeenLastCalledWith(2);
        for (const page of [2, 3, 11, 0]) {
            await requestRange(port, page * pageSize, 1);
        }
        expect(seek.mock.calls).toEqual([[0], [11 * pageSize], [12 * pageSize], [2 * pageSize], [3 * pageSize], [0]]);
        expect(fail).not.toHaveBeenCalled();
    } finally {
        dispose();
    }
});

it('closes the sandbox and drops a pending range when the preview is disposed', async () => {
    const pending = Promise.withResolvers<{ value: Uint8Array<ArrayBuffer>; done: boolean }>();
    const seek = vi.fn();
    const read = vi.fn(() => pending.promise);
    const createStream = () => Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), { seek, read });
    const fail = vi.fn();
    const dispose = mountVideoPlayer(document.createElement('div'), 42, createStream, fail);
    try {
        const port = frame.mountPlayer.mock.calls[0][0];
        const reply = vi.fn();
        port.onmessage = reply;
        port.postMessage({ offset: 0, length: 1 });
        await vi.waitFor(() => expect(read).toHaveBeenCalledOnce());

        dispose();
        pending.reject(new DOMException('Preview closed', 'AbortError'));
        await expect(pending.promise).rejects.toMatchObject({ name: 'AbortError' });
        expect(frame.destroy).toHaveBeenCalledOnce();
        expect(reply).not.toHaveBeenCalled();
        expect(fail).not.toHaveBeenCalled();
    } finally {
        dispose();
    }
});

it.each(['playback', 'seek'])(
    'loads the Dolby bundle only on request during %s and keeps the iframe title',
    async (phase) => {
        const retire = vi.fn();
        mount.mockReturnValue(retire);
        const fail = vi.fn();
        const dispose = mountVideoPlayer(document.createElement('div'), 42, vi.fn(), fail);

        try {
            await expect(frame.mountPlayer.mock.results[0].value).resolves.toMatchObject({ ok: true });
            expect(createSandbox).toHaveBeenCalledTimes(1);
            expect(createSandbox).toHaveBeenNthCalledWith(
                1,
                expect.objectContaining({
                    name: 'videoPlayer',
                    assets: undefined,
                    sandboxed: expect.objectContaining({ url: expect.stringMatching(/videoPlayer\.sandboxed/) }),
                })
            );
            // The mock exposes the playback callback attached to the first sandbox's file port.
            const firstPort = frame.mountPlayer.mock.calls[0][0];
            firstPort.postMessage({ error: 'needs_dolby', phase });
            // Give the second mock frame its own player lifetime.
            frame.mountPlayer.mockImplementation(createPlayerApi(createDriver).mountPlayer);
            await vi.waitFor(() => expect(createSandbox).toHaveBeenCalledTimes(2));
            expect(frame.destroy).toHaveBeenCalledOnce();
            expect(createSandbox).toHaveBeenNthCalledWith(
                2,
                expect.objectContaining({
                    name: 'videoPlayer',
                    assets: { ffmpeg: '/assets/proton-stream-ffmpeg.wasm' },
                    sandboxed: expect.objectContaining({ url: expect.stringMatching(/videoPlayerDolby\.sandboxed/) }),
                })
            );
            await expect(frame.mountPlayer.mock.results[1].value).resolves.toMatchObject({ ok: true });
            expect(fail).not.toHaveBeenCalled();
            frame.mountPlayer.mock.calls[1][0].postMessage({ error: 'needs_dolby', phase: 'playback' });
            await vi.waitFor(() =>
                expect(fail).toHaveBeenCalledExactlyOnceWith({ code: 'protocol', phase: 'playback' })
            );
            expect(createSandbox).toHaveBeenCalledTimes(2);
        } finally {
            dispose();
        }
    }
);

it('starts the next SDK page before sequential playback asks for it and reuses it', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    const page = 4 * 1024 * 1024;
    const block = 256 * 1024;
    const seek = vi.fn();
    const read = vi.fn(async (length: number) => ({ value: new Uint8Array(length), done: false }));
    const dispose = mountVideoPlayer(
        document.createElement('div'),
        page * 3,
        () => Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), { seek, read }),
        vi.fn()
    );
    try {
        const port = frame.mountPlayer.mock.calls[0][0];
        await requestRange(port, 0, block);
        expect(seek).toHaveBeenCalledOnce();
        await requestRange(port, block, block);
        expect(seek.mock.calls).toEqual([[0], [page]]);
        await requestRange(port, page, block);
        expect(read).toHaveBeenCalledTimes(2);
    } finally {
        dispose();
    }
});

it('overlaps two background SDK reads, shares an in-flight page and keeps distant seeks independent', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    const page = 4 * 1024 * 1024;
    const block = 256 * 1024;
    const gate = Promise.withResolvers<void>();
    const started: number[] = [];
    const signals: AbortSignal[] = [];
    function reader(background: boolean) {
        let position = 0;
        return Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), {
            seek(offset: number) {
                position = offset;
            },
            async read(length: number) {
                started.push(position / page);
                if (background) {
                    await gate.promise;
                }
                return { value: new Uint8Array(length).fill(position / page), done: false };
            },
        });
    }
    const fail = vi.fn();
    const dispose = mountVideoPlayer(document.createElement('div'), page * 10, () => reader(false), fail, {
        openReader: async (signal) => {
            signals.push(signal);
            return reader(true);
        },
    });
    try {
        const port = frame.mountPlayer.mock.calls[0][0];
        for (let i = 0; i < 5; i++) {
            await requestRange(port, i * block, block);
        }
        expect(started).toEqual([0, 1, 2]);
        const seek = await requestRange(port, 8 * page, 1);
        expect(new Uint8Array(await seek.arrayBuffer())[0]).toBe(8);
        const waiting = requestRange(port, 2 * page, 1);
        gate.resolve();
        expect(new Uint8Array(await (await waiting).arrayBuffer())[0]).toBe(2);
        expect(started).toEqual([0, 1, 2, 8]);
        expect(fail).not.toHaveBeenCalled();
    } finally {
        gate.resolve();
        dispose();
    }
    expect(signals).toHaveLength(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
});

it('keeps recently consumed audio pages when speculative video reads complete', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    const page = 4 * 1024 * 1024;
    const block = 256 * 1024;
    const seek = vi.fn();
    const reader = () =>
        Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), {
            seek,
            read: async (length: number) => ({ value: new Uint8Array(length), done: false }),
        });
    const dispose = mountVideoPlayer(document.createElement('div'), page * 9, reader, vi.fn(), {
        openReader: async () => reader(),
    });
    try {
        const port = frame.mountPlayer.mock.calls[0][0];
        await requestRange(port, 0, block);
        for (let i = 0; i < 4; i++) {
            await requestRange(port, 3 * page + i * block, block);
        }
        expect(seek.mock.calls).toEqual([[0], [3 * page], [4 * page], [5 * page]]);
        await requestRange(port, block, block);
        expect(seek).toHaveBeenCalledTimes(4);
    } finally {
        dispose();
    }
});

it('keeps demand reads independent of queued downloads and releases slots on pause, seek and idle', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    vi.useFakeTimers();
    const page = 4 * 1024 * 1024;
    const block = 256 * 1024;
    const signals: AbortSignal[] = [];
    const reader = () =>
        Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), {
            seek: vi.fn(),
            read: async (length: number) => ({ value: new Uint8Array(length), done: false }),
        });
    const gate = Promise.withResolvers<void>();
    const dispose = mountVideoPlayer(document.createElement('div'), page * 9, reader, vi.fn(), {
        openReader: async (signal) => {
            signals.push(signal);
            await gate.promise;
            return reader();
        },
    });
    try {
        const port = frame.mountPlayer.mock.calls[0][0];
        const playback = (event: string) => port.postMessage({ event });
        const sequential = async (offset: number) => {
            await requestRange(port, offset, block);
            await requestRange(port, offset + block, block);
        };
        await sequential(0);
        expect(signals).toHaveLength(2);
        expect((await requestRange(port, page, block)).size).toBe(block);
        playback('pause');
        await sequential(page);
        expect(signals).toHaveLength(2);
        expect(signals.every((signal) => signal.aborted)).toBe(true);
        gate.resolve();
        playback('playing');
        await sequential(page);
        expect(signals).toHaveLength(4);
        playback('seeking');
        await requestRange(port, page * 5, block);
        expect(signals.every((signal) => signal.aborted)).toBe(true);
        await requestRange(port, page * 5 + block, block);
        expect(signals).toHaveLength(6);
        vi.advanceTimersByTime(5000);
        expect(signals.every((signal) => signal.aborted)).toBe(true);
    } finally {
        gate.resolve();
        dispose();
        vi.useRealTimers();
    }
});

it('retries unavailable background readers after a cooldown', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    vi.useFakeTimers();
    const block = 256 * 1024;
    const reader = () =>
        Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), {
            seek: vi.fn(),
            read: async (length: number) => ({ value: new Uint8Array(length), done: false }),
        });
    const openReader = vi
        .fn(async () => reader())
        .mockRejectedValueOnce(new Error())
        .mockRejectedValueOnce(new Error());
    const dispose = mountVideoPlayer(document.createElement('div'), block * 64, reader, vi.fn(), { openReader });
    try {
        const port = frame.mountPlayer.mock.calls[0][0];
        for (let i = 0; i < 3; i++) {
            await requestRange(port, block * i, block);
        }
        expect(openReader).toHaveBeenCalledTimes(2);
        vi.advanceTimersByTime(5100);
        await requestRange(port, block * 3, block);
        expect(openReader).toHaveBeenCalledTimes(4);
    } finally {
        dispose();
        vi.useRealTimers();
    }
});

it('only opens a third background reader when both reads are still pending halfway through a page', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    const page = 4 * 1024 * 1024;
    const block = 256 * 1024;
    const gate = Promise.withResolvers<void>();
    const reader = (slow = false) =>
        Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), {
            seek: vi.fn(),
            read: async (length: number) => {
                if (slow) {
                    await gate.promise;
                }
                return { value: new Uint8Array(length), done: false };
            },
        });
    const openReader = vi.fn(async () => reader(true));
    const dispose = mountVideoPlayer(document.createElement('div'), page * 8, reader, vi.fn(), { openReader });
    try {
        const port = frame.mountPlayer.mock.calls[0][0];
        await requestRange(port, 0, block);
        await requestRange(port, block, block);
        expect(openReader).toHaveBeenCalledTimes(2);
        for (let i = 2; i < 8; i++) {
            await requestRange(port, i * block, block);
        }
        expect(openReader).toHaveBeenCalledTimes(3);
        const waiting = requestRange(port, page, block);
        gate.resolve();
        expect((await waiting).size).toBe(block);
    } finally {
        gate.resolve();
        dispose();
    }
});

it('overlaps the first media page with prefetch and advances past interleaved reads after a tail index', async () => {
    vi.stubGlobal('Blob', NodeBlob);
    const page = 4 * 1024 * 1024;
    const block = 256 * 1024;
    const started: number[] = [];
    const first = Promise.withResolvers<void>();
    const reader = () => {
        let position = 0;
        return Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), {
            seek(offset: number) {
                position = offset;
            },
            async read(length: number) {
                started.push(position);
                if (position === block) {
                    await first.promise;
                }
                return { value: new Uint8Array(length), done: false };
            },
        });
    };
    const dispose = mountVideoPlayer(document.createElement('div'), 8 * page, reader, vi.fn(), {
        initialBytes: new Uint8Array(block),
        openReader: async () => reader(),
    });
    try {
        const port = frame.mountPlayer.mock.calls[0][0];
        await requestRange(port, 8 * page - block, block);
        const loading = requestRange(port, 2 * block, block);
        await vi.waitFor(() => expect(started).toEqual(expect.arrayContaining([7 * page, block, page, 2 * page])));
        first.resolve();
        await loading;
        await requestRange(port, page + block, block);
        expect(started).toContain(3 * page);
        await requestRange(port, 3 * block, block);
        await requestRange(port, 2 * page + block, block);
        expect(started).toContain(4 * page);
        expect(started).toHaveLength(6);
    } finally {
        first.resolve();
        dispose();
    }
});

it('ignores resize and abort noise and keeps the frame alive after an uncaught exception', async () => {
    const fail = vi.fn();
    const onProfile = vi.fn();
    const onDiagnostic = vi.fn();
    const dispose = mountVideoPlayer(document.createElement('div'), 42, vi.fn(), fail, { onDiagnostic, onProfile });
    try {
        await frame.mountPlayer.mock.results[0].value;
        const port = frame.mountPlayer.mock.calls[0][0];
        port.postMessage({ event: 'seeking' });
        port.postMessage({ event: 'restart' });
        port.postMessage({ profile: { video: 'avc', audio: 'aac', converted: false } });
        window.dispatchEvent(
            new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' })
        );
        window.dispatchEvent(
            Object.assign(new Event('unhandledrejection'), { reason: new DOMException('cancelled', 'AbortError') })
        );
        port.postMessage({ event: 'restart_ready' });
        window.dispatchEvent(new ErrorEvent('error', { message: 'private.mov' }));
        port.postMessage({ event: 'playing' });
        await vi.waitFor(() => expect(onDiagnostic).toHaveBeenCalledWith('playing'));
        expect(fail).not.toHaveBeenCalled();
        expect(frame.destroy).not.toHaveBeenCalled();
        expect(onProfile).toHaveBeenCalledExactlyOnceWith({ video: 'avc', audio: 'aac', converted: false });
        expect(onDiagnostic.mock.calls).toEqual([
            ['seeking'],
            ['restart'],
            ['restart_ready'],
            ['sandbox_uncaught'],
            ['playing'],
        ]);
    } finally {
        dispose();
    }
});
