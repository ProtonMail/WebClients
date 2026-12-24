import {
    createVideoControls,
    type AudioChoice,
    type VideoControlLabels,
} from '@proton/file-preview/createVideoControls';

import type { Result } from '../../sdk';
import type { PlaybackErrorCode } from './playbackError';
import { setupSubtitles } from './setupSubtitles';
import type { SubtitleFailureCode, SubtitleSource } from './subtitleSource';

export interface VideoPlaybackDriver {
    play(request: {
        video: HTMLVideoElement;
        time: number;
        audioId?: number;
        onUnsupportedDts: () => void;
        retryAudio: () => void;
        onAudioTracks: (choices: AudioChoice[], selected: number) => void;
        signal: AbortSignal;
    }): Promise<Result<void, PlaybackErrorCode>>;
    dispose(): void;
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
    onPlaybackEvent?: (event: string) => void
) {
    const video = document.createElement('video');
    video.dataset.testid = 'video-player:video';
    const subtitleLifetime = new AbortController();
    if (onPlaybackEvent) {
        for (const event of ['playing', 'pause', 'seeking', 'ended']) {
            video.addEventListener(event, () => onPlaybackEvent(event), { signal: subtitleLifetime.signal });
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
            // A superseding seek can restart the driver without a native seeking event.
            clearCaptions?.();
            if (pendingSeek) {
                restart(time, pendingSeek.resume);
            } else {
                video.currentTime = time;
            }
        },
        selectAudio(id) {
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
                signal: controller.signal,
                retryAudio() {
                    audioId = undefined;
                    restart(pendingSeek?.time ?? video.currentTime, playing());
                },
                onUnsupportedDts() {
                    controls.setAudioTracks([], 0);
                    controls.showAudioUnavailable(labels.dtsUnavailable);
                },
                onAudioTracks(choices, selected) {
                    audioId = selected;
                    controls.setAudioTracks(choices, selected);
                },
            })
            .then((result) => {
                if (!controller.signal.aborted && !result.ok) {
                    onFailure(result.error, phase);
                }
            });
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
        for (let i = 0; i < video.buffered.length; i++) {
            if (time >= video.buffered.start(i) && time < video.buffered.end(i)) {
                return;
            }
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
