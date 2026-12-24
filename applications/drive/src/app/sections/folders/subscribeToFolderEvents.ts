import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { BusDriverEventName, getBusDriver, reloadOnMissedEvents } from '@proton/drive/modules/busDriver';
import { createIntervalBuffer } from '@proton/drive/modules/intervalBuffer';
import { getDrive } from '@proton/drive/sdk';

import { mapNodeToFolderViewItem } from './mapNodeToFolderViewItem';
import type { FolderViewData, FolderViewItem } from './useFolder.store';
import { useFolderStore } from './useFolder.store';

const getFolderViewItemFromUid = async (uid: string, folder: FolderViewData) => {
    try {
        const drive = getDrive();
        const maybeNode = await drive.getNode(uid);
        return await mapNodeToFolderViewItem(maybeNode, folder.shareId, drive);
    } catch (error) {
        handleSdkError(error, { showNotification: false, fallbackMessage: 'Unhandled Error', extra: { uid } });
    }
    return undefined;
};

type SubscribeToFolderEventsOptions = {
    // Reloads the folder when events of its scope were missed.
    onRefreshTree: (folder: FolderViewData, abortSignal: AbortSignal) => Promise<void>;
};

export const subscribeToFolderEvents = (
    treeEventScopeId: string,
    { onRefreshTree }: SubscribeToFolderEventsOptions
) => {
    getBusDriver().subscribeSdkEventsScope(treeEventScopeId, 'folders');

    // Loads are not awaited, so many can end in the same task: writing each
    // node on its own chains renders.
    const addedItems = createIntervalBuffer<{ item: FolderViewItem; folderUid: string }>((added) => {
        const { folder, setItems } = useFolderStore.getState();
        // The user may have opened another folder since.
        const items = added.filter(({ folderUid }) => folderUid === folder?.uid).map(({ item }) => item);
        if (items.length > 0) {
            setItems(items);
        }
    });
    const addItem = async (uid: string, folder: FolderViewData) => {
        const item = await getFolderViewItemFromUid(uid, folder);
        if (item) {
            addedItems.push({ item, folderUid: folder.uid });
        }
    };
    const removeItems = (uids: string[]) => {
        // A waiting item must not come back after its removal.
        addedItems.drain();
        useFolderStore.getState().removeItems(uids);
    };

    const unsubscribeFromEvents = getBusDriver().subscribe(BusDriverEventName.ALL, async (event) => {
        const store = useFolderStore.getState();
        const { folder } = store;

        if (!folder) {
            return;
        }
        switch (event.type) {
            case BusDriverEventName.RENAMED_NODES:
                addedItems.drain();
                for (const item of event.items) {
                    store.updateItem(item.uid, { name: item.newName });
                }
                break;
            case BusDriverEventName.DELETED_NODES:
            case BusDriverEventName.TRASHED_NODES:
                removeItems(event.uids);
                break;
            case BusDriverEventName.RESTORED_NODES:
                for (const item of event.items) {
                    if (item.parentUid === folder.uid) {
                        void addItem(item.uid, folder);
                    } else {
                        removeItems([item.uid]);
                    }
                }
                break;
            case BusDriverEventName.MOVED_NODES:
                for (const item of event.items) {
                    if (item.parentUid !== folder.uid) {
                        removeItems([item.uid]);
                    } else {
                        void addItem(item.uid, folder);
                    }
                }
                break;

            case BusDriverEventName.UPDATED_NODES:
                for (const item of event.items) {
                    if (item.parentUid === folder.uid && !item.isTrashed) {
                        void addItem(item.uid, folder);
                    } else {
                        removeItems([item.uid]);
                    }
                }
                break;
            case BusDriverEventName.CREATED_NODES:
                for (const item of event.items) {
                    if (item.parentUid === folder.uid && !item.isTrashed) {
                        void addItem(item.uid, folder);
                    } else {
                        removeItems([item.uid]);
                    }
                }
                break;
        }
    });

    // Events were missed: the folder reloads and reconciles, keeping what it
    // shows while reloading and if the reload fails.
    const unsubscribeFromMissedEvents = reloadOnMissedEvents(getBusDriver(), {
        isShownScope: (scopeId) => {
            const { folder, treeEventScopeId: folderTreeEventScopeId } = useFolderStore.getState();
            return Boolean(folder) && scopeId === folderTreeEventScopeId;
        },
        reload: async (_, abortSignal) => {
            const { folder } = useFolderStore.getState();
            if (folder) {
                await onRefreshTree(folder, abortSignal);
            }
        },
    });

    return () => {
        unsubscribeFromMissedEvents();
        unsubscribeFromEvents();
        addedItems.drain();
        void getBusDriver().unsubscribeSdkEventsScope(treeEventScopeId, 'folders');
    };
};
