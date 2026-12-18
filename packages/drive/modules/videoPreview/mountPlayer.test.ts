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
    const dispose = mountVideoPlayer(
        document.createElement('div'),
        6,
        createStream,
        fail,
        undefined,
        Uint8Array.of(1, 2, 3, 4)
    );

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
    const dispose = mountVideoPlayer(document.createElement('div'), 12 * pageSize + 2, createStream, fail);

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
