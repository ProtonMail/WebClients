import { z } from 'zod';

import { createVideoControls } from '@proton/file-preview/createVideoControls';

import type { SeekableReadableStream } from '../../sdk';
import { sandboxedLibraryOptions } from '../sandbox/createSandboxedLibrary';
import { createSandbox } from '../sandbox/host';
import { ffmpegAssetUrl } from './ffmpeg/asset';
import type { MediaProfile } from './mediaProfile';
import { playbackErrorCodes, type PlaybackErrorCode } from './playbackError';
import { BLOCK_SIZE } from './rangeSize';
import { type PlaybackEvent, type PlaybackSample, serveFileRanges } from './ranges';
import { getVideoLabels } from './videoLabels';
import type { PlayerApi } from './videoPlayer.sandboxed';

const startupResult = z.discriminatedUnion('ok', [
    z.strictObject({ ok: z.literal(true), value: z.literal(true) }),
    z.strictObject({ ok: z.literal(false), error: z.enum(playbackErrorCodes) }),
]);

// Cache file ranges on the host, where a small sandbox read can cost a whole SDK download block.
const CACHE_PAGE_SIZE = 4 * 1024 * 1024;
const CACHE_PAGE_COUNT = 4;
// Reserve the third background slot for playback that catches up with both readers.
const DEFAULT_PREFETCH_PAGES = 2;
const MAX_PREFETCH_PAGES = 3;
const READER_IDLE_MS = 5000;

export type { MediaProfile, PlaybackSample };
export type VideoPreviewEvent =
    | PlaybackEvent
    | 'dolby'
    | 'read'
    | 'page_hit'
    | 'header_hit'
    | 'prefetch_hit'
    | 'inflight_hit'
    | 'page_miss'
    | 'eviction'
    | 'prefetch_failed'
    | 'subtitle_discovery'
    | 'subtitle_scan';
export type VideoPreviewFailure = {
    code: PlaybackErrorCode | 'protocol' | 'sandbox';
    phase: 'startup' | 'range' | 'playback' | 'seek';
};

function shouldMuteAutoplay(nav: Navigator) {
    return !('userActivation' in nav && nav.userActivation.hasBeenActive);
}

/** Let the browser play the original file while keeping Proton Stream's controls. */
export function mountNativeVideoPlayer(
    mount: HTMLElement,
    url: string,
    onError: (error: Event) => void,
    durationHint?: number,
    onReady?: () => void
) {
    const video = document.createElement('video');
    const lifetime = new AbortController();
    const { signal } = lifetime;
    video.dataset.testid = 'video-player:video';
    video.playsInline = true;
    video.disableRemotePlayback = true;
    video.muted = shouldMuteAutoplay(navigator);

    const controls = createVideoControls(video, getVideoLabels(mount), {
        durationHint,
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
        'loadedmetadata',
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
            onReady?.();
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
    {
        duration,
        onReady,
        onDiagnostic,
        onProfile,
        onSample,
        subscribePerformance,
        onPageRead,
        initialBytes,
        openReader,
    }: {
        duration?: number;
        onReady?: () => void;
        onPageRead?: (bytes: number, started: number, speculative: boolean) => void;
        subscribePerformance?: (notify: (enabled: boolean) => void) => () => void;
        onSample?: (sample: PlaybackSample) => void;
        onProfile?: (profile: MediaProfile) => void;
        onDiagnostic?: (event: VideoPreviewEvent) => void;
        initialBytes?: Uint8Array<ArrayBuffer>;
        openReader?: (signal: AbortSignal) => Promise<SeekableReadableStream>;
    } = {}
) {
    let disposed = false;
    let closeFrame: (() => void) | undefined;
    const autoplay = !document.hidden;
    const muted = shouldMuteAutoplay(navigator);
    const labels = getVideoLabels(mount);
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
        // Keep monitoring commands separate from the serialized binary file replies.
        const monitor = subscribePerformance && new MessageChannel();
        const unsubscribe = subscribePerformance?.((enabled) => monitor?.port1.postMessage(enabled));
        let active = true;
        function fail(code: VideoPreviewFailure['code'], phase: VideoPreviewFailure['phase']) {
            if (disposed || !active) {
                return;
            }
            if (!withDolby && code === 'needs_dolby' && (phase === 'playback' || phase === 'seek')) {
                close();
                closeFrame = undefined;
                try {
                    onDiagnostic?.('dolby');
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

        type Reader = { stream?: SeekableReadableStream; busy?: boolean; controller?: AbortController };
        const primary: Reader = {};
        const readers = new Set<Reader>();
        const pending = new Map<number, Promise<Blob | undefined>>();
        let paused = false;
        let depth = DEFAULT_PREFETCH_PAGES;
        let idleTimer: ReturnType<typeof setTimeout> | undefined;
        let windowStart = -1;
        let retryAfter = 0;
        function release(reader: Reader) {
            readers.delete(reader);
            reader.controller?.abort();
        }
        function releaseReaders() {
            clearTimeout(idleTimer);
            readers.forEach(release);
            if (openReader && pending.size) {
                pending.clear();
            }
            windowStart = -1;
            depth = DEFAULT_PREFETCH_PAGES;
        }
        function resetIdleTimer() {
            clearTimeout(idleTimer);
            idleTimer = setTimeout(releaseReaders, READER_IDLE_MS);
        }
        function prepareReaders(count: number) {
            if (!openReader || performance.now() < retryAfter) {
                return;
            }
            // A queued SDK downloader must never block a demand read.
            while (readers.size < count) {
                startReader(openReader);
            }
        }
        function startReader(open: NonNullable<typeof openReader>) {
            const controller = new AbortController();
            const reader: Reader = { controller };
            readers.add(reader);
            resetIdleTimer();
            void open(controller.signal)
                .then((stream) => {
                    if (readers.has(reader)) {
                        reader.stream = stream;
                        scheduleReads();
                    }
                })
                .catch(() => {
                    if (readers.has(reader)) {
                        release(reader);
                        onDiagnostic?.('prefetch_failed');
                        retryAfter = performance.now() + READER_IDLE_MS;
                    }
                });
        }
        // Speculative completions must not evict pages still shared by audio and video.
        const ahead = new Map<number, Blob>();
        const pages = new Map<number, Blob>();
        function remember(pageStart: number, page: Blob) {
            if (pages.size === CACHE_PAGE_COUNT) {
                const oldest = pages.keys().next();
                if (!oldest.done) {
                    pages.delete(oldest.value);
                    onDiagnostic?.('eviction');
                }
            }
            pages.set(pageStart, page);
        }

        async function readPage(pageStart: number, reader: Reader) {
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
            const started = performance.now();
            const chunks: BlobPart[] = prefix ? [prefix] : [];
            if (start < end) {
                if (!reader.stream && reader !== primary) {
                    throw new Error('Background stream closed');
                }
                const currentStream = (reader.stream ??= createStream());
                await currentStream.seek(start);
                let remaining = end - start;
                while (remaining > 0 && active) {
                    const { value, done } = await currentStream.read(remaining);
                    reader.controller?.signal.throwIfAborted();
                    if (!active || !value?.length || value.length > remaining) {
                        throw new Error('Invalid video range');
                    }
                    chunks.push(new Uint8Array(value));
                    remaining -= value.length;
                    if (done) {
                        reader.stream = undefined;
                        break;
                    }
                }
            }

            const page = new Blob(chunks);
            if (!active || page.size !== end - pageStart) {
                throw new Error('Incomplete video range');
            }
            const speculative = reader !== primary || !!primary.busy;
            if (end > start) {
                onPageRead?.(end - start, started, speculative);
            }
            if (speculative) {
                ahead.set(pageStart, page);
            } else {
                remember(pageStart, page);
            }
            return page;
        }

        function prefetch(pageStart: number) {
            if (paused || pageStart + CACHE_PAGE_SIZE >= size) {
                return;
            }
            for (const offset of ahead.keys()) {
                if (offset <= pageStart || offset > pageStart + depth * CACHE_PAGE_SIZE) {
                    ahead.delete(offset);
                }
            }
            windowStart = pageStart;
            const count = Math.min(depth, Math.ceil((size - pageStart) / CACHE_PAGE_SIZE) - 1);
            let needed = 0;
            for (let i = 1; i <= count; i++) {
                const next = pageStart + i * CACHE_PAGE_SIZE;
                if (!ahead.has(next) && !pages.has(next)) {
                    needed++;
                }
            }
            prepareReaders(needed);
            scheduleReads();
        }
        function scheduleReads() {
            const pageStart = windowStart;
            const pool = openReader ? [...readers].filter((reader) => reader.stream) : [primary];
            for (let i = 1; i <= (openReader ? depth : 1); i++) {
                const next = pageStart + i * CACHE_PAGE_SIZE;
                if (next >= size) {
                    break;
                }
                if (pending.has(next) || pages.has(next) || ahead.has(next)) {
                    continue;
                }
                const reader = pool.find((item) => !item.busy);
                if (!reader) {
                    break;
                }
                startPrefetch(reader, next);
            }
        }
        function startPrefetch(reader: Reader, next: number) {
            if (openReader) {
                resetIdleTimer();
            }
            reader.busy = true;
            const task = readPage(next, reader)
                .catch(() => {
                    reader.stream = undefined;
                    if (active && !reader.controller?.signal.aborted) {
                        onDiagnostic?.('prefetch_failed');
                        retryAfter = performance.now() + READER_IDLE_MS;
                    }
                    return undefined;
                })
                .finally(() => {
                    if (pending.get(next) !== task) {
                        return;
                    }
                    if (!reader.stream && reader.controller) {
                        release(reader);
                    }
                    reader.busy = false;
                    pending.delete(next);
                });
            pending.set(next, task);
        }
        let previousEnd = -1;
        const closePort = serveFileRanges(
            channel.port1,
            size,
            async (offset, length) => {
                onDiagnostic?.('read');
                const cached = header && offset < header.size ? header.slice(offset, offset + length) : undefined;
                if (cached?.size === length) {
                    onDiagnostic?.('header_hit');
                    return cached;
                }
                // Start decrypting the next pages alongside the first media page, even if the
                // demuxer just fetched the index from the end of the file.
                if (openReader && header && offset < CACHE_PAGE_SIZE && length === BLOCK_SIZE && windowStart < 0) {
                    prefetch(0);
                }
                const chunks: Blob[] = [];
                const end = offset + length;
                for (let position = offset; position < end;) {
                    const pageStart = position - (position % CACHE_PAGE_SIZE);
                    const inFlight = pending.get(pageStart);
                    if (!inFlight && primary.busy && !pages.has(pageStart)) {
                        await Promise.all(pending.values());
                    }
                    const prefetched = ahead.get(pageStart);
                    const ready = prefetched ?? (inFlight && (await inFlight));
                    if (ready) {
                        onDiagnostic?.(prefetched ? 'prefetch_hit' : 'inflight_hit');
                    } else {
                        onDiagnostic?.(pages.has(pageStart) ? 'page_hit' : 'page_miss');
                    }
                    if (ready) {
                        ahead.delete(pageStart);
                        remember(pageStart, ready);
                    }
                    const page = ready ?? (await readPage(pageStart, primary));
                    chunks.push(page.slice(position - pageStart, end - pageStart));
                    position = pageStart + page.size;
                }
                const pageStart = offset - (offset % CACHE_PAGE_SIZE);
                // Audio and video alternate non-contiguous ranges. Keep advancing when either
                // track consumes the next page, without rewinding for the lagging track.
                const advancing = !!openReader && windowStart >= 0 && pageStart === windowStart + CACHE_PAGE_SIZE;
                if (
                    active &&
                    length === BLOCK_SIZE &&
                    (advancing || (previousEnd === offset && pageStart >= windowStart))
                ) {
                    // Escalate before a stall if both downloads are still running halfway through this page.
                    if (
                        openReader &&
                        pending.size === DEFAULT_PREFETCH_PAGES &&
                        end - pageStart >= CACHE_PAGE_SIZE / 2
                    ) {
                        depth = MAX_PREFETCH_PAGES;
                    }
                    prefetch(pageStart);
                }
                previousEnd = end;
                return new Blob(chunks);
            },
            fail,
            (code) => onDiagnostic?.(code),
            ({ event }) => {
                onDiagnostic?.(event);
                if (event === 'canplay') {
                    onReady?.();
                    return;
                }
                if (event === 'playing' || event === 'pause' || event === 'ended') {
                    paused = event !== 'playing';
                } else if (event !== 'seeking') {
                    return;
                }
                if (paused || event === 'seeking') {
                    releaseReaders();
                    previousEnd = -1;
                }
            },
            onProfile,
            onSample
        );
        function close() {
            active = false;
            unsubscribe?.();
            monitor?.port1.close();
            monitor?.port2.close();
            closePort();
            pages.clear();
            ahead.clear();
            releaseReaders();
            pending.clear();
            primary.stream = undefined;
            channel.port2.close();
            frame.destroy();
        }
        closeFrame = close;
        void frame
            .mountPlayer(channel.port2, size, duration, autoplay, muted, labels, monitor?.port2)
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

    try {
        mountFrame(false);
    } catch (error) {
        dispose();
        throw error;
    }
    return dispose;
}
