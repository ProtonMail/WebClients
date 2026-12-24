import { useEffect, useRef } from 'react';

import type { VideoDiagnostics } from './videoDiagnostics';

export function useVideoDiagnosticsListeners(diagnostics?: VideoDiagnostics) {
    const rootRef = useRef<HTMLDivElement>(null);
    // The fallback video can be replaced several times. Native media events do not bubble.
    useEffect(() => {
        const root = rootRef.current;
        if (!diagnostics || !root) {
            return;
        }
        const controller = new AbortController();
        for (const event of [
            'canplay',
            'playing',
            'pause',
            'waiting',
            'seeking',
            'seeked',
            'ended',
            'error',
        ] as const) {
            root.addEventListener(
                event,
                ({ target }) => {
                    if (target instanceof HTMLVideoElement) {
                        if (event === 'canplay') {
                            diagnostics.nativeMetadata(target);
                        }
                        if (event === 'error') {
                            diagnostics.bufferError(target);
                        } else {
                            diagnostics.observe(event);
                        }
                    }
                },
                { capture: true, signal: controller.signal }
            );
        }
        return () => controller.abort();
    }, [diagnostics]);

    return rootRef;
}
