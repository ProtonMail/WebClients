import type { Result } from '../../sdk';
import { preparePreviewRoot } from '../sandbox/sandboxed';
import { createMediabunnyDriver } from './mediabunnyDriver';
import { mountPlayback } from './mountPlayback';
import { createFileReader } from './readFile';

export function createPlayerApi() {
    // Each iframe serves one file. Play, pause and seek all reuse the mounted player.
    let started = false;
    async function mountPlayer(
        port: MessagePort,
        size: number,
        duration: number | undefined,
        autoplay: boolean,
        muted: boolean
    ): Promise<Result<true, 'playback-failed'>> {
        if (started) {
            port.close();
            return { ok: false, error: 'playback-failed' };
        }
        started = true;
        try {
            const driver = createMediabunnyDriver(createFileReader(port, size), size, duration);
            const dispose = mountPlayback(preparePreviewRoot(), driver, autoplay, muted, () =>
                port.postMessage('playback-failed')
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
        } catch {
            port.close();
            return { ok: false, error: 'playback-failed' };
        }
    }
    return { mountPlayer };
}
