export interface VideoPlaybackDriver {
    play(request: { video: HTMLVideoElement; time: number; resume: boolean; signal: AbortSignal }): Promise<void>;
    dispose(): void;
}

export function mountPlayback(
    container: HTMLElement,
    driver: VideoPlaybackDriver,
    autoplay: boolean,
    muted: boolean,
    onFailure: () => void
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
    let pendingSeek:
        | { time: number; previousSrc: string; previousSrcObject: HTMLVideoElement['srcObject'] }
        | undefined;
    const restart = (time: number, resume: boolean) => {
        current?.abort();
        const controller = new AbortController();
        current = controller;
        pendingSeek = { time, previousSrc: video.currentSrc, previousSrcObject: video.srcObject };
        void driver.play({ video, time, resume, signal: controller.signal }).catch(() => {
            if (!controller.signal.aborted) {
                onFailure();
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
            onFailure();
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
