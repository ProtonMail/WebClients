import { expect, it } from 'vitest';

import { createSandboxIframe } from './index';

it.each([
    { allowBlobMedia: true, fullscreenEnabled: true },
    { allowBlobMedia: false, fullscreenEnabled: false },
])('grants fullscreen to visible media previews only (%j)', async ({ allowBlobMedia, fullscreenEnabled }) => {
    const mount = document.body.appendChild(document.createElement('div'));
    const iframe = createSandboxIframe({
        mount,
        csp: { allowBlobMedia },
        sandboxed: {
            kind: 'inline',
            code: "parent.postMessage({ fullscreen: document.fullscreenEnabled, origin: self.origin }, '*');",
        },
    });
    const listener = new AbortController();
    const reported = Promise.withResolvers<unknown>();
    window.addEventListener(
        'message',
        (event: MessageEvent<unknown>) => {
            if (event.source === iframe.contentWindow) {
                reported.resolve(event.data);
            }
        },
        { signal: listener.signal }
    );
    try {
        mount.append(iframe);
        await expect(reported.promise).resolves.toEqual({ fullscreen: fullscreenEnabled, origin: 'null' });
    } finally {
        listener.abort();
        mount.remove();
    }
});
