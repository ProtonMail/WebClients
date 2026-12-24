import type { Event, EventProcessor, Scope } from '@sentry/types';

import { traceError } from '@proton/shared/lib/helpers/sentry';

import { createVideoDiagnostics } from './videoDiagnostics';

vi.mock('@proton/shared/lib/helpers/sentry', () => ({ traceError: vi.fn() }));

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it('retains a bounded history and the failure across fallback, stripping ambient Sentry data', async () => {
    const d = createVideoDiagnostics('video/webm; name=private.webm');
    d.changeRoute('sandbox');
    d.observe('canplay');
    d.observe('seeking');
    d.observe('restart');
    d.observe('read');
    d.issue('seek', 'media_decode');
    d.issue('seek', 'media_decode');
    d.changeRoute('sw');
    for (let i = 0; i < 100; i++) {
        d.observe('playing');
    }
    expect(d.snapshot().timeline).toHaveLength(80);
    expect(d.snapshot().lastIssue).toMatchObject({
        route: 'sandbox',
        recentSeek: true,
        seeks: 1,
        restarts: 1,
        reads: 1,
    });
    expect(traceError).toHaveBeenCalledOnce();
    const context = vi.mocked(traceError).mock.calls[0][1];
    if (typeof context !== 'function') {
        throw new Error('Missing Sentry scope');
    }
    const addEventProcessor = vi.fn<(processor: EventProcessor) => Scope>();
    context({ clearAttachments: vi.fn().mockReturnThis(), addEventProcessor } as unknown as Scope);
    const event: Event = {
        user: { id: 'private' },
        request: { url: 'https://private.invalid/' },
        breadcrumbs: [{ message: 'private' }],
        tags: { node: 'private' },
        extra: { secret: 'private' },
        exception: { values: [{ value: 'private' }] },
        contexts: { trace: { trace_id: 'private', span_id: 'private' } },
    };
    const result = await addEventProcessor.mock.calls[0][0](event, {});
    expect(result).toMatchObject({
        tags: { phase: 'seek', route: 'sandbox', format: 'webm', errorType: 'media_decode' },
        fingerprint: ['proton-stream', 'seek', 'media_decode'],
        extra: { recentSeek: true, ready: true, seeks: 1 },
    });
    expect(JSON.stringify([result, d.snapshot()])).not.toContain('private');
});

it('keeps prolonged stalls in the local journal and ignores ordinary buffering and disposal', () => {
    const d = createVideoDiagnostics('video/mp4');
    d.changeRoute('sandbox');
    d.observe('canplay');
    d.observe('waiting');
    vi.advanceTimersByTime(5000);
    d.observe('playing');
    vi.advanceTimersByTime(30000);
    expect(traceError).not.toHaveBeenCalled();
    d.observe('waiting');
    vi.advanceTimersByTime(30000);
    expect(d.snapshot().lastIssue).toMatchObject({ code: 'timeout', phase: 'playback' });
    d.observe('seeking');
    d.stopTimer();
    vi.advanceTimersByTime(30000);
    expect(traceError).not.toHaveBeenCalled();
});

it('records only the current route timeout after a fallback and cancels it on disposal', () => {
    const d = createVideoDiagnostics('video/mp4');
    d.changeRoute('sandbox');
    d.observe('seeking');
    vi.advanceTimersByTime(20000);
    d.changeRoute('buffer');
    vi.advanceTimersByTime(10000);
    expect(d.snapshot().issues).toHaveLength(0);
    vi.advanceTimersByTime(20000);
    expect(d.snapshot().issues).toMatchObject([{ phase: 'startup', route: 'buffer', code: 'timeout' }]);
    d.changeRoute('sw');
    d.stopTimer();
    vi.advanceTimersByTime(30000);
    expect(d.snapshot().issues).toHaveLength(1);
    expect(traceError).not.toHaveBeenCalled();
});

it('keeps network failures and expected fallbacks local while still reporting a subsequent uncaught error once', () => {
    const d = createVideoDiagnostics('video/mp4');
    d.changeRoute('sandbox');
    vi.advanceTimersByTime(30000);
    expect(d.snapshot().lastIssue).toMatchObject({ phase: 'startup', code: 'timeout' });
    d.observe('prefetch_failed');
    d.issue('header', 'header_read');
    d.issue('range', 'range_read');
    d.issue('playback', 'unsupported_audio');
    d.issue('native', 'sw_timeout');
    d.issue('native', 'stream');
    d.issue('native', 'media');
    d.issue('buffer', 'file_read');
    expect(d.snapshot().issues).toHaveLength(9);
    expect(traceError).not.toHaveBeenCalled();

    d.observe('sandbox_uncaught');
    d.observe('sandbox_uncaught');
    expect(traceError).toHaveBeenCalledOnce();
    d.stopTimer();
});

it('does not time out a completed paused seek or block recovery if reporting fails', () => {
    const d = createVideoDiagnostics('video/mp4');
    d.changeRoute('sandbox');
    d.observe('canplay');
    d.observe('restart');
    d.observe('restart_ready');
    vi.advanceTimersByTime(30000);
    expect(traceError).not.toHaveBeenCalled();
    vi.mocked(traceError).mockImplementationOnce(() => {
        throw new Error('Unavailable');
    });
    d.issue('seek', 'invalid_range');
    d.changeRoute('sw');
    expect(d.snapshot().lastIssue?.code).toBe('invalid_range');
    d.stopTimer();
});

it('separates local file information from export and reports actual overlap and recovery times', () => {
    const d = createVideoDiagnostics('video/webm', 12345678, 42);
    d.changeRoute('sandbox');
    d.setProfile({
        video: 'hevc',
        audio: 'aac',
        converted: false,
        details: {
            format: 'mkv',
            duration: 49.75,
            audioTracks: 3,
            channels: 2,
            sampleRate: 48000,
            fps: 23.976,
        },
    });
    d.sample({
        width: 1920,
        height: 1080,
        decodeMs: 8,
        totalFrames: 400,
        droppedFrames: 4,
        bufferMs: 5600,
        readyState: 4,
        networkState: 2,
    });
    expect(d.display()).toMatchObject({
        format: 'mkv',
        playback: expect.objectContaining({ decodeMs: 8, droppedFrames: 4 }),
        width: 1920,
        height: 1080,
        seconds: 49.75,
        bitrate: (12345678 * 8) / 49.75 / 1e6,
    });
    vi.advanceTimersByTime(7000);
    d.observe('canplay');
    d.observe('audio_change');
    d.observe('restart');
    vi.advanceTimersByTime(2111);
    d.observe('seek_request');
    d.observe('superseded');
    d.observe('restart');
    vi.advanceTimersByTime(14113);
    d.observe('restart_ready');
    expect(d.snapshot()).toMatchObject({
        version: 2,
        detectedFormat: 'mkv',
        actions: { audioChanges: 1, seekRequests: 1, superseded: 1 },
        timing: { firstFrameMs: 7000, lastCause: 'seek_request', lastRecoveryMs: 14113 },
        performance: { totalFrames: 400, droppedFrames: 4, bufferMs: 5600 },
        issues: [],
    });
    expect(JSON.stringify(d.snapshot())).not.toMatch(
        /details|fileSize|duration|audioTracks|sampleRate|height|width|12345678|23.976/
    );
    expect(d.snapshot().timeline).toContainEqual(
        expect.objectContaining({ event: 'slow_recovery', cause: 'seek_request', recoveryMs: 14113 })
    );
    expect(traceError).not.toHaveBeenCalled();
});

it('logs repeated foreground recoveries from three seconds locally without hiding a timeout', () => {
    const d = createVideoDiagnostics('video/mp4');
    d.changeRoute('sandbox');
    d.observe('canplay');
    for (const delay of [2999, 3000, 9161]) {
        d.observe('audio_change');
        d.observe('restart');
        vi.advanceTimersByTime(delay);
        d.observe('restart_ready');
    }
    const slow = d.snapshot().timeline.filter(({ event }) => event === 'slow_recovery');
    expect(slow).toMatchObject([
        { cause: 'audio_change', recoveryMs: 3000 },
        { cause: 'audio_change', recoveryMs: 9161 },
    ]);
    expect(d.snapshot().lastIssue).toBeUndefined();
    expect(traceError).not.toHaveBeenCalled();

    d.observe('seeking');
    vi.advanceTimersByTime(30000);
    d.observe('seeked');
    expect(d.snapshot().lastIssue).toMatchObject({ code: 'timeout', phase: 'seek' });
    expect(traceError).not.toHaveBeenCalled();
});

it('counts overlapping Drive reads once and excludes idle playback time from the rate', () => {
    const d = createVideoDiagnostics('video/mp4');
    d.changeRoute('sandbox');
    vi.advanceTimersByTime(1000);
    d.pageRead(1000000, 0, false);
    vi.advanceTimersByTime(500);
    d.pageRead(1000000, 500, true);
    vi.advanceTimersByTime(9500);
    d.pageRead(1000000, 10000, true);
    d.observe('page_hit');
    d.observe('prefetch_hit');
    expect(d.snapshot()).toMatchObject({
        performance: { readMbps: 9.6, slowestReadMs: 1000, prefetchReads: 2, demandReads: 1 },
        cache: { page_hit: 1, prefetch_hit: 1 },
    });
    d.stopTimer();
});
