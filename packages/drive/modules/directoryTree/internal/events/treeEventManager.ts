import { getNodeEntity } from '../../../../legacy/sdkUtils/getNodeEntity';
import { BusDriverEventName, getBusDriver } from '../../../../modules/busDriver';
import { NodeType, getDrive } from '../../../../sdk';
import { getDeviceName, getNodeName } from '../../../nodes';
import {
    DEVICES_ROOT_ID,
    SHARED_WITH_ME_ROOT_ID,
    getDeviceTreeEventScopeId,
    getNodeUidFromTreeItemId,
    makeTreeItemId,
} from '../helpers';
import { DirectoryTreeRootType } from '../types';
import type { DirectoryTreeStore, TreeStoreItem } from '../types';
import { iterateSharedWithMeNodes } from './iterateSharedWithMeNodes';

export type Section = 'myFiles' | 'devices' | 'sharedWithMe';

export class TreeEventManager {
    private store: DirectoryTreeStore;
    private context: string;
    private onlyFolders: boolean;

    private expandedSections: Set<Section> = new Set();

    // Only My files is polled for the tree. Folders shared with the user are
    // not polled: they reload their children when expanded again. Core events
    // (REFRESH_SHARED_WITH_ME) only report changes to the Shared with me list.
    private needsMyFilesEvents = false;
    // A tree started from a node outside My files (a folder shared with the
    // user) has nothing of My files to follow.
    private isRootedOutsideMyFiles = false;
    private isSubscribedToMyFilesEvents = false;
    private unsubBusDriver: (() => void) | null = null;

    constructor(store: DirectoryTreeStore, context: string, onlyFolders = false) {
        this.store = store;
        this.context = context;
        this.onlyFolders = onlyFolders;
        this.startListener();
    }

    setRootedOutsideMyFiles(isRootedOutsideMyFiles: boolean) {
        this.isRootedOutsideMyFiles = isRootedOutsideMyFiles;
    }

    syncSubscriptions() {
        const { expandedTreeIds: allExpanded, items: freshItems } = this.store.getState();
        const sections: Section[] = [];
        let needsMyFilesEvents = false;

        for (const [treeId, isExpanded] of allExpanded) {
            const nodeUid = getNodeUidFromTreeItemId(treeId);
            if (!isExpanded || !nodeUid) {
                continue;
            }
            const storeItem = freshItems.get(nodeUid);
            if (!storeItem) {
                continue;
            }
            if (storeItem.type === DirectoryTreeRootType.FilesRoot) {
                sections.push('myFiles');
                needsMyFilesEvents = true;
            } else if (storeItem.type === DirectoryTreeRootType.DevicesRoot) {
                sections.push('devices');
                needsMyFilesEvents = true;
            } else if (storeItem.type === DirectoryTreeRootType.SharesRoot) {
                sections.push('sharedWithMe');
            } else if (!storeItem.isSharedWithMe && !this.isRootedOutsideMyFiles) {
                needsMyFilesEvents = true;
            }
        }

        this.expandedSections = new Set(sections);
        this.needsMyFilesEvents = needsMyFilesEvents;
        this.reconcile();
    }

    destroy() {
        this.expandedSections = new Set();
        this.needsMyFilesEvents = false;
        if (this.unsubBusDriver) {
            this.unsubBusDriver();
            this.unsubBusDriver = null;
        }
        this.reconcile();
    }

    private reconcile() {
        if (this.needsMyFilesEvents && !this.isSubscribedToMyFilesEvents) {
            void getBusDriver().subscribeSdkEventsMyUpdates(this.context);
            this.isSubscribedToMyFilesEvents = true;
        } else if (!this.needsMyFilesEvents && this.isSubscribedToMyFilesEvents) {
            void getBusDriver().unsubscribeSdkEventsMyUpdates(this.context);
            this.isSubscribedToMyFilesEvents = false;
        }
    }

    // Only nodes that are folders and which parents are expanded should be updated
    private async getUpdatableNode(item: { uid: string; parentUid?: string }) {
        const { items, expandedTreeIds } = this.store.getState();
        const parentTreeId = items.get(item.parentUid ?? '')?.treeItemId ?? '';
        if (!expandedTreeIds.size || !expandedTreeIds.get(parentTreeId)) {
            return null;
        }

        const { node } = getNodeEntity(await getDrive().getNode(item.uid));
        return node.type === NodeType.Folder ? node : null;
    }

    private async ensureDeviceInStore(rootUid: string) {
        const drive = getDrive();
        const { items, addItem } = this.store.getState();
        if (items.has(rootUid) || typeof drive.iterateDevices !== 'function') {
            return;
        }
        for await (const device of drive.iterateDevices()) {
            if (device.rootFolderUid !== rootUid) {
                continue;
            }
            const treeEventScopeId = await getDeviceTreeEventScopeId(drive, rootUid);
            addItem({
                nodeUid: rootUid,
                treeItemId: makeTreeItemId(DEVICES_ROOT_ID, rootUid),
                treeEventScopeId,
                parentUid: DEVICES_ROOT_ID,
                name: getDeviceName(device),
                type: DirectoryTreeRootType.Device,
                expandable: true,
                isSharedWithMe: false,
            });
            break;
        }
    }

    private startListener() {
        // The error is caught at the emit level of BusDriver, that's why we don't have it here for the moment
        this.unsubBusDriver = getBusDriver().subscribe(BusDriverEventName.ALL, async (event) => {
            const { addItem, removeItems, updateItem, items } = this.store.getState();
            switch (event.type) {
                case BusDriverEventName.RENAMED_NODES:
                    for (const { uid, newName } of event.items) {
                        updateItem(uid, { name: newName });
                    }
                    break;

                case BusDriverEventName.TRASHED_NODES:
                case BusDriverEventName.DELETED_NODES:
                    removeItems(event.uids);
                    break;

                case BusDriverEventName.UPDATED_NODES:
                    for (const item of event.items) {
                        if (item.isTrashed) {
                            removeItems([item.uid]);
                        } else {
                            const node = await this.getUpdatableNode(item);
                            if (node) {
                                updateItem(item.uid, {
                                    ...node,
                                    treeItemId: makeTreeItemId(item.parentUid || null, item.uid),
                                });
                            }
                        }
                    }
                    break;

                case BusDriverEventName.MOVED_NODES:
                    for (const item of event.items) {
                        if (items.has(item.uid)) {
                            updateItem(item.uid, {
                                parentUid: item.parentUid,
                                treeItemId: makeTreeItemId(item.parentUid || null, item.uid),
                            });
                        } else {
                            const node = await this.getUpdatableNode(item);
                            if (node) {
                                const isSharedWithMe = items.get(item.parentUid ?? '')?.isSharedWithMe ?? false;
                                addItem({
                                    nodeUid: node.uid,
                                    treeItemId: makeTreeItemId(node.parentUid ?? null, node.uid),
                                    parentUid: node.parentUid ?? null,
                                    treeEventScopeId: node.treeEventScopeId,
                                    name: node.name,
                                    type: NodeType.Folder,
                                    expandable: true,
                                    isSharedWithMe: isSharedWithMe,
                                });
                            }
                        }
                    }
                    break;

                case BusDriverEventName.CREATED_NODES:
                case BusDriverEventName.RESTORED_NODES:
                    for (const item of event.items) {
                        // Complex logic just to know if this node is the root of a new shared folder
                        // currently we don't have a better way of knowing
                        // TODO: one improvement would be if events had rootScopeId
                        let isSharedWithMe = true;
                        if (!item.parentUid) {
                            const rootNode = await getDrive().getMyFilesRootFolder();
                            if (item.uid === rootNode.uid) {
                                // This is myfiles root
                                isSharedWithMe = false;
                            } else {
                                const node = await getDrive().getNode(item.uid);
                                if (node.treeEventScopeId === rootNode.treeEventScopeId) {
                                    // This is a device root
                                    isSharedWithMe = false;
                                }
                            }
                        } else {
                            // If it's not a root node we can simply check if the parent is a shared folder
                            isSharedWithMe = items.get(item.parentUid)?.isSharedWithMe ?? false;
                        }

                        if (this.expandedSections.has('devices') && !isSharedWithMe) {
                            await this.ensureDeviceInStore(item.uid);
                        }

                        // Add as a new folder node (myFiles or folder scope sections)
                        const node = await this.getUpdatableNode(item);
                        if (node) {
                            addItem({
                                nodeUid: node.uid,
                                treeItemId: makeTreeItemId(node.parentUid || null, node.uid),
                                parentUid: node.parentUid || null,
                                treeEventScopeId: node.treeEventScopeId,
                                name: node.name,
                                type: NodeType.Folder,
                                expandable: true,
                                isSharedWithMe: isSharedWithMe,
                            });
                        }
                    }
                    break;

                case BusDriverEventName.RENAMED_DEVICES:
                    if (this.expandedSections.has('devices')) {
                        for (const { deviceUid, newName } of event.items) {
                            updateItem(deviceUid, { name: newName });
                        }
                    }
                    break;

                case BusDriverEventName.REMOVED_DEVICES:
                    if (this.expandedSections.has('devices')) {
                        removeItems(event.deviceUids);
                    }
                    break;

                case BusDriverEventName.REFRESH_SHARED_WITH_ME:
                    if (this.expandedSections.has('sharedWithMe')) {
                        const newShared = (await iterateSharedWithMeNodes())
                            .filter(({ node: { type } }) => !this.onlyFolders || type === NodeType.Folder)
                            .map(({ node }) => ({
                                nodeUid: node.uid,
                                name: getNodeName(node),
                                type: node.type,
                            }));
                        const currentShared = this.store.getState().getItemsByParentUid(SHARED_WITH_ME_ROOT_ID);
                        this.sharedRootsReconciliation(currentShared, newShared);
                    }
                    break;
            }
        });
    }

    private sharedRootsReconciliation(
        currentShared: TreeStoreItem[],
        newShared: Pick<TreeStoreItem, 'nodeUid' | 'name' | 'type'>[]
    ) {
        const { addItem, removeItems, updateItem } = this.store.getState();

        const newByUid = new Map(newShared.map((item) => [item.nodeUid, item]));
        const currentByUid = new Map(currentShared.map((item) => [item.nodeUid, item]));

        removeItems(Array.from(currentByUid.keys()).filter((uid) => !newByUid.has(uid)));

        for (const [uid, newItem] of newByUid) {
            const existing = currentByUid.get(uid);
            if (!existing) {
                addItem({
                    nodeUid: uid,
                    treeItemId: makeTreeItemId(SHARED_WITH_ME_ROOT_ID, uid),
                    parentUid: SHARED_WITH_ME_ROOT_ID,
                    name: newItem.name,
                    type: newItem.type,
                    expandable: newItem.type === NodeType.Folder,
                    isSharedWithMe: true,
                });
            } else if (existing.name !== newItem.name) {
                updateItem(uid, { name: newItem.name });
            }
        }
    }
}
