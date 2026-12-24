import type { VideoControlLabels } from '@proton/file-preview/createVideoControls';

import type { Result } from '../../sdk';
import { preparePreviewRoot } from '../sandbox/sandboxed';
import { type VideoPlaybackDriver, mountPlayback } from './mountPlayback';
import { classifyPlaybackError, type PlaybackErrorCode } from './playbackError';
import { createFileReader } from './readFile';
import type { MediaRangeReader, SubtitleSource } from './subtitleSource';

export function createPlayerApi(
    createDriver: (read: MediaRangeReader, size: number, duration?: number) => VideoPlaybackDriver,
    openSubtitles?: (read: MediaRangeReader, size: number) => Promise<SubtitleSource | undefined>
) {
    // Each iframe serves one file. Play, pause and seek all reuse the mounted player.
    let started = false;
    async function mountPlayer(
        port: MessagePort,
        size: number,
        duration: number | undefined,
        autoplay: boolean,
        muted: boolean,
        labels: VideoControlLabels,
        monitor?: MessagePort
    ): Promise<Result<true, PlaybackErrorCode>> {
        if (started) {
            monitor?.close();
            port.close();
            return { ok: false, error: 'duplicate_mount' };
        }
        started = true;
        try {
            const read = createFileReader(port, size);
            const driver = createDriver(read, size, duration);
            const dispose = mountPlayback(
                preparePreviewRoot(),
                driver,
                autoplay,
                muted,
                (error, phase) => port.postMessage({ error, phase }),
                labels,
                openSubtitles &&
                    (async (signal, video) => {
                        // Queue fairly once video can keep playing. Strict priority during
                        // prefetch would let playback evict subtitle blocks before the scan.
                        const videoNeedsData = () => video.readyState < video.HAVE_FUTURE_DATA;
                        const subtitleRead = (offset: number, length: number, scanSignal = signal) =>
                            read.subtitles(offset, length, scanSignal, videoNeedsData);
                        return openSubtitles(subtitleRead, size);
                    }),
                (subtitleFailure) => port.postMessage({ subtitleFailure }),
                (event) => port.postMessage({ event }),
                (profile) => port.postMessage({ profile }),
                (sample) => port.postMessage({ sample }),
                monitor
            );
            // Window errors do not establish that playback failed. Only the driver can signal
            // a fatal playback error. Never send exception details across the frame boundary.
            const report = (event: ErrorEvent | PromiseRejectionEvent) => {
                if (event.type === 'error' && 'message' in event && event.message.startsWith('ResizeObserver loop')) {
                    return;
                }
                const error: unknown = 'reason' in event ? event.reason : event.error;
                if ((error instanceof DOMException || error instanceof Error) && error.name === 'AbortError') {
                    return;
                }
                port.postMessage({ event: 'sandbox_uncaught' });
            };
            window.addEventListener('error', report);
            window.addEventListener('unhandledrejection', report);
            window.addEventListener(
                'pagehide',
                () => {
                    window.removeEventListener('error', report);
                    window.removeEventListener('unhandledrejection', report);
                    dispose();
                    port.close();
                },
                { once: true }
            );
            return { ok: true, value: true };
        } catch (error) {
            monitor?.close();
            port.close();
            return { ok: false, error: classifyPlaybackError(error, 'startup') };
        }
    }
    return { mountPlayer };
}
