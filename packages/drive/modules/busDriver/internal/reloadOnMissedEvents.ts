import { handleSdkError } from '../../../legacy/errorHandling';
import type { getBusDriver } from './BusDriver';
import { BusDriverEventName } from './BusDriverTypes';

type ReloadOnMissedEventsOptions = {
    // Whether what reloads shows the scope.
    isShownScope: (treeEventScopeId: string) => boolean;
    // Reloads what is shown of the scope. It is not awaited. A failure is
    // reported here, without a notification (aborts are ignored): a reload in
    // the background must not show errors to the user.
    reload: (treeEventScopeId: string, signal: AbortSignal) => Promise<void>;
    // A reload aborts the previous one of the same scope (default), or of any
    // scope when each reload reloads everything shown, whatever the scope.
    abortPrevious?: 'sameScope' | 'anyScope';
};

/**
 * Reloads a view when events of a scope it shows were missed (`REFRESH_TREE`).
 * The reload runs outside the listener, so the event is not held up by it.
 * Returns the unsubscribe function, which also aborts the reloads in progress.
 */
export const reloadOnMissedEvents = (
    busDriver: Pick<ReturnType<typeof getBusDriver>, 'subscribe'>,
    { isShownScope, reload, abortPrevious = 'sameScope' }: ReloadOnMissedEventsOptions
) => {
    const abortControllers = new Map<string, AbortController>();
    const unsubscribe = busDriver.subscribe(BusDriverEventName.REFRESH_TREE, async ({ treeEventScopeId }) => {
        if (!isShownScope(treeEventScopeId)) {
            return;
        }
        const key = abortPrevious === 'sameScope' ? treeEventScopeId : '';
        abortControllers.get(key)?.abort();
        const abortController = new AbortController();
        abortControllers.set(key, abortController);
        void reload(treeEventScopeId, abortController.signal)
            .catch((error) => handleSdkError(error, { showNotification: false }))
            .finally(() => {
                if (abortControllers.get(key) === abortController) {
                    abortControllers.delete(key);
                }
            });
    });
    return () => {
        unsubscribe();
        abortControllers.forEach((abortController) => abortController.abort());
    };
};
