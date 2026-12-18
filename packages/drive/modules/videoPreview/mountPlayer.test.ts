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
    frame.mountPlayer.mockImplementation(createPlayerApi(createDriver).mountPlayer);
});

afterEach(() => {
    window.dispatchEvent(new Event('pagehide'));
    vi.unstubAllGlobals();
});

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
