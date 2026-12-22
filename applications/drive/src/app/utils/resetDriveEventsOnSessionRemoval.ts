import { getBusDriver } from '@proton/drive/modules/busDriver';
import type { PersistedSession } from '@proton/shared/lib/authentication/SessionInterface';

/**
 * Session removal listener stopping the Drive events of this tab when its own
 * session is removed (logout). Sessions of other accounts can be removed while
 * this one stays logged in, e.g. when stale sessions are cleaned up.
 */
export const resetDriveEventsOnSessionRemoval =
    (getCurrentUID: () => string | undefined) => async (removedSession: Pick<PersistedSession, 'UID'>) => {
        if (removedSession.UID === getCurrentUID()) {
            getBusDriver().resetEvents();
        }
    };
