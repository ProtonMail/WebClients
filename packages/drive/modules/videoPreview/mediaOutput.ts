import { AppendOnlyStreamTarget, Output, type OutputFormat } from 'mediabunny';

import { PlaybackError } from './playbackError';

function waitFor(target: EventTarget, event: string, signal: AbortSignal) {
    signal.throwIfAborted();
    return new Promise<void>((resolve, reject) => {
        const finish = (e: Event) => {
            target.removeEventListener(event, finish);
            target.removeEventListener('error', finish);
            signal.removeEventListener('abort', finish);
            if (e.type === event) {
                resolve();
            } else {
                reject(new PlaybackError('media_output'));
            }
        };
        target.addEventListener(event, finish);
        target.addEventListener('error', finish);
        signal.addEventListener('abort', finish);
    });
}

function attachMediaSource(video: HTMLVideoElement, mediaSource: MediaSource, signal: AbortSignal) {
    // Safari accepts MediaSource directly. Object URLs from an opaque preview frame fail there.
    if ('srcObject' in video) {
        try {
            Reflect.set(video, 'srcObject', mediaSource);
        } catch (error) {
            if (!(error instanceof TypeError)) {
                throw error;
            }
        }
        if (video.srcObject === mediaSource) {
            // Keep the old buffer available until its replacement is ready to attach.
            return;
        }
    }

    const url = URL.createObjectURL(mediaSource);
    signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true });
    video.src = url;
}

export async function openMediaSource(
    video: HTMLVideoElement,
    MediaSourceClass: typeof MediaSource,
    mime: string,
    duration: number,
    start: number,
    resume: boolean,
    signal: AbortSignal
) {
    if (!MediaSourceClass.isTypeSupported(mime)) {
        throw new PlaybackError('unsupported_codec');
    }
    signal.throwIfAborted();

    const ms = new MediaSourceClass();
    const opened = waitFor(ms, 'sourceopen', signal);
    attachMediaSource(video, ms, signal);
    await opened;
    const buffer = ms.addSourceBuffer(mime);
    ms.duration = duration;
    video.addEventListener(
        'loadedmetadata',
        () => {
            if (start > 0) {
                video.currentTime = start;
            }
        },
        { once: true, signal }
    );

    if (resume) {
        video.addEventListener(
            'canplay',
            () => {
                if (!document.hidden) {
                    void video.play().catch(() => {});
                }
            },
            { once: true, signal }
        );
    }
    return { ms, buffer };
}

// An earlier operation's queued updateend may fire during the next append or removal.
async function waitUntilIdle(buffer: SourceBuffer, signal: AbortSignal) {
    while (buffer.updating) {
        await waitFor(buffer, 'updateend', signal);
    }
}

export function createMediaOutput(
    video: HTMLVideoElement,
    buffer: SourceBuffer,
    format: OutputFormat,
    start: number,
    signal: AbortSignal
) {
    if (!('WritableStream' in window)) {
        throw new PlaybackError('unsupported_browser');
    }
    // oxlint-disable-next-line compat/compat -- checked above; Drive falls back on older browsers.
    const StreamWriter = window.WritableStream;
    signal.throwIfAborted();
    const playback = new AbortController();
    const playbackSignal = playback.signal;
    signal.addEventListener('abort', () => playback.abort(), { once: true, signal: playbackSignal });
    const evict = async (end: number) => {
        buffer.remove(0, end);
        await waitUntilIdle(buffer, playbackSignal);
        playbackSignal.throwIfAborted();
        // MSE may remove dependent frames through the next keyframe, past the requested end.
        const ranges = buffer.buffered;
        for (let i = 0; i < ranges.length; i++) {
            if (ranges.start(i) <= video.currentTime && video.currentTime < ranges.end(i)) {
                return;
            }
        }
        throw new PlaybackError('buffer_eviction');
    };
    const output = new Output({
        format,
        target: new AppendOnlyStreamTarget(
            new StreamWriter({
                async write(bytes) {
                    playbackSignal.throwIfAborted();
                    let now = video.currentTime || start;
                    while (buffer.buffered.length && buffer.buffered.end(buffer.buffered.length - 1) > now + 30) {
                        await waitFor(video, 'timeupdate', playbackSignal);
                        playbackSignal.throwIfAborted();
                        now = video.currentTime || start;
                    }
                    // Firefox updates currentTime before it delivers the seeking event. The new
                    // target can be outside this buffer while the previous writer is still alive.
                    if (!video.seeking && buffer.buffered.length && buffer.buffered.start(0) < now - 30) {
                        await evict(now - 15);
                    }
                    const chunk = new Uint8Array(bytes);
                    try {
                        buffer.appendBuffer(chunk);
                    } catch (error) {
                        if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') {
                            throw error;
                        }
                        // A browser may have a smaller quota than our time-based window.
                        // If there is no played data to evict, let Drive try native playback.
                        // Waiting here could deadlock the only producer of the next fragment.
                        if (!buffer.buffered.length || video.currentTime - buffer.buffered.start(0) < 2) {
                            throw error;
                        }
                        await evict(video.currentTime - 1);
                        buffer.appendBuffer(chunk);
                    }
                    await waitUntilIdle(buffer, playbackSignal);
                    playbackSignal.throwIfAborted();
                },
            })
        ),
    });
    return {
        output,
        signal: playbackSignal,
        async finish() {
            playbackSignal.throwIfAborted();
            await output.finalize();
        },
        async dispose() {
            playback.abort();
            if (output.state === 'started') {
                await output.cancel();
            }
        },
    };
}
