import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import type { BusDriverClient } from '@proton/drive/modules/busDriver';
import { BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import { getFormattedNodeLocation } from '@proton/drive/modules/nodes';
import { getDrive, getDriveForPhotos } from '@proton/drive/sdk';

import { createIntervalBuffer } from '../../utils/createIntervalBuffer';
import { getSignatureIssues } from '../../utils/sdk/getSignatureIssues';
import { getRootNode } from '../../utils/sdk/mapNodeToLegacyItem';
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

// Trash lists only the user's own nodes, from My files and Photos. Other
// scopes, such as folders shared with the user and expanded in the sidebar
// tree, also send UPDATED_NODES when their owner trashes a node.
// A root that fails to load is reported and matches nothing: the other one
// still does.
const isInOwnScope = async (treeEventScopeId: string) => {
    const roots = await Promise.allSettled([
        getDrive().getMyFilesRootFolder(),
        getDriveForPhotos().getMyPhotosRootFolder(),
    ]);
    let isOwn = false;
    for (const root of roots) {
        if (root.status === 'rejected') {
            handleSdkError(root.reason, { showNotification: false, fallbackMessage: 'Unhandled Error' });
        } else if (root.value.treeEventScopeId === treeEventScopeId) {
            isOwn = true;
        }
    }
    return isOwn;
};

export const subscribeToTrashEvents = () => {
    const eventManager = getBusDriver();
    // Events come one node at a time: writing each node on its own makes React
    // throw "Maximum update depth exceeded" when many arrive together.
    const addedItems = createIntervalBuffer<TrashItem>((items) => useTrashStore.getState().setItems(items), 30);
    const removeItem = (uid: string) => {
        // A waiting item must not come back after its removal.
        addedItems.drain();
        useTrashStore.getState().removeItem(uid);
    };
    void eventManager.subscribePhotosEventsMyUpdates('trashPhotos');
    const unsubscribeFromEvents = eventManager.subscribe(BusDriverEventName.ALL, async (event, client) => {
        const store = useTrashStore.getState();
        trashLogDebug('trash event', { type: event.type });
        switch (event.type) {
            case BusDriverEventName.RESTORED_NODES:
                for (const item of event.items) {
                    removeItem(item.uid);
                }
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
                        removeItem(item.uid);
                    } else if (item.isTrashed === true && !store.getItem(item.uid)) {
                        const { rawNode, node, location, rootNode, haveSignatureIssues } = await getNode(
                            item.uid,
                            client
                        );
                        // Still trashed once loaded: it may have been restored meanwhile.
                        if (rawNode && node && rawNode.trashTime && (await isInOwnScope(rawNode.treeEventScopeId))) {
                            addedItems.push(createTrashItem(rawNode, node, location, rootNode, haveSignatureIssues));
                        }
                    }
                }
                break;
            case BusDriverEventName.DELETED_NODES:
                for (const uid of event.uids) {
                    removeItem(uid);
                }
                break;
        }
    });

    return () => {
        unsubscribeFromEvents();
        addedItems.drain();
        void getBusDriver().unsubscribePhotosEventsMyUpdates('trashPhotos');
    };
};
