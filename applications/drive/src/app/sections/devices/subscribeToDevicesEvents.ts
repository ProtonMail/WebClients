import {
    BusDriverEventName,
    getBusDriver,
    reloadAndRemoveNotListed,
    reloadOnMissedEvents,
} from '@proton/drive/modules/busDriver';

import { loadDevices } from './loaders/loadDevices';
import { useDevicesStore } from './useDevices.store';

const reloadDevices = (abortSignal: AbortSignal) =>
    reloadAndRemoveNotListed({
        shown: () => useDevicesStore.getState().items.keys(),
        load: () => loadDevices(abortSignal),
        remove: (uids) => useDevicesStore.getState().removeItems(uids),
    });

export const subscribeToDevicesEvents = () => {
    const unsubscribeFromEvents = getBusDriver().subscribe(BusDriverEventName.ALL, async (event) => {
        const store = useDevicesStore.getState();

        switch (event.type) {
            case BusDriverEventName.RENAMED_DEVICES:
                for (const item of event.items) {
                    store.updateItem(item.deviceUid, { name: item.newName });
                }
                break;
            case BusDriverEventName.REMOVED_DEVICES:
                store.removeItems(event.deviceUids);
                break;
        }
    });

    // Events were missed, devices removed meanwhile are unknown. Devices are
    // listed from My files.
    const unsubscribeFromMissedEvents = reloadOnMissedEvents(getBusDriver(), {
        isShownScope: (treeEventScopeId) => getBusDriver().isMyFilesScope(treeEventScopeId),
        reload: (_, abortSignal) => reloadDevices(abortSignal),
    });

    return () => {
        unsubscribeFromMissedEvents();
        unsubscribeFromEvents();
    };
};
