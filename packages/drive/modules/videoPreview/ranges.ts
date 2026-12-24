import { z } from 'zod';

import { mediaProfileSchema, type MediaProfile } from './mediaProfile';
import { playbackErrorCodes, type PlaybackErrorCode } from './playbackError';
import { BLOCK_SIZE } from './rangeSize';
import { subtitleFailureCodes, type SubtitleFailureCode } from './subtitleSource';

const playbackEvent = z.strictObject({
    event: z.enum([
        'sandbox_uncaught',
        'playing',
        'pause',
        'seeking',
        'ended',
        'canplay',
        'waiting',
        'seeked',
        'restart',
        'audio_change',
        'seek_request',
        'buffered_seek',
        'superseded',
        'restart_ready',
        'audio_retry',
        'audio_unavailable',
    ]),
});
export type PlaybackEvent = z.infer<typeof playbackEvent>['event'];
const profileMessage = z.strictObject({ profile: mediaProfileSchema });
const sampleMessage = z.strictObject({
    sample: z.strictObject({
        bufferMs: z.int().nonnegative(),
        totalFrames: z.int().nonnegative().optional(),
        droppedFrames: z.int().nonnegative().optional(),
        decodeMs: z.number().nonnegative().optional(),
        width: z.int().nonnegative(),
        height: z.int().nonnegative(),
        readyState: z.int().min(0).max(4),
        networkState: z.int().min(0).max(3),
    }),
});
export type PlaybackSample = z.infer<typeof sampleMessage>['sample'];
const playbackFailure = z.strictObject({ error: z.enum(playbackErrorCodes), phase: z.enum(['playback', 'seek']) });
const subtitleDiagnostic = z.strictObject({ subtitleFailure: z.enum(subtitleFailureCodes) });
const readRequest = z.strictObject({
    offset: z.int().nonnegative(),
    length: z.int().positive().max(BLOCK_SIZE),
});

/** This port can read only through the closure for the displayed file. One request at a time. */
export function serveFileRanges(
    port: MessagePort,
    size: number,
    read: (start: number, length: number) => Promise<Blob>,
    onFailure: (code: PlaybackErrorCode | 'protocol', phase: 'playback' | 'seek' | 'range') => void,
    onSubtitleFailure?: (code: SubtitleFailureCode) => void,
    onPlaybackEvent?: (data: z.infer<typeof playbackEvent>) => void,
    onProfile?: (profile: MediaProfile) => void,
    onSample?: (sample: PlaybackSample) => void
) {
    let closed = false;
    let busy = false;
    const reportedSubtitleFailures = new Set<SubtitleFailureCode>();
    const close = () => {
        closed = true;
        port.close();
    };
    const fail = (code: PlaybackErrorCode | 'protocol', phase: 'playback' | 'seek' | 'range' = 'range') => {
        if (!closed) {
            close();
            onFailure(code, phase);
        }
    };
    port.onmessageerror = () => fail('protocol');
    port.onmessage = async ({ data }: MessageEvent<unknown>) => {
        if (closed) {
            return;
        }
        const request = readRequest.safeParse(data);
        if (!request.success) {
            const event = playbackEvent.safeParse(data);
            if (event.success) {
                onPlaybackEvent?.(event.data);
                return;
            }
            const profile = profileMessage.safeParse(data);
            if (profile.success) {
                onProfile?.(profile.data.profile);
                return;
            }
            const sample = sampleMessage.safeParse(data);
            if (sample.success) {
                onSample?.(sample.data.sample);
                return;
            }
            const diagnostic = subtitleDiagnostic.safeParse(data);
            if (diagnostic.success) {
                const { subtitleFailure } = diagnostic.data;
                if (!reportedSubtitleFailures.has(subtitleFailure)) {
                    reportedSubtitleFailures.add(subtitleFailure);
                    onSubtitleFailure?.(subtitleFailure);
                }
                return;
            }
            const failure = playbackFailure.safeParse(data);
            if (failure.success) {
                fail(failure.data.error, failure.data.phase);
            } else {
                fail('protocol');
            }
            return;
        }
        if (busy || request.data.offset > size - request.data.length) {
            fail('invalid_range');
            return;
        }
        busy = true;
        try {
            const { offset, length } = request.data;
            const blob = await read(offset, length);
            if (blob.size !== length) {
                throw new Error('Incomplete video range');
            }
            if (!closed) {
                port.postMessage(blob);
            }
        } catch {
            fail('range_read');
        } finally {
            busy = false;
        }
    };
    return close;
}
