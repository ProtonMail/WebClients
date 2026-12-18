import { createMediabunnyDriver } from './mediabunnyDriver';
import { mountPlayback, type VideoPlaybackDriver } from './mountPlayback';
import { openEmbeddedSubtitles } from './openSubtitles';
import type { SubtitleFailureCode } from './subtitleSource';
import { getVideoLabels } from './videoLabels';

export async function mountTestVideo({
    subtitles = false,
    fixture = 'two-tracks.mkv',
}: { subtitles?: boolean | 'malformed'; fixture?: string } = {}) {
    const file = await (await fetch(new URL(`./fixtures/${fixture}`, import.meta.url))).blob();
    const container = document.body.appendChild(document.createElement('div'));
    Object.assign(container.style, { width: '100%', height: '80vh' });
    const gate = Promise.withResolvers<void>();
    let delayed = false;
    const driver = createMediabunnyDriver(async (offset, length, signal) => {
        if (delayed) {
            await gate.promise;
        }
        signal.throwIfAborted();
        return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
    }, file.size);
    let latest: Parameters<VideoPlaybackDriver['play']>[0];
    const failures: string[] = [];
    const subtitleFailures: SubtitleFailureCode[] = [];
    // Observe the requests reaching the real driver, including the selected track after a seek.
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
        (code) => subtitleFailures.push(code)
    );
    return {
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
            dispose();
            container.remove();
        },
    };
}
