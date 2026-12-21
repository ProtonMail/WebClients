import type { SubtitleSource } from './subtitleSource';

const LOOK_AHEAD_SECONDS = 15;
const PAUSED_LOOK_AHEAD_SECONDS = 1;
const SCAN_BATCH_SIZE = 512;
const MAX_BATCHES_WITHOUT_PROGRESS = 8;
const MAX_CUES = 256;
const MAX_TEXT_LENGTH = 512 * 1024;

// The iframe owns these listeners and native tracks for the lifetime of one preview.
export function setupSubtitles(
    video: HTMLVideoElement,
    subtitles: SubtitleSource,
    label: string,
    signal: AbortSignal,
    onFailure?: () => void
) {
    const tracks = Array.from(subtitles.tracks.values(), (info, index) => {
        const track = video.addTextTrack(
            'subtitles',
            info.name || info.language || `${label} ${index + 1}`,
            info.language
        );
        track.mode = 'disabled';
        return { track, info };
    });
    if (!tracks.length) {
        return;
    }

    function start(entry: (typeof tracks)[number]) {
        const controller = new AbortController();
        const stream = subtitles.scan(entry.info.number, video.currentTime, controller.signal);
        const cues = new Set<VTTCue>();
        let characters = 0;
        let ahead = 0;
        let furthestTime = 0;
        let busy = false;
        let done = false;
        let deferredCue: VTTCue | undefined;
        let scheduledUpdate: ReturnType<typeof setTimeout> | undefined;
        const horizon = () => video.currentTime + (video.paused ? PAUSED_LOOK_AHEAD_SECONDS : LOOK_AHEAD_SECONDS);

        function remove(cue: VTTCue) {
            entry.track.removeCue(cue);
            cues.delete(cue);
            characters -= cue.text.length;
        }

        function addCue(cue: VTTCue) {
            if (cues.size >= MAX_CUES || characters + cue.text.length > MAX_TEXT_LENGTH) {
                return false;
            }
            entry.track.addCue(cue);
            cues.add(cue);
            characters += cue.text.length;
            return true;
        }

        async function update(batchesRemaining = MAX_BATCHES_WITHOUT_PROGRESS, progressCheckpoint = furthestTime) {
            if (busy || controller.signal.aborted) {
                return;
            }
            clearTimeout(scheduledUpdate);
            scheduledUpdate = undefined;
            for (const cue of cues) {
                if (cue.endTime <= video.currentTime) {
                    remove(cue);
                }
            }
            if (deferredCue) {
                if (deferredCue.endTime > video.currentTime) {
                    if (!addCue(deferredCue)) {
                        return;
                    }
                }
                deferredCue = undefined;
            }
            busy = true;
            try {
                for (let i = 0; i < SCAN_BATCH_SIZE && !done && ahead <= horizon(); i++) {
                    const result = await stream.next();
                    if (controller.signal.aborted) {
                        return;
                    }
                    done = !!result.done;
                    if (result.done) {
                        break;
                    }
                    if (typeof result.value === 'number') {
                        ahead = result.value;
                        furthestTime = Math.max(furthestTime, Math.min(ahead, horizon()));
                    } else if ('packetTime' in result.value) {
                        // Interleaved media confirms forward scan progress without setting the caption horizon.
                        furthestTime = Math.max(furthestTime, Math.min(result.value.packetTime, horizon()));
                    } else {
                        const { startTime, endTime, text } = result.value;
                        if (
                            !text ||
                            !Number.isFinite(startTime) ||
                            !Number.isFinite(endTime) ||
                            endTime <= startTime ||
                            endTime <= video.currentTime
                        ) {
                            continue;
                        }
                        // VTTCue interprets WebVTT tags. Render embedded dialogue as text.
                        const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
                        if (escaped.length > MAX_TEXT_LENGTH) {
                            continue;
                        }
                        const cue = new VTTCue(startTime, endTime, escaped);
                        if (!addCue(cue)) {
                            // Retry once playback has advanced enough to free space.
                            deferredCue = cue;
                            break;
                        }
                    }
                }
            } catch {
                done = true;
                if (!controller.signal.aborted) {
                    onFailure?.();
                }
            } finally {
                busy = false;
                // A paused video has no timeupdate events to drive the next batch.
                const madeProgress = furthestTime - progressCheckpoint >= 1;
                if (
                    (madeProgress || batchesRemaining > 1) &&
                    !done &&
                    !deferredCue &&
                    !controller.signal.aborted &&
                    ahead <= horizon()
                ) {
                    scheduledUpdate = setTimeout(() => {
                        if (madeProgress) {
                            void update();
                        } else {
                            void update(batchesRemaining - 1, progressCheckpoint);
                        }
                    }, 0);
                }
            }
        }

        return {
            entry,
            update,
            stop() {
                controller.abort();
                clearTimeout(scheduledUpdate);
                void stream.return(undefined).catch(() => {});
                for (const cue of cues) {
                    remove(cue);
                }
            },
        };
    }

    let session: ReturnType<typeof start> | undefined;
    function reset() {
        session?.stop();
        session = undefined;
    }
    function clearForSeek() {
        const track = session?.entry.track;
        if (!track || track.mode !== 'showing' || !track.activeCues?.length) {
            reset();
            return;
        }
        // Withdraw the displayed text before removing cues. Keep the user's selection
        // even if the replacement source takes a long time to produce a frame.
        track.mode = 'hidden';
        try {
            reset();
        } finally {
            track.mode = 'showing';
        }
    }
    function update() {
        // A replacement MediaSource can reset the clock to zero before the final seek.
        // Avoid starting a scan for an intermediate target, especially on a backward seek.
        if (video.seeking) {
            return;
        }
        const showing = tracks.find(({ track }) => track.mode === 'showing');
        if (showing !== session?.entry) {
            session?.stop();
            session = showing ? start(showing) : undefined;
        }
        void session?.update();
    }
    video.textTracks.addEventListener('change', update, { signal });
    video.addEventListener('play', update, { signal });
    video.addEventListener('timeupdate', update, { signal });
    video.addEventListener('seeking', clearForSeek, { signal });
    video.addEventListener('emptied', reset, { signal });
    video.addEventListener('seeked', update, { signal });
    video.addEventListener('canplay', update, { signal });
    signal.addEventListener('abort', reset, { once: true });
    update();
    return clearForSeek;
}
