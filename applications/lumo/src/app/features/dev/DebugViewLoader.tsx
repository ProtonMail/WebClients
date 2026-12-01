import { Suspense, lazy } from 'react';

import { useFlag } from '@proton/unleash/useFlag';

const DebugView = lazy(() => import('./DebugView'));

/** Mounts the debug panel, and fetches its code, only when the `LumoDebugPanel` flag is on. */
export const DebugViewLoader = () => {
    const isDebugPanelEnabled = useFlag('LumoDebugPanel');

    if (!isDebugPanelEnabled) {
        return null;
    }

    return (
        <Suspense fallback={null}>
            <DebugView />
        </Suspense>
    );
};
