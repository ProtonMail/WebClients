import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import { getDrive } from '@proton/drive/sdk';

import { createIntervalBuffer } from '../../utils/createIntervalBuffer';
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

export const subscribeToFolderEvents = (treeEventScopeId: string) => {
    getBusDriver().subscribeSdkEventsScope(treeEventScopeId, 'folders');

    // Events come one node at a time: writing each node on its own makes React
    // throw "Maximum update depth exceeded" when many arrive together.
    const addedItems = createIntervalBuffer<{ item: FolderViewItem; folderUid: string }>((added) => {
        const { folder, setItems } = useFolderStore.getState();
        // The user may have opened another folder since.
        const items = added.filter(({ folderUid }) => folderUid === folder?.uid).map(({ item }) => item);
        if (items.length > 0) {
            setItems(items);
        }
    }, 30);
    const addItem = async (uid: string, folder: FolderViewData) => {
        const item = await getFolderViewItemFromUid(uid, folder);
        if (item) {
            addedItems.push({ item, folderUid: folder.uid });
        }
    };
    const removeItem = (uid: string) => {
        // A waiting item must not come back after its removal.
        addedItems.drain();
        useFolderStore.getState().removeItem(uid);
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
            case BusDriverEventName.TRASHED_NODES:
                for (const uid of event.uids) {
                    removeItem(uid);
                }
                break;
            case BusDriverEventName.RESTORED_NODES:
                for (const item of event.items) {
                    if (item.parentUid === folder.uid) {
                        void addItem(item.uid, folder);
                    } else {
                        removeItem(item.uid);
                    }
                }
                break;
            case BusDriverEventName.MOVED_NODES:
                for (const item of event.items) {
                    if (item.parentUid !== folder.uid) {
                        removeItem(item.uid);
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
                        removeItem(item.uid);
                    }
                }
                break;
            case BusDriverEventName.CREATED_NODES:
                for (const item of event.items) {
                    if (item.parentUid === folder.uid && !item.isTrashed) {
                        void addItem(item.uid, folder);
                    } else {
                        removeItem(item.uid);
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
        void getBusDriver().unsubscribeSdkEventsScope(treeEventScopeId, 'folders');
    };
};
