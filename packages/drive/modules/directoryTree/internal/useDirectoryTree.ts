import { useCallback, useEffect, useRef } from 'react';

import { c } from 'ttag';
import { useShallow } from 'zustand/react/shallow';

import runInQueue from '@proton/shared/lib/helpers/runInQueue';
import noop from '@proton/utils/noop';

import { handleSdkError, sendErrorReport } from '../../../legacy/errorHandling';
import { MemberRole, NodeType, useDrive } from '../../../sdk';
import { getBusDriver, reloadOnMissedEvents, removeNotListed } from '../../busDriver';
import { createIntervalBuffer } from '../../intervalBuffer';
import { getDeviceName, getNodeName, iterateNodesFromUidsGenerator } from '../../nodes';
import { directoryTreeStoreFactory } from './directoryTreeStoreFactory';
import { iterateSharedWithMeNodes } from './events/iterateSharedWithMeNodes';
import { TreeEventManager } from './events/treeEventManager';
import {
    DEVICES_ROOT_ID,
    SHARED_WITH_ME_ROOT_ID,
    findEffectiveRole,
    getDeviceTreeEventScopeId,
    getFoldersToReloadByDepth,
    getNodeUidFromTreeItemId,
    makeTreeItemId,
} from './helpers';
import { toTree } from './toTree';
import type { DirectoryTreeStore, TreeStoreItem } from './types';
import { DirectoryTreeRootType } from './types';

// Folders of one tree level reloaded at the same time after missed events.
const MAX_PARALLEL_FOLDER_RELOADS = 4;

/**
 * Removes nodes and everything loaded under them, in one store write. A node
 * shared with the user directly is also listed in "Shared with me", which
 * stores it once: it moves back there with its subtree. That section removes
 * it if it was unshared.
 */
function removeSubtrees(useDirectoryTreeStore: DirectoryTreeStore, nodeUids: readonly string[]) {
    const { items, removeItems, updateItem } = useDirectoryTreeStore.getState();
    const childUidsByParent = new Map<string | null, string[]>();
    for (const item of items.values()) {
        const childUids = childUidsByParent.get(item.parentUid) ?? [];
        childUids.push(item.nodeUid);
        childUidsByParent.set(item.parentUid, childUids);
    }
    const removedUids: string[] = [];
    const collect = (nodeUid: string) => {
        const item = items.get(nodeUid);
        if (!item) {
            return;
        }
        if (item.isSharedWithMe) {
            updateItem(nodeUid, {
                parentUid: SHARED_WITH_ME_ROOT_ID,
                treeItemId: makeTreeItemId(SHARED_WITH_ME_ROOT_ID, nodeUid),
            });
            return;
        }
        childUidsByParent.get(nodeUid)?.forEach(collect);
        removedUids.push(nodeUid);
    };
    nodeUids.forEach(collect);
    removeItems(removedUids);
}

interface DirectoryTreeOptions {
    onlyFolders?: boolean;
    loadPermissions?: boolean;
    treeRootsStrategy?: TreeRootsStrategy;
    hideSharedWithMe?: boolean;
}

type TreeRootsStrategy =
    // Show all root sections: My Files, Computers, and Shared with me
    | { type: 'ALL_ROOTS' }
    // Start the tree from a specific node (e.g. a subfolder)
    | { type: 'FROM_NODE'; rootNodeUid: string };

function useDirectoryTree(
    useDirectoryTreeStore: DirectoryTreeStore,
    eventManager: TreeEventManager,
    options?: DirectoryTreeOptions
) {
    const { drive } = useDrive();

    const { items, addItem, addItems, expandedTreeIds, changeExpanded, updateItem } = useDirectoryTreeStore(
        useShallow((state) => ({
            items: state.items,
            addItem: state.addItem,
            addItems: state.addItems,
            expandedTreeIds: state.expandedTreeIds,
            changeExpanded: state.setExpanded,
            updateItem: state.updateItem,
        }))
    );

    const addNode = useCallback(
        async (nodeUid: string, parentFolderUid: string, name: string) => {
            const node = await drive.getNode(nodeUid);

            const { type, deprecatedShareId } = node;

            const highestEffectiveRole = options?.loadPermissions ? await findEffectiveRole(drive, node) : undefined;

            addItem({
                nodeUid,
                treeItemId: makeTreeItemId(parentFolderUid, nodeUid),
                name,
                type,
                parentUid: parentFolderUid,
                expandable: type === NodeType.Folder,
                isSharedWithMe: false,
                highestEffectiveRole,
                deprecatedShareId,
            });
        },
        [addItem, drive, options?.loadPermissions]
    );

    const loadDevices = useCallback(
        async (abortSignal: AbortSignal) => {
            const batch = createIntervalBuffer<TreeStoreItem>(addItems, abortSignal);
            try {
                for await (const device of drive.iterateDevices(abortSignal)) {
                    const treeEventScopeId = await getDeviceTreeEventScopeId(drive, device.rootFolderUid);
                    batch.push({
                        nodeUid: device.rootFolderUid,
                        treeItemId: makeTreeItemId(DEVICES_ROOT_ID, device.rootFolderUid),
                        treeEventScopeId,
                        parentUid: DEVICES_ROOT_ID,
                        name: getDeviceName(device),
                        type: DirectoryTreeRootType.Device,
                        expandable: true,
                        isSharedWithMe: false,
                        deprecatedShareId: device.shareId,
                    });
                }
            } catch (error) {
                handleSdkError(error, { fallbackMessage: 'Failed to load devices' });
                throw error;
            } finally {
                batch.drain();
            }
        },
        [addItems, drive]
    );

    const loadSharedWithMe = useCallback(
        async (abortSignal: AbortSignal) => {
            const batch = createIntervalBuffer<TreeStoreItem>(addItems, abortSignal);
            try {
                for (const { node } of await iterateSharedWithMeNodes(abortSignal)) {
                    const { uid, type, treeEventScopeId, deprecatedShareId } = node;
                    const name = getNodeName(node);

                    if (options?.onlyFolders && type !== NodeType.Folder) {
                        continue;
                    }

                    const highestEffectiveRole = options?.loadPermissions
                        ? await findEffectiveRole(drive, node)
                        : undefined;
                    batch.push({
                        nodeUid: uid,
                        treeItemId: makeTreeItemId(SHARED_WITH_ME_ROOT_ID, uid),
                        parentUid: SHARED_WITH_ME_ROOT_ID,
                        name,
                        type,
                        expandable: type === NodeType.Folder,
                        isSharedWithMe: true,
                        highestEffectiveRole,
                        treeEventScopeId,
                        deprecatedShareId,
                    });
                }
            } finally {
                batch.drain();
            }
        },
        [drive, options?.onlyFolders, options?.loadPermissions, addItems]
    );

    const loadChildren = useCallback(
        async (
            parentUid: string,
            abortSignal: AbortSignal,
            // Background reloads fail silently: the error is only reported.
            { showNotification = true }: { showNotification?: boolean } = {}
        ) => {
            const maybeItem = useDirectoryTreeStore.getState().items.get(parentUid);
            if (!maybeItem) {
                const error = new Error(c('Error').t`Failed to expand folder`);
                sendErrorReport(error, { extra: { message: 'Loading children of non-existent directory tree item' } });
                throw error;
            }
            if (maybeItem.expandable === false) {
                const error = new Error(c('Error').t`Failed to expand folder`);
                sendErrorReport(error, { extra: { message: 'Loading children of non-existent directory tree item' } });
                throw error;
            }

            if (parentUid === DEVICES_ROOT_ID) {
                await loadDevices(abortSignal);
                // Dropped items would make the parent look empty, which hides its arrow.
                if (abortSignal.aborted) {
                    return;
                }
                const hasChildren = useDirectoryTreeStore.getState().getItemsByParentUid(parentUid).length > 0;
                updateItem(parentUid, { hasLoadedChildren: true, hasChildren });
                return;
            }

            if (parentUid === SHARED_WITH_ME_ROOT_ID) {
                await loadSharedWithMe(abortSignal);
                // Dropped items would make the parent look empty, which hides its arrow.
                if (abortSignal.aborted) {
                    return;
                }
                const hasChildren = useDirectoryTreeStore.getState().getItemsByParentUid(parentUid).length > 0;
                updateItem(parentUid, { hasLoadedChildren: true, hasChildren });
                return;
            }

            // Cached nodes resolve without a pause: adding them one by one chains renders until React throws.
            const batch = createIntervalBuffer<Omit<TreeStoreItem, 'isSharedWithMe'>>((children) => {
                const { items: currentItems } = useDirectoryTreeStore.getState();
                addItems(
                    children.map((child) => ({
                        ...child,
                        // We need to preserve value between item displayed in the root of shares and deeply nested child that is also shared.
                        isSharedWithMe: currentItems.get(child.nodeUid)?.isSharedWithMe ?? false,
                    }))
                );
            }, abortSignal);
            try {
                const childUidsBeforeLoad = useDirectoryTreeStore
                    .getState()
                    .getItemsByParentUid(parentUid)
                    .map((child) => child.nodeUid);
                const loadedUids = new Set<string>();
                const iterateOptions = options?.onlyFolders ? { type: NodeType.Folder } : undefined;
                const childUidsIterator = drive.iterateFolderChildrenNodeUids(parentUid, iterateOptions, abortSignal);
                for await (const node of iterateNodesFromUidsGenerator(childUidsIterator, drive, {
                    signal: abortSignal,
                })) {
                    const { uid, type, treeEventScopeId, deprecatedShareId } = node;
                    loadedUids.add(uid);
                    const name = getNodeName(node);
                    const highestEffectiveRole = options?.loadPermissions
                        ? await findEffectiveRole(drive, node)
                        : undefined;
                    batch.push({
                        nodeUid: uid,
                        parentUid,
                        treeItemId: makeTreeItemId(parentUid, uid),
                        treeEventScopeId,
                        name,
                        type,
                        expandable: type === NodeType.Folder,
                        highestEffectiveRole,
                        deprecatedShareId,
                    });
                }
                // Children loaded before but not listed anymore were removed
                // meanwhile (e.g. while events were missed). Children added
                // during the listing are kept, and so are children moved to
                // another folder meanwhile.
                removeNotListed({
                    before: childUidsBeforeLoad,
                    listed: loadedUids,
                    remove: (uids) => removeSubtrees(useDirectoryTreeStore, uids),
                    shouldRemove: (uid) => useDirectoryTreeStore.getState().items.get(uid)?.parentUid === parentUid,
                });
            } catch (error) {
                handleSdkError(error, {
                    fallbackMessage: 'Failed to expand folder',
                    extra: { uid: parentUid },
                    showNotification,
                });
                throw error;
            } finally {
                batch.drain();
                if (!abortSignal.aborted) {
                    const hasChildren = useDirectoryTreeStore.getState().getItemsByParentUid(parentUid).length > 0;
                    updateItem(parentUid, { hasLoadedChildren: true, hasChildren });
                }
            }
        },
        [
            useDirectoryTreeStore,
            loadDevices,
            loadSharedWithMe,
            options?.onlyFolders,
            options?.loadPermissions,
            drive,
            addItems,
            updateItem,
        ]
    );

    const expandAbortControllers = useRef(new Map<string, AbortController>());
    const toggleExpand = useCallback(
        async (treeItemId: string) => {
            const shouldExpand = !expandedTreeIds.get(treeItemId);
            const uid = getNodeUidFromTreeItemId(treeItemId);
            if (!uid) {
                return;
            }

            if (shouldExpand) {
                changeExpanded(treeItemId, true);
                eventManager.syncSubscriptions();
                const controller = new AbortController();
                expandAbortControllers.current.set(treeItemId, controller);
                try {
                    await loadChildren(uid, controller.signal);
                } catch (error) {
                    sendErrorReport(error);
                }
            } else {
                // Cancel ongoing work when collapsing
                expandAbortControllers.current.get(treeItemId)?.abort();
                expandAbortControllers.current.delete(treeItemId);
                changeExpanded(treeItemId, false);
                eventManager.syncSubscriptions();
            }
        },
        [changeExpanded, expandedTreeIds, loadChildren, eventManager]
    );
    // Events of the scope were missed: reload every expanded folder of it.
    // Parents reload first: a folder removed meanwhile is then dropped by its
    // parent's reload, with its subtree, instead of failing to load.
    // A new refresh of a scope aborts the one of the same scope still running.
    useEffect(() => {
        const getLevels = (treeEventScopeId: string) => {
            const { items, expandedTreeIds } = useDirectoryTreeStore.getState();
            return getFoldersToReloadByDepth(items, expandedTreeIds, treeEventScopeId);
        };
        return reloadOnMissedEvents(getBusDriver(), {
            isShownScope: (treeEventScopeId) => getLevels(treeEventScopeId).length > 0,
            reload: async (treeEventScopeId, signal) => {
                for (const level of getLevels(treeEventScopeId)) {
                    await runInQueue(
                        level.map((nodeUid) => async () => {
                            if (signal.aborted || !useDirectoryTreeStore.getState().items.has(nodeUid)) {
                                return;
                            }
                            // Already reported by loadChildren.
                            await loadChildren(nodeUid, signal, { showNotification: false }).catch(noop);
                        }),
                        MAX_PARALLEL_FOLDER_RELOADS
                    );
                    if (signal.aborted) {
                        return;
                    }
                }
            },
        });
    }, [loadChildren, useDirectoryTreeStore]);

    // Stop ongoing work and unregister when closing modal
    useEffect(() => {
        const controllers = expandAbortControllers.current;
        return () => {
            controllers.forEach((controller) => {
                controller.abort();
            });
            eventManager.destroy();
        };
        // eventManager is stable (created once per tree in directoryTreeFactory)
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const initializeFromNode = useCallback(
        async (rootNodeUid: string, myFilesRoot: { uid: string; treeEventScopeId: string }) => {
            const myFilesRootUid = myFilesRoot.uid;
            try {
                const node = await drive.getNode(rootNodeUid);
                const { uid, type, treeEventScopeId } = node;
                eventManager.setRootedOutsideMyFiles(treeEventScopeId !== myFilesRoot.treeEventScopeId);
                const nodeRootTreeItemId = makeTreeItemId(null, uid);
                addItem({
                    nodeUid: uid,
                    treeItemId: nodeRootTreeItemId,
                    treeEventScopeId,
                    parentUid: null,
                    name: uid === myFilesRootUid ? c('Title').t`My files` : getNodeName(node),
                    type,
                    expandable: type === NodeType.Folder,
                    isSharedWithMe: false,
                });

                // Expand the first level of the root node.
                // Note that we can't use the toggleExpand without creating infinite
                // rendering loops.
                const controller = new AbortController();
                expandAbortControllers.current.set(nodeRootTreeItemId, controller);
                changeExpanded(nodeRootTreeItemId, true);
                eventManager.syncSubscriptions();
                void loadChildren(uid, controller.signal);
            } catch (error) {
                handleSdkError(error);
                throw error;
            }
        },
        [drive, addItem, loadChildren, changeExpanded, eventManager]
    );

    const initializeAllRoots = useCallback(
        (myFilesRoot: { uid: string; treeEventScopeId: string }) => {
            const myFilesRootTreeItemId = makeTreeItemId(null, myFilesRoot.uid);
            addItem({
                nodeUid: myFilesRoot.uid,
                treeItemId: myFilesRootTreeItemId,
                treeEventScopeId: myFilesRoot.treeEventScopeId,
                parentUid: null,
                name: c('Title').t`My files`,
                type: DirectoryTreeRootType.FilesRoot,
                expandable: true,
                isSharedWithMe: false,
                highestEffectiveRole: MemberRole.Admin,
            });

            // Devices
            addItem({
                nodeUid: DEVICES_ROOT_ID,
                treeItemId: makeTreeItemId(null, DEVICES_ROOT_ID),
                parentUid: null,
                name: c('Title').t`Computers`,
                type: DirectoryTreeRootType.DevicesRoot,
                expandable: true,
                isSharedWithMe: false,
            });

            // Shared with me
            if (!options?.hideSharedWithMe) {
                addItem({
                    nodeUid: SHARED_WITH_ME_ROOT_ID,
                    treeItemId: makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID),
                    parentUid: null,
                    name: c('Title').t`Shared with me`,
                    type: DirectoryTreeRootType.SharesRoot,
                    expandable: true,
                    isSharedWithMe: false,
                });
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [addItem]
    );

    // It has to be called before any other call - loads all the top-level elements
    const initializeTree = useCallback(async () => {
        const strategy = options?.treeRootsStrategy ?? { type: 'ALL_ROOTS' };
        const myFilesRoot = await drive.getMyFilesRootFolder();

        if (strategy.type === 'FROM_NODE') {
            await initializeFromNode(strategy.rootNodeUid, myFilesRoot);
            return;
        }

        initializeAllRoots(myFilesRoot);
    }, [options?.treeRootsStrategy, drive, initializeFromNode, initializeAllRoots]);

    const get = useCallback((uid: string) => items.get(uid), [items]);

    return {
        initializeTree,
        get,
        toggleExpand,
        treeRoots: toTree([...items.values()], expandedTreeIds),
        addNode,
        clear: () => useDirectoryTreeStore.getState().clearStore(),
        loadSharedWithMe,
        expandedTreeIds,
    };
}

export function directoryTreeFactory() {
    const directoryTreeStore = directoryTreeStoreFactory();
    let eventManager: TreeEventManager | undefined;
    function useDirectoryTreeWithStore(context: string, options?: DirectoryTreeOptions) {
        if (!eventManager) {
            eventManager = new TreeEventManager(directoryTreeStore, context, options?.onlyFolders);
        }
        return useDirectoryTree(directoryTreeStore, eventManager, options);
    }
    useDirectoryTreeWithStore.getStore = () => directoryTreeStore;
    return useDirectoryTreeWithStore;
}
