import { expect, it, vi } from 'vitest';

import { createMediabunnyDriver } from './mediabunnyDriver';
import { mountPlayback } from './mountPlayback';
import { serveFileRanges } from './ranges';
import { createFileReader } from './readFile';

it('plays an MKV through the file port and replaces a pending seek even when returning to the old buffer', async () => {
    const file = await (await fetch(new URL('./fixtures/two-tracks.mkv', import.meta.url))).blob();
    const { port1, port2 } = new MessageChannel();
    const fail = vi.fn();
    const close = serveFileRanges(
        port1,
        file.size,
        async (offset, length) => file.slice(offset, offset + length),
        fail
    );
    const container = document.body.appendChild(document.createElement('div'));
    const readFile = createFileReader(port2, file.size);
    const probe = Promise.withResolvers<void>();
    let blockedSignal: AbortSignal | undefined;
    const read = vi.fn(async (offset: number, length: number, signal: AbortSignal) => {
        if (signal === blockedSignal) {
            await probe.promise;
        }
        signal.throwIfAborted();
        return readFile(offset, length, signal);
    });
    const driver = createMediabunnyDriver(read, file.size);
    const playFrom = driver.play;
    const play = vi.spyOn(driver, 'play');
    const dispose = mountPlayback(container, driver, false, true, fail);
    try {
        const video = container.querySelector('video');
        if (!video) {
            throw new Error('Player did not mount a video');
        }
        expect(video.controls).toBe(true);
        await expect.poll(() => video.readyState).toBeGreaterThanOrEqual(2);
        await video.play();
        await expect.poll(() => video.currentTime).toBeGreaterThan(0);
        video.pause();
        const seek = async (time: number, calls: number) => {
            video.currentTime = time;
            await expect
                .poll(
                    () =>
                        !video.seeking &&
                        video.readyState >= 2 &&
                        Math.abs(video.currentTime - time) < 0.1 &&
                        play.mock.calls.length === calls
                )
                .toBe(true);
            expect(video.paused).toBe(true);
        };
        await seek(1, 1);
        play.mockImplementationOnce((request) => {
            blockedSignal = request.signal;
            return playFrom(request);
        });
        video.currentTime = 65;
        await expect.poll(() => play.mock.calls.length).toBe(2);
        const superseded = play.mock.calls[1][0].signal;
        await expect.poll(() => read.mock.calls.some(([, , signal]) => signal === superseded)).toBe(true);
        expect(video.buffered.start(0)).toBeLessThanOrEqual(1);
        expect(video.buffered.end(0)).toBeGreaterThan(1);
        video.addEventListener('seeking', () => video.dispatchEvent(new Event('canplay')), {
            capture: true,
            once: true,
        });
        await seek(1, 3);
        expect(superseded.aborted).toBe(true);
        probe.resolve();
        await seek(65, 4);
        await seek(0, 5);
        expect(fail).not.toHaveBeenCalled();
    } finally {
        probe.resolve();
        dispose();
        close();
        port2.close();
        container.remove();
    }
    for (const [request] of play.mock.calls) {
        expect(read.mock.calls.some(([, , signal]) => signal === request.signal)).toBe(true);
        expect(request.signal.aborted).toBe(true);
    }
});

it('skips autoplay when the tab becomes hidden while loading', async () => {
    const file = await (await fetch(new URL('./fixtures/two-tracks.mkv', import.meta.url))).blob();
    const driver = createMediabunnyDriver(async (offset, length) => {
        return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
    }, file.size);
    const container = document.body.appendChild(document.createElement('div'));
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play');
    const dispose = mountPlayback(container, driver, true, true, vi.fn());
    try {
        hidden.mockReturnValue(true);
        await expect.poll(() => container.querySelector('video')?.readyState).toBeGreaterThanOrEqual(3);
        expect(play).not.toHaveBeenCalled();
    } finally {
        dispose();
        hidden.mockRestore();
        play.mockRestore();
        container.remove();
    }
});
