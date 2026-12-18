import { z } from 'zod';

import { traceError } from '@proton/shared/lib/helpers/sentry';

import type { SeekableReadableStream } from '../../sdk';
import { sandboxedLibraryOptions } from '../sandbox/createSandboxedLibrary';
import { createSandbox } from '../sandbox/host';
import { playbackErrorCodes, type PlaybackErrorCode } from './playbackError';
import { serveFileRanges } from './ranges';
import { getVideoLabels } from './videoLabels';
import type { PlayerApi } from './videoPlayer.sandboxed';

const startupResult = z.discriminatedUnion('ok', [
    z.strictObject({ ok: z.literal(true), value: z.literal(true) }),
    z.strictObject({ ok: z.literal(false), error: z.enum(playbackErrorCodes) }),
]);

export type VideoPreviewFailure = {
    code: PlaybackErrorCode | 'protocol' | 'sandbox';
    phase: 'startup' | 'range' | 'playback' | 'seek';
};

function shouldMuteAutoplay(nav: Navigator) {
    return !('userActivation' in nav && nav.userActivation.hasBeenActive);
}

export function mountVideoPlayer(
    mount: HTMLElement,
    size: number,
    createStream: () => SeekableReadableStream,
    onFailure: (failure: VideoPreviewFailure) => void,
    duration?: number
) {
    const options = sandboxedLibraryOptions('videoPlayer');
    const frame = createSandbox<PlayerApi>({ ...options, mount, csp: { ...options.csp, allowBlobMedia: true } });
    const channel = new MessageChannel();
    let disposed = false;
    const fail = (code: VideoPreviewFailure['code'], phase: VideoPreviewFailure['phase']) => {
        if (!disposed) {
            dispose();
            onFailure({ code, phase });
        }
    };
    let stream: SeekableReadableStream | undefined;
    const closePort = serveFileRanges(
        channel.port1,
        size,
        async (offset, length) => {
            stream ??= createStream();
            const currentStream = stream;
            await currentStream.seek(offset);
            const chunks: BlobPart[] = [];
            let remaining = length;
            while (remaining > 0 && !disposed) {
                const { value, done } = await currentStream.read(remaining);
                if (done) {
                    stream = undefined;
                }
                if (!value?.length || value.length > remaining) {
                    throw new Error('Invalid video range');
                }
                chunks.push(new Uint8Array(value));
                remaining -= value.length;
                if (done) {
                    break;
                }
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
    void frame
        .mountPlayer(channel.port2, size, duration, !document.hidden, shouldMuteAutoplay(navigator), getVideoLabels())
        .then((result) => {
            const parsed = startupResult.safeParse(result);
            if (!parsed.success) {
                fail('protocol', 'startup');
            } else if (!parsed.data.ok) {
                fail(parsed.data.error, 'startup');
            }
        })
        .catch(() => fail('sandbox', 'startup'));

    function dispose() {
        if (disposed) {
            return;
        }
        disposed = true;
        closePort();
        channel.port2.close();
        frame.destroy();
    }
    return dispose;
}
