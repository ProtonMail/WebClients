import type { MediaProfile, VideoPreviewEvent, VideoPreviewFailure } from '@proton/drive/modules/videoPreview';
import { SupportedMimeTypes } from '@proton/shared/lib/drive/constants';
import { getBrowser, getOs } from '@proton/shared/lib/helpers/browser';
import { sanitizeMimeType } from '@proton/shared/lib/helpers/mimetype';
import { traceError } from '@proton/shared/lib/helpers/sentry';

import { getStreamContainer } from '../../utils/isPreviewOrFallbackAvailable';
import { createVideoPerformance } from './videoPerformance';

const SLOW_RECOVERY_MS = 3000;

type VideoRoute = 'detecting' | 'sandbox' | 'mse' | 'sw' | 'buffer' | 'download';
type Phase = VideoPreviewFailure['phase'] | 'header' | 'native' | 'buffer' | 'subtitles' | 'audio' | 'prefetch';
type Issue =
    | VideoPreviewFailure['code']
    | 'sandbox_uncaught'
    | 'header_read'
    | 'signature_mismatch'
    | 'invalid_size'
    | 'sw_unavailable'
    | 'sw_timeout'
    | 'mse_setup'
    | 'stream'
    | 'media'
    | 'timeout'
    | 'file_read'
    | 'subtitle_discovery'
    | 'subtitle_scan'
    | 'audio_retry'
    | 'audio_unavailable'
    | 'prefetch_failed';

// Only failures in the player pipeline warrant a crash report. A timeout, failed
// download or expected fallback alone cannot distinguish a bug from network or file conditions.
const reportablePlayerFailures = new Set<Issue>([
    'sandbox_uncaught',
    'sandbox',
    'startup',
    'duplicate_mount',
    'protocol',
    'invalid_range',
    'driver',
    'mse_setup',
    'buffer_eviction',
    'buffer_quota',
    'media_output',
    'media_decode',
    'audio_conversion',
]);

export function mediaState(value: number | undefined, max: number) {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : undefined;
}

function bitrateBucket(mbps?: number) {
    if (!mbps) {
        return undefined;
    }
    const upper = [1, 3, 5, 10, 20, 50, 100].find((bound) => mbps < bound);
    return upper ? `<${upper}` : '100+';
}

// Do not include raw user-agent strings, device models or patch versions.
function environment() {
    const { name, major } = getBrowser();
    const browser = ['Chrome', 'Firefox', 'Safari', 'Mobile Safari', 'Edge', 'Opera'].find((item) => item === name);
    const os = ['Mac OS', 'iOS', 'Windows', 'Linux', 'Android'].find((item) => item === getOs().name);
    return { browser, major: browser && major && /^\d{1,3}$/.test(major) ? Number(major) : undefined, os };
}

// The host owns this journal for one preview. Only validated enums cross the frame's port.
// Exact file measurements are local to display(). Never include them in a snapshot.
export function createVideoDiagnostics(mimeType: string, fileSize?: number, durationHint?: number) {
    const metrics = createVideoPerformance();
    let monitoring = false;
    let notifyPerformance: ((enabled: boolean) => void) | undefined;
    let duration = durationHint;
    let width: number | undefined;
    let height: number | undefined;
    const cache = { page_hit: 0, page_miss: 0, header_hit: 0, prefetch_hit: 0, inflight_hit: 0, eviction: 0 };
    const actions = { audioChanges: 0, seekRequests: 0, bufferedSeeks: 0, superseded: 0 };
    type Cause = 'audio_change' | 'seek_request' | 'audio_retry' | 'seeking';
    let recovery: { cause: Cause; start: number } | undefined;
    let firstFrameMs: number | undefined;
    let lastRecoveryMs: number | undefined;
    let longestRecoveryMs = 0;
    let lastCause: Cause | undefined;
    const container = getStreamContainer(mimeType);
    const ebmlFormat = sanitizeMimeType(mimeType) === SupportedMimeTypes.webm ? 'webm' : 'mkv';
    const format = container === 'ebml' ? ebmlFormat : (container ?? 'other');
    const started = performance.now();
    const elapsed = () => Math.round(performance.now() - started);
    const timeline: { ms: number; route: VideoRoute; event: string; recoveryMs?: number; cause?: Cause }[] = [];
    const reports = new Map<string, ReturnType<typeof analyze>>();
    const counts = { reads: 0, seeks: 0, restarts: 0, waits: 0, prefetchFailures: 0 };
    let route: VideoRoute = 'detecting';
    let ready = false;
    let dolby = false;
    let profile: MediaProfile | undefined;
    let lastEvent: VideoPreviewEvent | undefined;
    let lastSeek: number | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const seconds = () => profile?.details?.duration ?? duration;
    const averageMbps = () => {
        const length = seconds();
        return length && length > 0 && Number.isFinite(length) && fileSize && fileSize > 0
            ? (fileSize * 8) / length / 1e6
            : undefined;
    };
    let restarting = false;
    const capabilities = {
        mse: typeof MediaSource !== 'undefined',
        serviceWorker: !!navigator.serviceWorker,
        audioDecoder: 'AudioDecoder' in window,
    };
    const summary = () => ({
        format,
        route,
        ready,
        dolby,
        profile: profile && { video: profile.video, audio: profile.audio, converted: profile.converted },
        detectedFormat: profile?.details?.format,
        bitrateMbps: bitrateBucket(averageMbps()),
        cache: { ...cache },
        actions: { ...actions },
        timing: {
            firstFrameMs,
            lastRecoveryMs,
            longestRecoveryMs,
            lastCause,
            pending: recovery?.cause,
            pendingMs: recovery && elapsed() - recovery.start,
        },
        performance: metrics.snapshot(),
        lastEvent,
        ...counts,
        ...capabilities,
        online: navigator.onLine,
        recentSeek: lastSeek !== undefined && performance.now() - lastSeek < 3000,
    });
    function analyze(phase: Phase, code: Issue, video?: HTMLVideoElement) {
        return {
            ...summary(),
            phase,
            code,
            mediaError: mediaState(video?.error?.code, 4),
            readyState: mediaState(video?.readyState, 4),
            networkState: mediaState(video?.networkState, 3),
        };
    }
    let lastIssue: ReturnType<typeof analyze> | undefined;
    function record(
        event: VideoPreviewEvent | Issue | VideoRoute | 'slow_recovery',
        recoveryMs?: number,
        cause?: Cause
    ) {
        if (timeline.length === 80) {
            timeline.shift();
        }
        timeline.push({ ms: elapsed(), route, event, recoveryMs, cause });
    }
    function issue(phase: Phase, code: Issue, video?: HTMLVideoElement) {
        const snapshot = analyze(phase, code, video);
        lastIssue = snapshot;
        record(code);
        const key = [route, phase, code].join('/');
        if (reports.has(key)) {
            return;
        }
        reports.set(key, snapshot);
        if (!reportablePlayerFailures.has(code)) {
            return;
        }
        // Build a new event after Sentry applies the ambient scope. Keep crash-report preferences
        // and the app's beforeSend filter, but discard user, URLs, stack, breadcrumbs and trace.
        try {
            traceError(new Error('Drive video preview issue'), (scope) =>
                scope.clearAttachments().addEventProcessor(({ event_id, timestamp, release, environment }) => ({
                    event_id,
                    timestamp,
                    release,
                    environment,
                    message: 'Drive video preview issue',
                    level: 'warning',
                    fingerprint: ['proton-stream', phase, code],
                    tags: { component: 'drive-proton-stream', errorType: code, phase, format, route: snapshot.route },
                    extra: snapshot,
                }))
            );
        } catch {
            // Even if reporting is unavailable, leave playback recovery and manual export intact.
        }
    }
    function stopTimer() {
        clearTimeout(timeout);
        timeout = undefined;
    }
    function watch(phase: Phase) {
        stopTimer();
        timeout = setTimeout(() => {
            timeout = undefined;
            if (!document.hidden) {
                issue(phase, 'timeout');
            }
        }, 30000);
    }
    function changeRoute(next: VideoRoute) {
        stopTimer();
        route = next;
        restarting = false;
        recovery = undefined;
        ready = false;
        lastEvent = undefined;
        record(next);
        if (next !== 'download') {
            watch('startup');
        }
    }
    function observe(event: VideoPreviewEvent) {
        let recoveryMs: number | undefined;
        switch (event) {
            case 'sandbox_uncaught':
                return issue('playback', event);
            case 'header_hit':
            case 'page_hit':
            case 'page_miss':
            case 'prefetch_hit':
            case 'inflight_hit':
            case 'eviction':
                cache[event]++;
                return;
            case 'seek_request':
                actions.seekRequests++;
                lastSeek = performance.now();
                recovery = { cause: event, start: elapsed() };
                break;
            case 'audio_change':
                actions.audioChanges++;
                recovery = { cause: event, start: elapsed() };
                break;
            case 'superseded':
                actions.superseded++;
                break;
            case 'buffered_seek':
                actions.bufferedSeeks++;
                break;
            case 'read':
                counts.reads++;
                return;
            case 'prefetch_failed':
                counts.prefetchFailures++;
                return issue('prefetch', event);
            case 'subtitle_discovery':
            case 'subtitle_scan':
                return issue('subtitles', event);
            case 'audio_retry':
                recovery = { cause: event, start: elapsed() };
                return issue('audio', event);
            case 'audio_unavailable':
                return issue('audio', event);
            case 'dolby':
                dolby = true;
                break;
            case 'seeking':
                counts.seeks++;
                recovery ??= { cause: event, start: elapsed() };
                lastSeek = performance.now();
                watch('seek');
                break;
            case 'restart':
                restarting = true;
                counts.restarts++;
                watch(recovery?.cause === 'audio_change' ? 'audio' : 'seek');
                break;
            case 'waiting':
                counts.waits++;
                if (!timeout) {
                    watch('playback');
                }
                break;
            case 'restart_ready':
            case 'canplay':
            case 'playing':
                restarting = false;
                firstFrameMs ??= elapsed();
                ready = true;
                stopTimer();
                break;
            case 'seeked':
            case 'ended':
                if (!restarting) {
                    stopTimer();
                }
                break;
            case 'pause':
                if (!restarting && ready && lastEvent === 'waiting') {
                    stopTimer();
                }
                break;
        }
        const completed =
            event === 'restart_ready' ||
            event === 'canplay' ||
            event === 'playing' ||
            (event === 'seeked' && !restarting);
        if (completed && recovery) {
            recoveryMs = elapsed() - recovery.start;
            lastRecoveryMs = recoveryMs;
            longestRecoveryMs = Math.max(longestRecoveryMs, recoveryMs);
            lastCause = recovery.cause;
            recovery = undefined;
            if (recoveryMs >= SLOW_RECOVERY_MS && !document.hidden) {
                // A slow connection can delay a successful seek. Keep it in the local journal only.
                record('slow_recovery', recoveryMs, lastCause);
            }
        }
        lastEvent = event;
        record(event, recoveryMs);
    }
    return {
        changeRoute,
        observe,
        issue,
        stopTimer,
        pageRead: metrics.pageRead,
        sample: metrics.capture,
        subscribePerformance(notify: (enabled: boolean) => void) {
            notifyPerformance = notify;
            if (monitoring) {
                notify(true);
            }
            return () => {
                if (notifyPerformance === notify) {
                    notifyPerformance = undefined;
                }
            };
        },
        monitorPerformance() {
            monitoring = true;
            notifyPerformance?.(true);
            return () => {
                monitoring = false;
                notifyPerformance?.(false);
            };
        },
        setSize(bytes: number) {
            fileSize = bytes;
        },
        nativeMetadata(video: HTMLVideoElement) {
            width = video.videoWidth;
            height = video.videoHeight;
            if (Number.isFinite(video.duration) && video.duration > 0) {
                duration = video.duration;
            }
        },
        // Precise file information is shown locally, never included in snapshot() or issue().
        display() {
            const measured = metrics.display();
            return {
                format: profile?.details?.format ?? format,
                profile,
                fileSize,
                seconds: seconds(),
                width: width || measured.sample?.width,
                height: height || measured.sample?.height,
                playback: route === 'sandbox' ? measured.sample : undefined,
                bitrate: averageMbps(),
                readMbps: route === 'sandbox' ? measured.readMbps : undefined,
                route,
            };
        },
        setProfile(value: MediaProfile) {
            profile = value;
        },
        bufferError(video: HTMLVideoElement) {
            if (route === 'buffer') {
                stopTimer();
                issue('buffer', 'media', video);
            }
        },
        snapshot: () => ({
            version: 2,
            environment: environment(),
            elapsedMs: elapsed(),
            ...summary(),
            lastIssue,
            issues: Array.from(reports.values()),
            timeline: timeline.slice(),
        }),
    };
}
export type VideoDiagnostics = ReturnType<typeof createVideoDiagnostics>;
