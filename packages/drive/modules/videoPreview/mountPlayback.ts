import {
    createVideoControls,
    type AudioChoice,
    type VideoControlLabels,
} from '@proton/file-preview/createVideoControls';

import type { Result } from '../../sdk';
import type { MediaProfile } from './mediaProfile';
import type { PlaybackErrorCode } from './playbackError';
import type { PlaybackEvent, PlaybackSample } from './ranges';
import { setupSubtitles } from './setupSubtitles';
import type { SubtitleFailureCode, SubtitleSource } from './subtitleSource';

export interface VideoPlaybackDriver {
    play(request: {
        video: HTMLVideoElement;
        time: number;
        audioId?: number;
        onProfile?: (profile: MediaProfile) => void;
        onUnsupportedDts: () => void;
        retryAudio: () => void;
        onAudioTracks: (choices: AudioChoice[], selected: number) => void;
        signal: AbortSignal;
    }): Promise<Result<void, PlaybackErrorCode>>;
    dispose(): void;
}

function bufferedEndAt(video: HTMLVideoElement, time: number) {
    const ranges = video.buffered;
    for (let i = 0; i < ranges.length; i++) {
        if (ranges.start(i) <= time && time < ranges.end(i)) {
            return ranges.end(i);
        }
    }
}

export function mountPlayback(
    container: HTMLElement,
    driver: VideoPlaybackDriver,
    autoplay: boolean,
    muted: boolean,
    onFailure: (error: PlaybackErrorCode, phase: 'playback' | 'seek') => void,
    labels: VideoControlLabels,
    openSubtitles?: (signal: AbortSignal, video: HTMLVideoElement) => Promise<SubtitleSource | undefined>,
    onSubtitleFailure?: (code: SubtitleFailureCode) => void,
    onPlaybackEvent?: (event: PlaybackEvent) => void,
    onProfile?: (profile: MediaProfile) => void,
    onSample?: (sample: PlaybackSample) => void,
    monitor?: MessagePort
) {
    const video = document.createElement('video');
    video.dataset.testid = 'video-player:video';
    const subtitleLifetime = new AbortController();
    if (onPlaybackEvent) {
        for (const event of ['playing', 'pause', 'seeking', 'ended', 'waiting', 'seeked'] as const) {
            video.addEventListener(event, () => onPlaybackEvent(event), { signal: subtitleLifetime.signal });
        }
    }
    if (onSample) {
        let monitoring = false;
        let decodeMs: number | undefined;
        let frame: number | undefined;
        let lastSample = -Infinity;
        const capture = () => {
            lastSample = performance.now();
            try {
                const time = video.currentTime;
                const end = bufferedEndAt(video, time);
                const bufferMs = end === undefined ? 0 : Math.round(1000 * (end - time));
                const quality = monitoring ? video.getVideoPlaybackQuality?.() : undefined;
                onSample({
                    bufferMs,
                    width: video.videoWidth,
                    height: video.videoHeight,
                    totalFrames: quality?.totalVideoFrames,
                    droppedFrames: quality?.droppedVideoFrames,
                    decodeMs,
                    readyState: video.readyState,
                    networkState: video.networkState,
                });
                // Sample one frame between reports without a continuous per-frame loop.
                if (monitoring && frame === undefined && !video.paused && !video.seeking) {
                    frame = video.requestVideoFrameCallback?.((_, { processingDuration }) => {
                        frame = undefined;
                        decodeMs =
                            processingDuration !== undefined &&
                            Number.isFinite(processingDuration) &&
                            processingDuration > 0
                                ? Math.round(processingDuration * 10000) / 10
                                : undefined;
                    });
                }
            } catch {
                // A source can disappear while the browser reads its buffered ranges.
            }
        };
        const sampleProgress = () => {
            if (performance.now() - lastSample >= 1000) {
                capture();
            }
        };
        const stop = () => {
            monitoring = false;
            video.removeEventListener('timeupdate', sampleProgress);
            if (frame !== undefined) {
                video.cancelVideoFrameCallback?.(frame);
                frame = undefined;
            }
            decodeMs = undefined;
        };
        if (monitor) {
            monitor.onmessage = ({ data }: MessageEvent<unknown>) => {
                stop();
                if (data === true) {
                    monitoring = true;
                    video.addEventListener('timeupdate', sampleProgress);
                    capture();
                }
            };
            subtitleLifetime.signal.addEventListener('abort', () => {
                stop();
                monitor.close();
            });
        }
        // Keep only event-based crash context when the performance panel is closed.
        for (const event of ['canplay', 'waiting', 'error']) {
            video.addEventListener(event, capture, { signal: subtitleLifetime.signal });
        }
    }
    let discoveredSubtitles = false;
    let clearCaptions: (() => void) | undefined;
    let audioId: number | undefined;
    video.playsInline = true;
    video.disableRemotePlayback = true;
    video.muted = muted;

    let current: AbortController | undefined;
    let phase: 'playback' | 'seek' = 'playback';
    let pendingSeek:
        | { time: number; resume: boolean; previousSrc: string; previousSrcObject: HTMLVideoElement['srcObject'] }
        | undefined;
    const playing = () => pendingSeek?.resume ?? !video.paused;
    const controls = createVideoControls(video, labels, {
        toggle() {
            if (pendingSeek) {
                pendingSeek.resume = !pendingSeek.resume;
                if (!pendingSeek.resume) {
                    video.pause();
                }
                update();
            } else if (video.paused) {
                void video.play().catch(update);
            } else {
                video.pause();
            }
        },
        seek(time) {
            onPlaybackEvent?.('seek_request');
            // A superseding seek can restart the driver without a native seeking event.
            clearCaptions?.();
            if (pendingSeek) {
                restart(time, pendingSeek.resume);
            } else {
                video.currentTime = time;
            }
        },
        selectAudio(id) {
            onPlaybackEvent?.('audio_change');
            audioId = id;
            restart(pendingSeek?.time ?? video.currentTime, playing());
        },
    });
    container.replaceChildren(controls.player);
    function update() {
        controls.update(playing(), pendingSeek?.time);
    }
    for (const event of [
        'timeupdate',
        'durationchange',
        'play',
        'pause',
        'waiting',
        'seeking',
        'seeked',
        'playing',
        'ended',
    ]) {
        video.addEventListener(event, update);
    }
    function restart(time: number, resume: boolean) {
        if (current) {
            phase = 'seek';
            if (pendingSeek) {
                onPlaybackEvent?.('superseded');
            }
            onPlaybackEvent?.('restart');
            current.abort();
            video.pause();
        }
        const controller = new AbortController();
        current = controller;
        pendingSeek = { time, resume, previousSrc: video.currentSrc, previousSrcObject: video.srcObject };
        update();
        // TODO(telemetry): Track initial playback, completed seeks and superseded requests separately.
        void driver
            .play({
                video,
                time,
                audioId,
                onProfile,
                signal: controller.signal,
                retryAudio() {
                    onPlaybackEvent?.('audio_retry');
                    audioId = undefined;
                    restart(pendingSeek?.time ?? video.currentTime, playing());
                },
                onUnsupportedDts() {
                    onPlaybackEvent?.('audio_unavailable');
                    controls.setAudioTracks([], 0);
                    controls.showAudioUnavailable(labels.dtsUnavailable);
                },
                onAudioTracks(choices, selected) {
                    audioId = selected;
                    controls.setAudioTracks(choices, selected);
                },
            })
            .then(
                (result) => {
                    if (!controller.signal.aborted && !result.ok) {
                        onFailure(result.error, phase);
                    }
                },
                () => {
                    if (!controller.signal.aborted) {
                        onFailure('driver', phase);
                    }
                }
            );
    }
    let ready = false;
    video.oncanplay = () => {
        // The old source can still emit canplay while the replacement is probing metadata.
        if (
            pendingSeek &&
            video.readyState >= video.HAVE_FUTURE_DATA &&
            (video.currentSrc !== pendingSeek.previousSrc || video.srcObject !== pendingSeek.previousSrcObject)
        ) {
            if (!ready) {
                ready = true;
                onPlaybackEvent?.('canplay');
            } else {
                // A paused seek can finish without a playing event.
                onPlaybackEvent?.('restart_ready');
            }
            const { resume } = pendingSeek;
            pendingSeek = undefined;
            if (resume && !document.hidden) {
                void video.play().catch(update);
            }
            phase = 'playback';
            if (openSubtitles && !discoveredSubtitles && typeof VTTCue === 'function') {
                discoveredSubtitles = true;
                const { signal } = subtitleLifetime;
                // Captions are optional. Discover them only after the first picture is ready.
                void openSubtitles(signal, video)
                    .then((source) => {
                        if (source && !signal.aborted) {
                            clearCaptions = setupSubtitles(video, source, labels.subtitles, signal, () =>
                                onSubtitleFailure?.('subtitle_scan')
                            );
                        }
                    })
                    .catch(() => {
                        if (!signal.aborted) {
                            onSubtitleFailure?.('subtitle_discovery');
                        }
                    });
            }
        }
        update();
    };
    video.onseeking = () => {
        const time = video.currentTime;
        if (pendingSeek) {
            // A seek into the old buffer still supersedes the pending replacement.
            if (Math.abs(time - pendingSeek.time) >= 0.05) {
                restart(time, playing());
            }
            return;
        }
        if (bufferedEndAt(video, time) !== undefined) {
            onPlaybackEvent?.('buffered_seek');
            return;
        }
        restart(time, playing());
    };
    video.onerror = () => {
        if (video.error) {
            onFailure(video.error.code === MediaError.MEDIA_ERR_DECODE ? 'media_decode' : 'media_output', phase);
        }
    };
    restart(0, autoplay && !document.hidden);
    return () => {
        subtitleLifetime.abort();
        current?.abort();
        driver.dispose();
        if (video.srcObject) {
            video.srcObject = null;
        }
        controls.dispose();
    };
}
