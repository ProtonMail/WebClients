import type { VideoControlLabels } from '@proton/file-preview/createVideoControls';

import type { Result } from '../../sdk';
import { preparePreviewRoot } from '../sandbox/sandboxed';
import { createMediabunnyDriver } from './mediabunnyDriver';
import { mountPlayback } from './mountPlayback';
import { classifyPlaybackError, type PlaybackErrorCode } from './playbackError';
import { createFileReader } from './readFile';
import { openMkvSubtitles } from './subtitles';

export function createPlayerApi() {
    // Each iframe serves one file. Play, pause and seek all reuse the mounted player.
    let started = false;
    async function mountPlayer(
        port: MessagePort,
        size: number,
        duration: number | undefined,
        autoplay: boolean,
        muted: boolean,
        labels: VideoControlLabels
    ): Promise<Result<true, PlaybackErrorCode>> {
        if (started) {
            port.close();
            return { ok: false, error: 'duplicate_mount' };
        }
        started = true;
        try {
            const read = createFileReader(port, size);
            const driver = createMediabunnyDriver(read, size, duration);
            const dispose = mountPlayback(
                preparePreviewRoot(),
                driver,
                autoplay,
                muted,
                (error, phase) => port.postMessage({ error, phase }),
                labels,
                async (signal, video) => {
                    // Queue fairly once video can keep playing. Strict priority during
                    // prefetch would let playback evict subtitle blocks before the scan.
                    const videoNeedsData = () => video.readyState < video.HAVE_FUTURE_DATA;
                    const subtitleRead = (offset: number, length: number, scanSignal = signal) =>
                        read.subtitles(offset, length, scanSignal, videoNeedsData);
                    const prefix = await subtitleRead(0, 4);
                    if (
                        prefix.length !== 4 ||
                        new DataView(prefix.buffer, prefix.byteOffset, 4).getUint32(0) !== 0x1a45dfa3
                    ) {
                        return;
                    }
                    return openMkvSubtitles(subtitleRead, size);
                },
                (subtitleFailure) => port.postMessage({ subtitleFailure })
            );
            window.addEventListener(
                'pagehide',
                () => {
                    dispose();
                    port.close();
                },
                { once: true }
            );
            return { ok: true, value: true };
        } catch (error) {
            port.close();
            return { ok: false, error: classifyPlaybackError(error, 'startup') };
        }
    }
    return { mountPlayer };
}
