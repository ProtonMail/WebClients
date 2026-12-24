import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { BusDriverEventName, getBusDriver, reloadOnMissedEvents } from '@proton/drive/modules/busDriver';
import { getFormattedNodeLocation } from '@proton/drive/modules/nodes';
import type { ProtonDriveClient } from '@proton/drive/sdk';

import type { GetSharedByMeStoreState, SharedByMeItem } from './sharedByMe.types';
import { getSharingDetails, mapNodeToSharedByMeItem } from './utils/mapNodeToSharedByMeItem';

type Drive = Pick<ProtonDriveClient, 'getNode' | 'getSharingInfo'>;
const createSharedByMeItemFromNode = async (nodeUid: string, drive: Drive): Promise<SharedByMeItem | null> => {
    try {
        const sharedByMeMaybeNode = await drive.getNode(nodeUid);
        const location = await getFormattedNodeLocation(drive, sharedByMeMaybeNode);
        const shareResult = await drive.getSharingInfo(sharedByMeMaybeNode.uid);
        return mapNodeToSharedByMeItem(sharedByMeMaybeNode, {
            location,
            ...(shareResult ? getSharingDetails(shareResult) : {}),
        });
    } catch (error) {
        handleSdkError(error, { showNotification: false });
        return null;
    }
};

export const subscribeToSharedByMeEvents = (
    getSharedByMeStoreState: GetSharedByMeStoreState,
    { reload }: { reload?: (signal: AbortSignal) => Promise<void> } = {}
) => {
    const eventManager = getBusDriver();

    const createSubscription = eventManager.subscribe(BusDriverEventName.CREATED_NODES, async (event, driveClient) => {
        const store = getSharedByMeStoreState();

        for (const item of event.items) {
            const storeItem = store.getSharedByMeItem(item.uid);
            if (item.isShared && !storeItem && 'getSharingInfo' in driveClient) {
                const sharedByMeItem = await createSharedByMeItemFromNode(item.uid, driveClient);
                if (sharedByMeItem) {
                    store.setSharedByMeItem(sharedByMeItem);
                }
            }
        }
    });

    const updateSubscription = eventManager.subscribe(BusDriverEventName.UPDATED_NODES, async (event, driveClient) => {
        const store = getSharedByMeStoreState();

        for (const item of event.items) {
            const storeItem = store.getSharedByMeItem(item.uid);
            if (item.isShared === false && storeItem) {
                store.removeSharedByMeItems([item.uid]);
            } else if (item.isShared && 'getSharingInfo' in driveClient) {
                const sharedByMeItem = await createSharedByMeItemFromNode(item.uid, driveClient);
                if (sharedByMeItem) {
                    store.setSharedByMeItem(sharedByMeItem);
                }
            }
        }
    });

    const deleteSubscription = eventManager.subscribe(BusDriverEventName.DELETED_NODES, async (event) => {
        getSharedByMeStoreState().removeSharedByMeItems(event.uids);
    });

    // Events were missed. Loading removes the items not listed anymore, so a
    // reload is a full reconcile. Only My files and the photos are listed, and
    // both reload whatever the scope.
    const refreshTreeSubscription = reload
        ? reloadOnMissedEvents(eventManager, {
              isShownScope: (treeEventScopeId) => eventManager.isMyFilesOrPhotosScope(treeEventScopeId),
              reload: (_, abortSignal) => reload(abortSignal),
              abortPrevious: 'anyScope',
          })
        : () => {};

    return () => {
        createSubscription();
        updateSubscription();
        deleteSubscription();
        refreshTreeSubscription();
    };
};
