/** Offset automatic WebVTT cues while the bottom bar covers the video. */
export function keepCaptionsAboveControls(video: HTMLVideoElement, playback: HTMLElement, signal: AbortSignal) {
    const adjusted = new Map<VTTCue, Pick<VTTCue, 'lineAlign' | 'snapToLines'>>();
    let showing: TextTrack[] = [];
    let trackListeners: AbortController | undefined;

    function update() {
        const active = new Set<VTTCue>();
        const overlaysVideo = playback.style.position === 'absolute' && playback.style.opacity === '1';
        if (overlaysVideo && video.clientHeight > 0 && typeof VTTCue === 'function') {
            const line = Math.max(50, 100 - ((playback.offsetHeight + 6) / video.clientHeight) * 100);
            for (const track of showing) {
                for (const cue of Array.from(track.activeCues ?? [])) {
                    if (
                        !(cue instanceof VTTCue) ||
                        cue.region ||
                        cue.vertical ||
                        (cue.line !== 'auto' && !adjusted.has(cue))
                    ) {
                        continue;
                    }
                    active.add(cue);
                    if (!adjusted.has(cue)) {
                        adjusted.set(cue, { lineAlign: cue.lineAlign, snapToLines: cue.snapToLines });
                        cue.snapToLines = false;
                        cue.lineAlign = 'end';
                    }
                    if (cue.line !== line) {
                        cue.line = line;
                    }
                }
            }
        }
        for (const [cue, original] of adjusted) {
            if (!active.has(cue)) {
                cue.line = 'auto';
                Object.assign(cue, original);
                adjusted.delete(cue);
            }
        }
    }

    const bindTracks = () => {
        trackListeners?.abort();
        trackListeners = new AbortController();
        showing = Array.from(video.textTracks ?? []).filter(
            (track) => track.mode === 'showing' && (track.kind === 'subtitles' || track.kind === 'captions')
        );
        for (const track of showing) {
            track.addEventListener('cuechange', update, { signal: trackListeners.signal });
        }
        update();
    };

    for (const event of ['addtrack', 'removetrack', 'change']) {
        video.textTracks?.addEventListener?.(event, bindTracks, { signal });
    }
    bindTracks();
    return {
        update,
        destroy() {
            trackListeners?.abort();
            showing = [];
            update();
        },
    };
}
