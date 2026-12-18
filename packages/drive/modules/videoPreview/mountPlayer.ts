import { z } from 'zod';

import { createVideoControls } from '@proton/file-preview/createVideoControls';
import { traceError } from '@proton/shared/lib/helpers/sentry';

import type { SeekableReadableStream } from '../../sdk';
import { sandboxedLibraryOptions } from '../sandbox/createSandboxedLibrary';
import { createSandbox } from '../sandbox/host';
import { ffmpegAssetUrl } from './ffmpeg/asset';
import { playbackErrorCodes, type PlaybackErrorCode } from './playbackError';
import { BLOCK_SIZE } from './rangeSize';
import { serveFileRanges } from './ranges';
import { getVideoLabels } from './videoLabels';
import type { PlayerApi } from './videoPlayer.sandboxed';

const startupResult = z.discriminatedUnion('ok', [
    z.strictObject({ ok: z.literal(true), value: z.literal(true) }),
    z.strictObject({ ok: z.literal(false), error: z.enum(playbackErrorCodes) }),
]);

// Cache file ranges on the host, where a small sandbox read can cost a whole SDK download block.
const CACHE_PAGE_SIZE = 4 * 1024 * 1024;
const CACHE_PAGE_COUNT = 4;

export type VideoPreviewFailure = {
    code: PlaybackErrorCode | 'protocol' | 'sandbox';
    phase: 'startup' | 'range' | 'playback' | 'seek';
};

function shouldMuteAutoplay(nav: Navigator) {
    return !('userActivation' in nav && nav.userActivation.hasBeenActive);
}

/** Let the browser play the original file while keeping Proton Stream's controls. */
export function mountNativeVideoPlayer(mount: HTMLElement, url: string, onError: (error: Event) => void) {
    const video = document.createElement('video');
    const lifetime = new AbortController();
    const { signal } = lifetime;
    video.dataset.testid = 'video-player:video';
    video.playsInline = true;
    video.disableRemotePlayback = true;
    video.muted = shouldMuteAutoplay(navigator);

    const controls = createVideoControls(video, getVideoLabels(), {
        toggle() {
            if (video.paused) {
                void video.play().catch(update);
            } else {
                video.pause();
            }
        },
        seek(time) {
            video.currentTime = time;
        },
        // Embedded subtitle tracks exposed by the browser are handled by the shared controls.
        selectAudio() {},
    });
    function update() {
        if (!signal.aborted) {
            controls.update(!video.paused && !video.ended);
        }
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
        'canplay',
        'ended',
        'error',
    ]) {
        video.addEventListener(event, update, { signal });
    }
    video.addEventListener('error', onError, { signal });
    video.addEventListener(
        'canplay',
        () => {
            if (!document.hidden && video.paused) {
                void video.play().catch(update);
            }
        },
        { signal, once: true }
    );
    mount.replaceChildren(controls.player);
    video.src = url;
    update();

    return () => {
        lifetime.abort();
        video.pause();
        video.removeAttribute('src');
        video.load();
        controls.dispose();
    };
}

export function mountVideoPlayer(
    mount: HTMLElement,
    size: number,
    createStream: () => SeekableReadableStream,
    onFailure: (failure: VideoPreviewFailure) => void,
    duration?: number,
    initialBytes?: Uint8Array<ArrayBuffer>
) {
    let disposed = false;
    let closeFrame: (() => void) | undefined;
    const autoplay = !document.hidden;
    const muted = shouldMuteAutoplay(navigator);
    const labels = getVideoLabels();
    const header = initialBytes && new Blob([initialBytes.subarray(0, Math.min(size, BLOCK_SIZE))]);

    function dispose() {
        disposed = true;
        closeFrame?.();
        closeFrame = undefined;
    }

    function mountFrame(withDolby: boolean) {
        const options = withDolby
            ? sandboxedLibraryOptions('videoPlayerDolby', {
                  assets: { ffmpeg: ffmpegAssetUrl },
              })
            : sandboxedLibraryOptions('videoPlayer');
        const frame = createSandbox<PlayerApi>({
            ...options,
            // The title identifies the playback surface in the app and E2E tests.
            name: 'videoPlayer',
            mount,
            csp: { ...options.csp, allowBlobMedia: true },
        });
        const channel = new MessageChannel();
        let active = true;
        function fail(code: VideoPreviewFailure['code'], phase: VideoPreviewFailure['phase']) {
            if (disposed || !active) {
                return;
            }
            if (!withDolby && code === 'needs_dolby' && (phase === 'playback' || phase === 'seek')) {
                close();
                closeFrame = undefined;
                try {
                    mountFrame(true);
                } catch {
                    dispose();
                    onFailure({ code: 'sandbox', phase: 'startup' });
                }
                return;
            }
            dispose();
            onFailure({ code: code === 'needs_dolby' ? 'protocol' : code, phase });
        }

        let stream: SeekableReadableStream | undefined;
        const pages = new Map<number, Blob>();

        async function readPage(pageStart: number) {
            if (!active) {
                throw new Error('Video preview closed');
            }
            const cachedPage = pages.get(pageStart);
            if (cachedPage) {
                pages.delete(pageStart);
                pages.set(pageStart, cachedPage);
                return cachedPage;
            }

            const end = Math.min(size, pageStart + CACHE_PAGE_SIZE);
            const prefix = pageStart === 0 ? header : undefined;
            const start = pageStart + (prefix?.size ?? 0);
            const chunks: BlobPart[] = prefix ? [prefix] : [];
            if (start < end) {
                const currentStream = (stream ??= createStream());
                await currentStream.seek(start);
                let remaining = end - start;
                while (remaining > 0 && active) {
                    const { value, done } = await currentStream.read(remaining);
                    if (!active || !value?.length || value.length > remaining) {
                        throw new Error('Invalid video range');
                    }
                    chunks.push(new Uint8Array(value));
                    remaining -= value.length;
                    if (done) {
                        stream = undefined;
                        break;
                    }
                }
            }

            const page = new Blob(chunks);
            if (!active || page.size !== end - pageStart) {
                throw new Error('Incomplete video range');
            }
            if (pages.size === CACHE_PAGE_COUNT) {
                const oldest = pages.keys().next();
                if (!oldest.done) {
                    pages.delete(oldest.value);
                }
            }
            pages.set(pageStart, page);
            return page;
        }

        const closePort = serveFileRanges(
            channel.port1,
            size,
            async (offset, length) => {
                const cached = header && offset < header.size ? header.slice(offset, offset + length) : undefined;
                if (cached?.size === length) {
                    return cached;
                }
                const chunks: Blob[] = [];
                const end = offset + length;
                for (let position = offset; position < end;) {
                    const pageStart = position - (position % CACHE_PAGE_SIZE);
                    const page = await readPage(pageStart);
                    chunks.push(page.slice(position - pageStart, end - pageStart));
                    position = pageStart + page.size;
                }
                return new Blob(chunks);
            },
            fail,
            (code) =>
                traceError(new Error('Proton Stream subtitles unavailable'), {
                    level: 'debug',
                    tags: { component: 'drive-proton-stream', phase: 'subtitles', errorType: code },
                })
        );
        function close() {
            active = false;
            closePort();
            pages.clear();
            stream = undefined;
            channel.port2.close();
            frame.destroy();
        }
        closeFrame = close;
        void frame
            .mountPlayer(channel.port2, size, duration, autoplay, muted, labels)
            .then((result) => {
                const parsed = startupResult.safeParse(result);
                if (!parsed.success) {
                    fail('protocol', 'startup');
                } else if (!parsed.data.ok) {
                    fail(parsed.data.error, 'startup');
                }
            })
            .catch(() => fail('sandbox', 'startup'));
    }

    mountFrame(false);
    return dispose;
}
