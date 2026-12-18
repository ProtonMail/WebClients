import { z } from 'zod';

import { traceError } from '@proton/shared/lib/helpers/sentry';

import type { SeekableReadableStream } from '../../sdk';
import { sandboxedLibraryOptions } from '../sandbox/createSandboxedLibrary';
import { createSandbox } from '../sandbox/host';
import { ffmpegAssetUrl } from './ffmpeg/asset';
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
    let disposed = false;
    let closeFrame: (() => void) | undefined;
    const autoplay = !document.hidden;
    const muted = shouldMuteAutoplay(navigator);
    const labels = getVideoLabels();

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
        const closePort = serveFileRanges(
            channel.port1,
            size,
            async (offset, length) => {
                stream ??= createStream();
                const currentStream = stream;
                await currentStream.seek(offset);
                const chunks: BlobPart[] = [];
                let remaining = length;
                while (remaining > 0 && active) {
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
        function close() {
            active = false;
            closePort();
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
