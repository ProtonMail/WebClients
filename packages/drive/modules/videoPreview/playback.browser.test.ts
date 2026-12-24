import { InputAudioTrack } from 'mediabunny';
import { expect, it, vi } from 'vitest';

import { VideoPlayer } from '../testing/pageObjects';
import { createVitestBrowserPageDriver, saveScreenshot } from '../testing/vitestBrowserPageDriver';
import { mountTestVideo } from './VideoPlayer.setup';
import { createMediabunnyDriver } from './mediabunnyDriver';
import { mountPlayback } from './mountPlayback';
import { serveFileRanges } from './ranges';
import { createFileReader } from './readFile';
import { getVideoLabels } from './videoLabels';

it.each(['two-tracks.mkv', 'two-tracks.mp4', 'two-tracks-fragmented.mp4', 'two-tracks.mov', 'two-tracks.webm'])(
    'plays %s through the file port and replaces a pending seek even when returning to the old buffer',
    checkPlayback
);

async function checkPlayback(name: string) {
    const file = await (await fetch(new URL(`./fixtures/${name}`, import.meta.url))).blob();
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
    const dispose = mountPlayback(container, driver, false, true, fail, getVideoLabels());
    try {
        const video = container.querySelector('video');
        if (!video) {
            throw new Error('Player did not mount a video');
        }
        expect(video.controls).toBe(false);
        // Opening settings before the source attaches can race WebKit's initial layout.
        await expect.poll(() => video.readyState).toBeGreaterThanOrEqual(video.HAVE_FUTURE_DATA);
        await new VideoPlayer(createVitestBrowserPageDriver()).verifyAudioTrackCount(2);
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
}

async function fixtureDriver(name: string) {
    const file = await (await fetch(new URL(`./fixtures/${name}`, import.meta.url))).blob();
    return createMediabunnyDriver(async (offset, length) => {
        return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
    }, file.size);
}

it('can jump outside the buffer as soon as playback starts', async () => {
    const driver = await fixtureDriver('two-tracks-fragmented.mp4');
    const container = document.body.appendChild(document.createElement('div'));
    const fail = vi.fn();
    const dispose = mountPlayback(container, driver, false, true, fail, getVideoLabels());
    try {
        const video = container.querySelector('video');
        if (!video) {
            throw new Error('Player did not mount a video');
        }
        await expect.poll(() => video.readyState).toBeGreaterThanOrEqual(2);
        await video.play();
        video.pause();
        video.currentTime = 65;
        await expect
            .poll(() => !video.seeking && video.readyState >= 2 && Math.abs(video.currentTime - 65) < 0.1)
            .toBe(true);
        expect(fail).not.toHaveBeenCalled();
    } finally {
        dispose();
        container.remove();
    }
});

it('falls back before attaching a fragmented MP4 whose first picture starts a second late', async () => {
    const driver = await fixtureDriver('delayed-video.mp4');
    const container = document.body.appendChild(document.createElement('div'));
    const fail = vi.fn();
    const dispose = mountPlayback(container, driver, false, true, fail, getVideoLabels());
    try {
        await expect.poll(() => fail.mock.calls.length).toBe(1);
        expect(fail).toHaveBeenCalledWith('delayed_start', 'playback');
        expect(container.querySelector('video')?.readyState).toBe(0);
    } finally {
        dispose();
        container.remove();
    }
});

it('uses the native preview for MP4 with an explicit AAC program configuration', async () => {
    const driver = await fixtureDriver('aac-program-config.mp4');
    const container = document.body.appendChild(document.createElement('div'));
    const fail = vi.fn();
    const dispose = mountPlayback(container, driver, false, true, fail, getVideoLabels());
    try {
        await expect.poll(() => fail.mock.calls[0]).toEqual(['unsupported_aac_layout', 'playback']);
        expect(container.querySelector('video')?.readyState).toBe(0);
    } finally {
        dispose();
        container.remove();
    }
});

it('labels a failed seek and ignores the superseded playback result', async () => {
    const pending = Promise.withResolvers<{ ok: false; error: 'driver' }>();
    const container = document.body.appendChild(document.createElement('div'));
    const fail = vi.fn();
    const dispose = mountPlayback(
        container,
        {
            play: async ({ time }) => (time ? { ok: false, error: 'read_limit' } : pending.promise),
            dispose: vi.fn(),
        },
        false,
        true,
        fail,
        getVideoLabels()
    );
    try {
        const video = container.querySelector('video');
        if (!video) {
            throw new Error('Player did not mount a video');
        }
        video.currentTime = 65;
        video.dispatchEvent(new Event('seeking'));
        pending.resolve({ ok: false, error: 'driver' });
        await expect.poll(() => fail.mock.calls.length).toBe(1);
        expect(fail).toHaveBeenCalledWith('read_limit', 'seek');
    } finally {
        dispose();
        container.remove();
    }
});

it('skips autoplay when the tab becomes hidden while loading', async () => {
    const driver = await fixtureDriver('two-tracks.mkv');
    const container = document.body.appendChild(document.createElement('div'));
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play');
    const dispose = mountPlayback(container, driver, true, true, vi.fn(), getVideoLabels());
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

function disableNativeDts() {
    const source = window.MediaSource ?? window.ManagedMediaSource;
    if (!source) {
        throw new Error('The test requires MediaSource');
    }
    const supports = source.isTypeSupported.bind(source);
    return vi.spyOn(source, 'isTypeSupported').mockImplementation((mime) => !mime.includes('dts') && supports(mime));
}

it('keeps a playable audio track when another MKV track uses unsupported DTS', async () => {
    const native = disableNativeDts();
    const codec = vi.spyOn(InputAudioTrack.prototype, 'getCodec').mockResolvedValueOnce('dts');
    const config = vi.spyOn(InputAudioTrack.prototype, 'getDecoderConfig').mockResolvedValueOnce({
        codec: 'dtse',
        numberOfChannels: 6,
        sampleRate: 48000,
    });
    const media = await mountTestVideo();
    try {
        await new VideoPlayer(createVitestBrowserPageDriver()).waitForPaused();
        const driver = createVitestBrowserPageDriver();
        const player = new VideoPlayer(driver);
        await player.button('Playback settings').click();
        await driver.expect.visible(player.speed);
        await driver.expect.hidden(player.audio);
        expect(media.video.parentElement?.textContent).not.toContain(getVideoLabels().dtsUnavailable);
        expect(media.video.parentElement?.querySelector('input[aria-label="Volume"]')).not.toBeNull();
        expect(media.failures).toEqual([]);
    } finally {
        media.close();
        config.mockRestore();
        codec.mockRestore();
        native.mockRestore();
    }
});

it.each(['dtse', 'dtsc'])('keeps video and subtitles for unsupported or corrupt %s tracks', async (variant) => {
    // The fixture contains AAC packets. Tagging them as Core also exercises a real decoder failure.
    const native = disableNativeDts();
    const codec = vi.spyOn(InputAudioTrack.prototype, 'getCodec').mockResolvedValue('dts');
    const config = vi.spyOn(InputAudioTrack.prototype, 'getDecoderConfig').mockResolvedValue({
        codec: variant,
        numberOfChannels: 6,
        sampleRate: 48000,
    });
    const player = new VideoPlayer(createVitestBrowserPageDriver());
    const media = await mountTestVideo({ subtitles: true });
    try {
        await player.waitForPaused();
        const surface = media.video.parentElement;
        expect(media.video.controls).toBe(false);
        expect(surface?.textContent).toContain(getVideoLabels().dtsUnavailable);
        expect(surface?.querySelector('input[aria-label="Volume"]')).toBeNull();
        await saveScreenshot('proton-stream-dts-video');
        await player.showSubtitleTrack('0');
        await player.seekTo(66);
        await expect.poll(() => media.video.textTracks[0].activeCues?.length).toBe(1);
        await player.resume.click();
        await player.waitForPlaying();
        await expect.poll(() => media.video.currentTime).toBeGreaterThan(66);
        expect(surface?.textContent?.split(getVideoLabels().dtsUnavailable)).toHaveLength(2);
        expect(media.failures).toEqual([]);
    } finally {
        media.close();
        config.mockRestore();
        codec.mockRestore();
        native.mockRestore();
    }
});
