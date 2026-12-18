import type { VideoControlLabels } from '@proton/file-preview/createVideoControls';

import type { Result } from '../../sdk';
import { preparePreviewRoot } from '../sandbox/sandboxed';
import { createMediabunnyDriver } from './mediabunnyDriver';
import { mountPlayback } from './mountPlayback';
import { classifyPlaybackError, type PlaybackErrorCode } from './playbackError';
import { createFileReader } from './readFile';

export function createPlayerApi() {
    // Each iframe serves one file. Play, pause and seek all reuse the mounted player.
    let started = false;
    async function mountPlayer(
        port: MessagePort,
        size: number,
        duration: number | undefined,
        autoplay: boolean,
        muted: boolean,
        labels: VideoControlLabels
    ): Promise<Result<true, PlaybackErrorCode>> {
        if (started) {
            port.close();
            return { ok: false, error: 'duplicate_mount' };
        }
        started = true;
        try {
            const driver = createMediabunnyDriver(createFileReader(port, size), size, duration);
            const dispose = mountPlayback(
                preparePreviewRoot(),
                driver,
                autoplay,
                muted,
                (error, phase) => port.postMessage({ error, phase }),
                labels
            );
            window.addEventListener(
                'pagehide',
                () => {
                    dispose();
                    port.close();
                },
                { once: true }
            );
            return { ok: true, value: true };
        } catch (error) {
            port.close();
            return { ok: false, error: classifyPlaybackError(error, 'startup') };
        }
    }
    return { mountPlayer };
}
