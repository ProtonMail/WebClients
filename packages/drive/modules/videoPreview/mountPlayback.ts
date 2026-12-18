import type { Result } from '../../sdk';
import type { PlaybackErrorCode } from './playbackError';

export interface VideoPlaybackDriver {
    play(request: {
        video: HTMLVideoElement;
        time: number;
        resume: boolean;
        signal: AbortSignal;
    }): Promise<Result<void, PlaybackErrorCode>>;
    dispose(): void;
}

export function mountPlayback(
    container: HTMLElement,
    driver: VideoPlaybackDriver,
    autoplay: boolean,
    muted: boolean,
    onFailure: (error: PlaybackErrorCode, phase: 'playback' | 'seek') => void
) {
    const video = document.createElement('video');
    // TODO: Mount shared controls here when drivers expose track choices.
    video.controls = true;
    video.playsInline = true;
    video.disableRemotePlayback = true;
    video.muted = muted;
    Object.assign(video.style, { width: '100%', height: '100%' });
    container.replaceChildren(video);
    let current: AbortController | undefined;
    let phase: 'playback' | 'seek' = 'playback';
    let pendingSeek:
        | { time: number; previousSrc: string; previousSrcObject: HTMLVideoElement['srcObject'] }
        | undefined;
    const restart = (time: number, resume: boolean) => {
        if (current) {
            phase = 'seek';
            current.abort();
        }
        const controller = new AbortController();
        current = controller;
        pendingSeek = { time, previousSrc: video.currentSrc, previousSrcObject: video.srcObject };
        // TODO(telemetry): Track initial playback, completed seeks and superseded requests separately.
        void driver.play({ video, time, resume, signal: controller.signal }).then((result) => {
            if (!controller.signal.aborted && !result.ok) {
                onFailure(result.error, phase);
            }
        });
    };
    video.oncanplay = () => {
        // The old source can still emit canplay while the replacement is probing metadata.
        if (
            pendingSeek &&
            video.readyState >= video.HAVE_FUTURE_DATA &&
            (video.currentSrc !== pendingSeek.previousSrc || video.srcObject !== pendingSeek.previousSrcObject)
        ) {
            pendingSeek = undefined;
            phase = 'playback';
        }
    };
    video.onseeking = () => {
        const time = video.currentTime;
        if (pendingSeek) {
            // A seek into the old buffer still supersedes the pending replacement.
            if (Math.abs(time - pendingSeek.time) >= 0.05) {
                restart(time, !video.paused);
            }
            return;
        }
        for (let i = 0; i < video.buffered.length; i++) {
            if (time >= video.buffered.start(i) && time < video.buffered.end(i)) {
                return;
            }
        }
        restart(time, !video.paused);
    };
    video.onerror = () => {
        if (video.error) {
            onFailure(video.error.code === MediaError.MEDIA_ERR_DECODE ? 'media_decode' : 'media_output', phase);
        }
    };
    restart(0, autoplay && !document.hidden);
    return () => {
        current?.abort();
        driver.dispose();
        if (video.srcObject) {
            video.srcObject = null;
        }
        video.remove();
    };
}
