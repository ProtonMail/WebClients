import { createAudioTranscoder } from './dolbyAudio';
import type { MediaProfile } from './mediaProfile';
import { createMediabunnyDriver } from './mediabunnyDriver';
import { mountPlayback, type VideoPlaybackDriver } from './mountPlayback';
import { openEmbeddedSubtitles } from './openSubtitles';
import type { PlaybackEvent, PlaybackSample } from './ranges';
import type { SubtitleFailureCode } from './subtitleSource';
import { getVideoLabels } from './videoLabels';

export async function loadTestFfmpeg() {
    const response = await fetch(new URL('./ffmpeg/proton-stream-ffmpeg.wasm', import.meta.url));
    if (!response.ok) {
        throw new Error('Missing FFmpeg test binary');
    }
    return response.arrayBuffer();
}

const addConvertedAudio = createAudioTranscoder(loadTestFfmpeg);

export async function mountTestVideo({
    subtitles = false,
    dolby = true,
    fixture = 'two-tracks.mkv',
}: { subtitles?: boolean | 'malformed'; fixture?: string; dolby?: boolean } = {}) {
    const file = await (await fetch(new URL(`./fixtures/${fixture}`, import.meta.url))).blob();
    const container = document.body.appendChild(document.createElement('div'));
    Object.assign(container.style, { width: '100%', height: '80vh' });
    const gate = Promise.withResolvers<void>();
    let delayed = false;
    const driver = createMediabunnyDriver(
        async (offset, length, signal) => {
            if (delayed) {
                await gate.promise;
            }
            signal.throwIfAborted();
            return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
        },
        file.size,
        undefined,
        dolby ? addConvertedAudio : undefined
    );
    let latest: Parameters<VideoPlaybackDriver['play']>[0];
    const failures: string[] = [];
    const events: PlaybackEvent[] = [];
    let profile: MediaProfile | undefined;
    let sample: PlaybackSample | undefined;
    const subtitleFailures: SubtitleFailureCode[] = [];
    // Observe the requests reaching the real driver, including the selected track after a seek.
    const monitor = new MessageChannel();
    const dispose = mountPlayback(
        container,
        {
            ...driver,
            play(request) {
                latest = request;
                return driver.play(request);
            },
        },
        false,
        true,
        (code) => failures.push(code),
        getVideoLabels(),
        subtitles
            ? (signal) =>
                  openEmbeddedSubtitles(async (offset, length, scanSignal = signal) => {
                      scanSignal?.throwIfAborted();
                      if (subtitles === 'malformed') {
                          return Uint8Array.of(0);
                      }
                      return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
                  }, file.size)
            : undefined,
        (code) => subtitleFailures.push(code),
        (event) => events.push(event),
        (value) => {
            profile = value;
        },
        (value) => {
            sample = value;
        },
        monitor.port2
    );
    return {
        events,
        get profile() {
            return profile;
        },
        async monitorPerformance(enabled: boolean) {
            const received = Promise.withResolvers<void>();
            monitor.port2.addEventListener('message', () => received.resolve(), { once: true });
            monitor.port1.postMessage(enabled);
            await received.promise;
        },
        get sample() {
            return sample;
        },
        get video() {
            return latest.video;
        },
        get audioId() {
            return latest.audioId;
        },
        delayReads() {
            delayed = true;
        },
        releaseReads() {
            gate.resolve();
        },
        failures,
        subtitleFailures,
        resize(width: number) {
            container.style.width = width + 'px';
        },
        close() {
            gate.resolve();
            monitor.port1.close();
            dispose();
            container.remove();
        },
    };
}
