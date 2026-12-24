import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import type { BusDriverClient } from '@proton/drive/modules/busDriver';
import {
    BusDriverEventName,
    getBusDriver,
    reloadAndRemoveNotListed,
    reloadOnMissedEvents,
} from '@proton/drive/modules/busDriver';
import { createIntervalBuffer } from '@proton/drive/modules/intervalBuffer';
import { getFormattedNodeLocation } from '@proton/drive/modules/nodes';

import { getSignatureIssues } from '../../utils/sdk/getSignatureIssues';
import { getRootNode } from '../../utils/sdk/mapNodeToLegacyItem';
import { loadTrashNodes, loadTrashPhotoNodes } from './loaders/loadTrashNodes';
import { trashLogDebug } from './trashLogger';
import { type TrashItem, createTrashItem, useTrashStore } from './useTrash.store';

const getNode = async (uid: string, client: BusDriverClient) => {
    try {
        const node = await client.getNode(uid);
        const location = await getFormattedNodeLocation(client, node);
        const rootNode = await getRootNode(node, client);
        const { node: normalizedNode } = getNodeEntity(node);
        const haveSignatureIssues = !getSignatureIssues(node).ok;
        return { rawNode: node, node: normalizedNode, location, rootNode, haveSignatureIssues };
    } catch (error) {
        handleSdkError(error, { showNotification: false, fallbackMessage: 'Unhandled Error', extra: { uid } });
    }
    return {};
};

const reloadTrash = (abortSignal: AbortSignal) =>
    reloadAndRemoveNotListed({
        shown: () => useTrashStore.getState().items.keys(),
        load: async () => {
            const [driveUids, photosUids] = await Promise.all([
                loadTrashNodes(abortSignal),
                loadTrashPhotoNodes(abortSignal),
            ]);
            return new Set([...driveUids, ...photosUids]);
        },
        remove: (uids) => useTrashStore.getState().removeItems(uids),
    });

export const subscribeToTrashEvents = () => {
    const eventManager = getBusDriver();
    // One event can carry many nodes, and cached ones may load without a new task
    // in between: writing each on its own chains renders.
    const addedItems = createIntervalBuffer<TrashItem>((items) => useTrashStore.getState().setItems(items));
    const removeItems = (uids: string[]) => {
        // A waiting item must not come back after its removal.
        addedItems.drain();
        useTrashStore.getState().removeItems(uids);
    };
    void eventManager.subscribePhotosEventsMyUpdates('trashPhotos');
    const unsubscribeFromEvents = eventManager.subscribe(BusDriverEventName.ALL, async (event, client) => {
        const store = useTrashStore.getState();
        trashLogDebug('trash event', { type: event.type });
        switch (event.type) {
            case BusDriverEventName.RESTORED_NODES:
                removeItems(event.items.map(({ uid }) => uid));
                break;
            case BusDriverEventName.TRASHED_NODES:
                for (const uid of event.uids) {
                    const { rawNode, node, location, rootNode, haveSignatureIssues } = await getNode(uid, client);
                    if (rawNode && node) {
                        addedItems.push(createTrashItem(rawNode, node, location, rootNode, haveSignatureIssues));
                    }
                }
                break;
            // Trashed or restored elsewhere (other tab, device or client).
            // Events emitted by this tab may not know the trash state.
            case BusDriverEventName.UPDATED_NODES:
                for (const item of event.items) {
                    if (item.isTrashed === false) {
                        removeItems([item.uid]);
                    } else if (item.isTrashed === true && !store.getItem(item.uid)) {
                        const { rawNode, node, location, rootNode, haveSignatureIssues } = await getNode(
                            item.uid,
                            client
                        );
                        // Still trashed once loaded: it may have been restored meanwhile.
                        // Trash lists only the user's own nodes, from My files and Photos.
                        // Other scopes, such as folders shared with the user and expanded
                        // in the sidebar tree, also send UPDATED_NODES when trashed.
                        if (
                            rawNode &&
                            node &&
                            rawNode.trashTime &&
                            getBusDriver().isMyFilesOrPhotosScope(rawNode.treeEventScopeId)
                        ) {
                            addedItems.push(createTrashItem(rawNode, node, location, rootNode, haveSignatureIssues));
                        }
                    }
                }
                break;
            case BusDriverEventName.DELETED_NODES:
                removeItems(event.uids);
                break;
        }
    });

    // Events were missed, items removed meanwhile are unknown. Trash only
    // lists My files and the photos, and reloads both whatever the scope.
    const unsubscribeFromMissedEvents = reloadOnMissedEvents(eventManager, {
        isShownScope: (treeEventScopeId) => getBusDriver().isMyFilesOrPhotosScope(treeEventScopeId),
        reload: (_, abortSignal) => reloadTrash(abortSignal),
        abortPrevious: 'anyScope',
    });

    return () => {
        unsubscribeFromMissedEvents();
        unsubscribeFromEvents();
        addedItems.drain();
        void getBusDriver().unsubscribePhotosEventsMyUpdates('trashPhotos');
    };
};
