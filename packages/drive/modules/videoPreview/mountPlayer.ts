import { z } from 'zod';

import type { SeekableReadableStream } from '../../sdk';
import { sandboxedLibraryOptions } from '../sandbox/createSandboxedLibrary';
import { createSandbox } from '../sandbox/host';
import { serveFileRanges } from './ranges';
import type { PlayerApi } from './videoPlayer.sandboxed';

function shouldMuteAutoplay(nav: Navigator) {
    return !('userActivation' in nav && nav.userActivation.hasBeenActive);
}

export function mountVideoPlayer(
    mount: HTMLElement,
    size: number,
    createStream: () => SeekableReadableStream,
    onFailure: () => void,
    duration?: number
) {
    const options = sandboxedLibraryOptions('videoPlayer');
    const frame = createSandbox<PlayerApi>({ ...options, mount, csp: { ...options.csp, allowBlobMedia: true } });
    const channel = new MessageChannel();
    let disposed = false;
    const fail = () => {
        if (!disposed) {
            // TODO: Count sandbox fallbacks here without recording file details or parser errors.
            dispose();
            onFailure();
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
        fail
    );
    void frame
        .mountPlayer(channel.port2, size, duration, !document.hidden, shouldMuteAutoplay(navigator))
        .then((result) => {
            if (!z.strictObject({ ok: z.literal(true), value: z.literal(true) }).safeParse(result).success) {
                fail();
            }
        })
        .catch(fail);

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
