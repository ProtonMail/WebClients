import { type SyntheticEvent, useCallback, useEffect, useRef, useState } from 'react';

import { EnrichedError, errorToString, sendErrorReport } from '@proton/drive/legacy/errorHandling';
import { logging } from '@proton/drive/modules/logging';
import { canHtmlVideoPlay } from '@proton/drive/modules/thumbnails';
import type { VideoPreviewFailure } from '@proton/drive/modules/videoPreview';
import type { ProtonDriveClient, SeekableReadableStream } from '@proton/drive/sdk';
import { useHandler } from '@proton/hooks/useHandler';
import metrics from '@proton/metrics/metricsInstance';
import { isVideo, sanitizeMimeType } from '@proton/shared/lib/helpers/mimetype';
import { traceError } from '@proton/shared/lib/helpers/sentry';

import { initDownloadSW } from '../../modules/fileSaver/download';
import { getStreamContainer } from '../../utils/isPreviewOrFallbackAvailable';
import type { MseStreamHandle } from './mseStreaming';
import { isFragmentedMp4, startMseStream } from './mseStreaming';

const logger = logging.getLogger('preview-streaming');

type UseVideoStreamingProps = {
    drive: Pick<ProtonDriveClient, 'getFileDownloader'>;
    nodeUid: string;
    mimeType?: string;
    mediaDuration?: number;
    enableStreamPlayer?: boolean;
};

const SW_READY_TIMEOUT = 15 * 1000; // 15 seconds for SW to register

// Enough to cover the init segment (ftyp + moov) and the first fragments, so we
// can detect a fragmented file and sniff its codecs before choosing a path.
const MSE_HEAD_BYTES = 256 * 1024;

type StreamingMode = 'detecting' | 'sw' | 'mse' | 'sandbox';
type MountPlayer = (mount: HTMLElement) => () => void;

// The stored type comes from the extension. Check the file signature before loading the sandbox.
function matchesContainer(
    container: NonNullable<ReturnType<typeof getStreamContainer>>,
    head: Uint8Array<ArrayBuffer>
) {
    if (container === 'ebml') {
        return [0x1a, 0x45, 0xdf, 0xa3].every((byte, i) => head[i] === byte);
    }
    const box = String.fromCharCode(...head.subarray(4, 8));
    // Older QuickTime files can start directly with movie, media or padding data.
    return box === 'ftyp' || (container === 'quicktime' && ['moov', 'mdat', 'wide'].includes(box));
}

function reportStreamFallback(
    { code, phase }: VideoPreviewFailure,
    container: NonNullable<ReturnType<typeof getStreamContainer>>,
    mimeType?: string
) {
    // The format is a closed set. Never attach raw MIME parameters, file details or the original error.
    const ebmlFormat = sanitizeMimeType(mimeType) === 'video/webm' ? 'webm' : 'mkv';
    const format = container === 'ebml' ? ebmlFormat : container;
    traceError(new Error('Proton Stream fell back to native playback'), {
        level: 'debug',
        tags: { component: 'drive-proton-stream', errorType: code, phase, format },
    });
}

class ServiceWorkerTimeoutError extends Error {}

/**
 * Streams a video for preview, picking a playback path per file:
 *
 * - **Sandbox**: remux supported MKV, WebM, MP4 and MOV tracks in an isolated player.
 * - **Service Worker** (default): a range server the `<video>` element pulls
 *   byte ranges from on demand. Works for progressive MP4 and most formats.
 * - **MSE** (fragmented MP4 only): fragments are fed straight into a
 *   `SourceBuffer` (see `mseStreaming.ts`). Used because Chrome's demuxer
 *   prescans a fragmented file — downloading it whole — before it starts.
 *
 * The path is detected by sniffing the first bytes of the file, then falls
 * back on failure: sandbox → MSE (when applicable) → Service Worker → full download (see
 * `resolvePreviewOutput`).
 *
 * The returned `url` is `undefined` while a path is still being chosen (with
 * `isLoading: true`), and it changes if a running path degrades to a fallback —
 * so treat it as the current URL, not a stable one.
 */
export function useVideoStreaming({
    drive,
    nodeUid,
    mimeType,
    mediaDuration,
    enableStreamPlayer = false,
}: UseVideoStreamingProps) {
    const container = enableStreamPlayer ? getStreamContainer(mimeType) : undefined;
    const canStream = !!container || !!navigator.serviceWorker;
    const getFileDownloader = useHandler((uid: string, signal: AbortSignal) => drive.getFileDownloader(uid, signal));
    // Per-node id used to route SW stream requests and build the <video> src below. It must
    // change per node so the URL changes and the <video> reloads on navigation in the preview.
    const streamId = `stream-id-for-${nodeUid}`;
    const swTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [failedPlayback, setFailedPlayback] = useState<{ nodeUid: string; enableStreamPlayer: boolean }>();
    const markPlaybackFailed = useCallback(() => {
        setFailedPlayback({ nodeUid, enableStreamPlayer });
    }, [nodeUid, enableStreamPlayer]);
    const [isServiceWorkerReady, setIsServiceWorkerReady] = useState(false);

    const [streamingMode, setStreamingMode] = useState<StreamingMode>('detecting');
    // Mirror of `streamingMode` for reads inside stable callbacks (e.g.
    // `handleBrokenVideo`), where the state value would be a stale closure.
    const streamingModeRef = useRef<StreamingMode>('detecting');
    const setMode = useCallback((mode: StreamingMode) => {
        streamingModeRef.current = mode;
        setStreamingMode(mode);
    }, []);
    const [mountPlayer, setMountPlayer] = useState<MountPlayer>();
    const [mseUrl, setMseUrl] = useState<string | undefined>(undefined);
    const mseHandleRef = useRef<MseStreamHandle | undefined>(undefined);
    const swFallbackRef = useRef<(() => void) | null>(null);
    const videoElementRef = useRef<HTMLVideoElement | null>(null);
    const seekListenerRef = useRef<(() => void) | null>(null);
    // Attach a `seeking` listener so the MSE stream can fetch the target region.
    // We manage it here because this hook owns the <video> element reference.
    const attachVideoElement = useCallback((element: HTMLVideoElement | null) => {
        const previous = videoElementRef.current;
        if (previous && seekListenerRef.current) {
            previous.removeEventListener('seeking', seekListenerRef.current);
            seekListenerRef.current = null;
        }
        videoElementRef.current = element;
        if (element) {
            const listener = () => mseHandleRef.current?.onSeek();
            seekListenerRef.current = listener;
            element.addEventListener('seeking', listener);
        }
    }, []);

    // Not gated on canHtmlVideoPlay(mimeType): the stored mimeType is extension-derived and can
    // be wrong (e.g. an MP4 re-exported with a `.avi` extension), while the <video> element
    // decodes from real bytes. A genuinely unplayable file sets isBrokenVideo via
    // onVideoPlaybackError, which flips this back to false and degrades to Buffer mode.
    const playbackFailed =
        failedPlayback?.nodeUid === nodeUid && failedPlayback.enableStreamPlayer === enableStreamPlayer;
    const isStreamableVideo = canStream && !playbackFailed && !!mimeType && isVideo(mimeType);

    const streamPromiseRef = useRef<Promise<{ stream: SeekableReadableStream; claimedTotalSize?: number }> | undefined>(
        undefined
    );
    const messageQueueRef = useRef<Promise<void>>(Promise.resolve());

    const clearSerwiceWorkerTimeout = () => {
        if (swTimeoutRef.current) {
            clearTimeout(swTimeoutRef.current);
            swTimeoutRef.current = null;
        }
    };

    const handleBrokenVideo = useCallback(
        (error?: SyntheticEvent<HTMLVideoElement, Event> | Error | unknown) => {
            // A failure while MSE is the active mechanism degrades to the Service
            // Worker path rather than abandoning streaming. Only if the Service
            // Worker also fails do we give up and let the preview fall back to a
            // full download (see resolvePreviewOutput). This is the MSE → SW →
            // full-load cascade.
            if (streamingModeRef.current === 'mse' && swFallbackRef.current) {
                logger.warn(`MSE streaming failed, falling back to Service Worker: ${errorToString(error)}`);
                mseHandleRef.current?.dispose();
                mseHandleRef.current = undefined;
                setMseUrl(undefined);
                swFallbackRef.current();
                return;
            }

            let videoError;
            let mediaErrorCode;
            if (error instanceof Error) {
                videoError = error;
            } else {
                const eventDetails = serializaEventPayload(error);
                mediaErrorCode = eventDetails?.mediaErrorCode;
                const logMessage = eventDetails ? JSON.stringify(eventDetails) : errorToString(error);

                logger.warn(`Video streaming failed because of error: ${logMessage}`);

                videoError = new EnrichedError('Failed to load the video for streaming preview', {
                    extra: {
                        error,
                        eventDetails,
                        mimeType,
                    },
                });
            }

            if (error instanceof ServiceWorkerTimeoutError) {
                metrics.drive_warnings_total.increment({ warning: 'cannot_init_sw' });
            } else if (!canHtmlVideoPlay(mimeType)) {
                // The browser can't decode this container (real AVI/MKV/WMV), so degrading to Buffer
                // mode is expected and not reported to Sentry.
                logger.debug(`Video streaming unavailable for undecodable mimeType ${mimeType}`);
            } else {
                sendErrorReport(videoError, {
                    tags: {
                        ...(mimeType && { mimeType }),
                        ...(typeof mediaErrorCode === 'number' && { mediaErrorCode }),
                    },
                });
            }

            clearSerwiceWorkerTimeout();
            markPlaybackFailed();
        },
        [mimeType, markPlaybackFailed]
    );

    useEffect(() => {
        if (!isStreamableVideo) {
            return;
        }

        const abortController = new AbortController();
        const { signal } = abortController;

        const initServiceWorker = () => {
            swTimeoutRef.current = setTimeout(() => {
                handleBrokenVideo(new ServiceWorkerTimeoutError('Service Worker timeout: not ready within 15 seconds'));
            }, SW_READY_TIMEOUT);

            // An active worker may not control this tab yet. Until it does, the server can
            // return the app's HTML for /sw/stream/ instead of the worker's video response.
            void initDownloadSW()
                .then(() => {
                    if (signal.aborted) {
                        return;
                    }
                    if (swTimeoutRef.current) {
                        clearTimeout(swTimeoutRef.current);
                        swTimeoutRef.current = null;
                    }
                    setIsServiceWorkerReady(true);
                })
                .catch((err) => {
                    if (!signal.aborted) {
                        handleBrokenVideo(err);
                        abortController.abort();
                    }
                });
        };

        const initStreamPromise = async (
            abortSignal: AbortSignal
        ): Promise<{ stream: SeekableReadableStream; claimedTotalSize?: number }> => {
            const downloader = await getFileDownloader(nodeUid, abortSignal);
            const claimedTotalSize = downloader.getClaimedSizeInBytes();
            const stream = downloader.getSeekableStream();
            return { stream, claimedTotalSize };
        };

        const handleMessage = async (abortController: AbortController, event: MessageEvent) => {
            const eventData = event.data as {
                type?: string;
                streamId?: string;
                range: [number, number];
            };
            if (eventData.type !== 'get_stream_chunk' || eventData.streamId !== streamId || !event.ports?.[0]) {
                return;
            }

            const port = event.ports[0];

            const [start, end] = eventData.range;
            const numberOfBytes = end - start + 1;

            try {
                if (!streamPromiseRef.current) {
                    streamPromiseRef.current = initStreamPromise(abortController.signal);
                }

                const { stream, claimedTotalSize } = await streamPromiseRef.current;
                await stream.seek(start);
                const result = await stream.read(numberOfBytes);

                // When the stream reach the end, the stream is closed.
                // The playback might check the end of the stream anytime
                // but we want to continue to read the stream. Thus we need
                // to re-create it manually.
                if (result.done) {
                    streamPromiseRef.current = undefined;
                }

                port.postMessage({
                    data: result.value,
                    claimedTotalSize,
                    // The Service Worker serves it as Content-Type in the app origin: never the raw media type
                    mimeType: sanitizeMimeType(mimeType),
                });
            } catch (error: unknown) {
                if (error instanceof Error && error.name === 'AbortError') {
                    return;
                }
                handleBrokenVideo(error);
            }
        };

        const messageHandler = (event: MessageEvent) => {
            // Chain message handling to ensure sequential processing.
            // We cannot seek to different place while read is in progress.
            messageQueueRef.current = messageQueueRef.current.then(() => handleMessage(abortController, event));
        };

        const startServiceWorkerStreaming = () => {
            if (!navigator.serviceWorker) {
                markPlaybackFailed();
                return;
            }
            setIsServiceWorkerReady(false);
            setMode('sw');
            initServiceWorker();
            streamPromiseRef.current = initStreamPromise(signal);
            navigator.serviceWorker.addEventListener('message', messageHandler);
        };
        // Exposed so a mid-stream MSE failure can degrade to this path.
        swFallbackRef.current = startServiceWorkerStreaming;

        // Fragmented MP4 doesn't play through the Service Worker range server on
        // Chrome (it prescans the whole file first), so detect it and switch to
        // MSE. Try the isolated player first for eligible files.
        const start = async () => {
            let head: Uint8Array<ArrayBuffer> | undefined;
            let createStream: (() => SeekableReadableStream) | undefined;
            let headerStream: SeekableReadableStream | undefined;
            let claimedTotalSize: number | undefined;
            try {
                const downloader = await getFileDownloader(nodeUid, signal);
                createStream = () => downloader.getSeekableStream();
                claimedTotalSize = downloader.getClaimedSizeInBytes();
                const detectStream = createStream();
                await detectStream.seek(0);
                // Copy the SDK's `Uint8Array<ArrayBufferLike>` into an
                // ArrayBuffer-backed view for the typed MSE helpers.
                const { value, done } = await detectStream.read(MSE_HEAD_BYTES);
                head = new Uint8Array(value);
                if (container && !done) {
                    headerStream = detectStream;
                }
            } catch (error) {
                if (error instanceof Error && error.name === 'AbortError') {
                    return;
                }
                logger.warn('Could not read the preview header');
            }

            if (signal.aborted) {
                return;
            }

            const startNativeVideo = (allowMse = true) => {
                if (signal.aborted) {
                    return;
                }
                if (allowMse && head && createStream && isFragmentedMp4(head)) {
                    try {
                        const handle = startMseStream({
                            // The helper owns its stream fully: it creates one at the
                            // start and a fresh one after each read-to-end (the SDK
                            // stream closes for good once fully read, like the Service
                            // Worker path on `done`).
                            createStream,
                            initSegment: head,
                            durationSeconds: mediaDuration,
                            totalSize: claimedTotalSize,
                            getCurrentTime: () => videoElementRef.current?.currentTime ?? 0,
                            shouldStop: () => signal.aborted,
                            onError: handleBrokenVideo,
                        });
                        mseHandleRef.current = handle;
                        setMseUrl(handle.url);
                        setMode('mse');
                        return;
                    } catch (error) {
                        logger.warn(`MSE setup failed, falling back to Service Worker: ${errorToString(error)}`);
                    }
                }

                startServiceWorkerStreaming();
            };

            // TODO(telemetry): Count eligible, skipped and attempted previews by format, including
            // mismatched headers and missing sizes. Keep flag-off previews out of the trial counts.
            if (
                container &&
                head &&
                matchesContainer(container, head) &&
                createStream &&
                claimedTotalSize &&
                Number.isSafeInteger(claimedTotalSize) &&
                claimedTotalSize > 0
            ) {
                try {
                    const { mountNativeVideoPlayer, mountVideoPlayer } =
                        await import('@proton/drive/modules/videoPreview');
                    if (signal.aborted) {
                        return;
                    }
                    const openFreshStream = createStream;
                    const openStream = () => {
                        // Hand the player the stream's unconsumed data after the inspected header.
                        // Remounts and subsequent streams open their own SDK reader.
                        const stream = headerStream;
                        headerStream = undefined;
                        return stream ?? openFreshStream();
                    };
                    const initialBytes = head;
                    const size = claimedTotalSize;
                    const onFailure = (failure: VideoPreviewFailure) => {
                        if (!signal.aborted && streamingModeRef.current === 'sandbox') {
                            const playOriginal = failure.code === 'unsupported_aac_layout';
                            setMountPlayer(
                                playOriginal
                                    ? () => (mount: HTMLElement) =>
                                          mountNativeVideoPlayer(mount, `/sw/stream/${streamId}`, handleBrokenVideo)
                                    : undefined
                            );
                            // TODO(telemetry): Record each fallback reason and its final outcome
                            // (native playback, buffered preview or download) independently of Sentry.
                            startNativeVideo(!playOriginal);
                            reportStreamFallback(failure, container, mimeType);
                        }
                    };
                    setMountPlayer(() => (mount: HTMLElement) => {
                        try {
                            return mountVideoPlayer(mount, size, openStream, onFailure, mediaDuration, initialBytes);
                        } catch {
                            onFailure({ code: 'sandbox', phase: 'startup' });
                            return () => {};
                        }
                    });
                    setMode('sandbox');
                    return;
                } catch {
                    if (signal.aborted) {
                        return;
                    }
                    reportStreamFallback({ code: 'sandbox', phase: 'startup' }, container, mimeType);
                }
            }

            startNativeVideo();
        };

        void start();

        return () => {
            navigator.serviceWorker?.removeEventListener('message', messageHandler);
            clearSerwiceWorkerTimeout();
            mseHandleRef.current?.dispose();
            mseHandleRef.current = undefined;
            swFallbackRef.current = null;
            setMountPlayer(undefined);
            setMseUrl(undefined);
            setMode('detecting');
            abortController.abort();
        };
    }, [
        nodeUid,
        isStreamableVideo,
        getFileDownloader,
        handleBrokenVideo,
        markPlaybackFailed,
        mediaDuration,
        mimeType,
        enableStreamPlayer,
        container,
        setMode,
        streamId,
    ]);

    if (!isStreamableVideo) {
        return undefined;
    }

    if (streamingMode === 'sandbox' && mountPlayer) {
        return { url: undefined, isLoading: false, onVideoPlaybackError: handleBrokenVideo, mountPlayer };
    }

    if (streamingMode === 'mse') {
        return {
            url: mseUrl,
            onVideoPlaybackError: handleBrokenVideo,
            isLoading: !mseUrl,
            videoRef: attachVideoElement,
        };
    }

    if (streamingMode === 'sw' && isServiceWorkerReady) {
        return {
            url: `/sw/stream/${streamId}`,
            onVideoPlaybackError: handleBrokenVideo,
            isLoading: false,
            mountPlayer,
        };
    }

    return {
        url: undefined,
        onVideoPlaybackError: handleBrokenVideo,
        isLoading: true,
    };
}

/**
 * Extracts serializable data from a React SyntheticEvent (or event-like object)
 * so Sentry receives useful context instead of "[SyntheticEvent]".
 */
function serializaEventPayload(
    error: SyntheticEvent<HTMLVideoElement, Event> | unknown
): Record<string, unknown> | undefined {
    if (!error || typeof error !== 'object') {
        return undefined;
    }
    const e = error as Record<string, unknown>;
    const hasEventShape = 'target' in e && ('type' in e || 'nativeEvent' in e);
    if (!hasEventShape) {
        return undefined;
    }
    const payload: Record<string, unknown> = {
        eventType: typeof e.type === 'string' ? e.type : undefined,
    };
    const target = e.target as HTMLVideoElement | undefined;
    if (target?.error) {
        const mediaError = target.error;
        payload.mediaErrorCode = mediaError.code;
        payload.mediaErrorMessage = mediaError.message || undefined;
    }
    if (target && 'networkState' in target) {
        payload.networkState = target.networkState;
        payload.readyState = target.readyState;
    }
    return payload;
}
