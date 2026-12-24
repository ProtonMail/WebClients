import { useCallback } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { EnrichedError, handleSdkError } from '@proton/drive/legacy/errorHandling';
import { removeNotListed } from '@proton/drive/modules/busDriver';
import { useFlagsDriveSheet } from '@proton/drive/modules/flags';
import { createIntervalBuffer } from '@proton/drive/modules/intervalBuffer';
import { driveMetrics } from '@proton/drive/modules/metrics';
import { getNodeName, iterateNodesFromUidsGenerator } from '@proton/drive/modules/nodes';
import { MemberRole, useDrive } from '@proton/drive/sdk';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { useFlag } from '@proton/unleash/useFlag';

import { noDataLoadMetric } from '../../utils/noDataLoadMetric';
import { useDevicesStore } from '../devices/useDevices.store';
import { mapNodeToFolderViewItem } from './mapNodeToFolderViewItem';
import { type FolderViewItem, useFolderStore } from './useFolder.store';

export function useFolder() {
    const { drive } = useDrive();
    const isDriveDocsDisabled = useFlag('DriveDocsDisabled');
    const isSheetsEnabled = useFlagsDriveSheet();
    const { createNotification } = useNotifications();
    const handleFolderError = useCallback(
        (error?: Error) => {
            if (!error) {
                return;
            }

            if ('code' in error && error.code === API_CUSTOM_ERROR_CODES.INVALID_ID) {
                createNotification({ type: 'error', text: c('Error').t`Folder not found` });
                return;
            }

            const { setError } = useFolderStore.getState();

            const errorMessage = error
                ? ('message' in error ? error.message : error) || 'Unknown node error'
                : 'Unknown node error';

            const enrichedError = new EnrichedError(errorMessage, {
                tags: { component: 'drive-sdk' },
                extra: { originalError: error },
            });

            handleSdkError(error);
            setError(enrichedError);
            //TODO: Implement better way of handling error (Retry capability for ex)
        },
        [createNotification]
    );

    const load = useCallback(
        // TODO: after FileBrowser migration, this params can be passed in the hook main function
        // and immediately added to the store in order to listen for events right away
        /**
         * With `reconcile` (a reload in the background after missed events),
         * what is shown stays while listing, without loading state, metric or
         * notification. Once the listing succeeds, the items shown before and
         * not listed anymore are removed; items added meanwhile by events are
         * kept. A failed reload keeps everything and throws, for the caller to
         * report.
         */
        async (folderNodeUid: string, folderShareId: string, abortSignal: AbortSignal, { reconcile = false } = {}) => {
            const { onItemsLoadedToState, onFinished } = reconcile
                ? noDataLoadMetric
                : driveMetrics.drivePerformance.startDataLoad('folder');

            const { setIsLoading, reset, setItems, setFolder, setRole, setPermissions } = useFolderStore.getState();
            const { getByRootFolderUid } = useDevicesStore.getState();
            const uidsBefore = reconcile ? useFolderStore.getState().items.keys() : [];
            const listedUids = new Set<string>();
            if (!reconcile) {
                reset();
                setIsLoading(true);
            }
            const { loadGeneration } = useFolderStore.getState();
            const isStale = () => abortSignal.aborted || useFolderStore.getState().loadGeneration !== loadGeneration;

            try {
                const hierarchy = await drive.getNodeHierarchy(folderNodeUid);
                const node = hierarchy[hierarchy.length - 1];
                const folderItem = await mapNodeToFolderViewItem(node, folderShareId, drive, hierarchy);
                const isDeviceRoot = !node.parentUid && !!getByRootFolderUid(folderNodeUid);
                const isDeviceFolder = isDeviceRoot || (folderItem.rootUid && !!getByRootFolderUid(folderItem.rootUid));
                const role = folderItem.effectiveRole;
                const canEdit = role !== MemberRole.Viewer && !isDeviceRoot;
                const canTrash = role !== MemberRole.Viewer;
                const isRoot = !node.parentUid;
                const isAdmin = role === MemberRole.Admin;
                const canReportAbuse = Boolean(node.membership) || Boolean(hierarchy[0].membership);

                if (isStale()) {
                    return;
                }

                setFolder(
                    {
                        uid: node.uid,
                        name: getNodeName(node),
                        parentUid: node.parentUid,
                        isRoot: !node.parentUid,
                        shareId: folderShareId,
                    },
                    node.treeEventScopeId
                );
                setRole(role);
                setPermissions({
                    canEdit,
                    canShare: isAdmin && (isDeviceRoot || isRoot),
                    canCreateNode: canEdit,
                    canCreateDocs: !isDriveDocsDisabled && canEdit && !isDeviceFolder,
                    canCreateSheets: isSheetsEnabled && canEdit && !isDeviceFolder,
                    canOpenInDocs: canEdit,
                    canShareNode: isAdmin && !isDeviceRoot && !isRoot,
                    canMove: canEdit,
                    canCopy: true,
                    canRename: canEdit,
                    canTrash,
                    canReportAbuse,
                });
                let showErrorNotification = false;

                /**
                 * In case SDK already cached (some are all) folder's children,
                 * it will loop fast and update the store fast as well.
                 * This will cause React to re-render a lot in a short amount of time causing freeze of the app
                 * We solve that by adding a batching + flush system
                 * We update the store at most every 30ms no matter the number of loaded items
                 * This doesn't not prevent the iteration to continue
                 * We need to find a better way to handle those cases in the future with new DriveExplorer
                 */
                const itemsBatch = createIntervalBuffer<FolderViewItem>((items) => {
                    if (!isStale()) {
                        setItems(items);
                        onItemsLoadedToState(items.length);
                    }
                });

                try {
                    const childUidsIterator = drive.iterateFolderChildrenNodeUids(
                        folderNodeUid,
                        undefined,
                        abortSignal
                    );
                    for await (const maybeNode of iterateNodesFromUidsGenerator(childUidsIterator, drive, {
                        signal: abortSignal,
                    })) {
                        try {
                            if (isStale()) {
                                return;
                            }

                            listedUids.add(maybeNode.uid);
                            const item = await mapNodeToFolderViewItem(maybeNode, folderShareId, drive);
                            itemsBatch.push(item);
                        } catch (e) {
                            handleSdkError(e, {
                                showNotification: false,
                            });
                            showErrorNotification = true;
                        }
                    }
                } finally {
                    itemsBatch.drain();
                }
                if (isStale()) {
                    return;
                }
                if (reconcile) {
                    removeNotListed({
                        before: uidsBefore,
                        listed: listedUids,
                        remove: useFolderStore.getState().removeItems,
                    });
                }
                if (showErrorNotification && !reconcile) {
                    createNotification({
                        type: 'error',
                        text: c('Error').t`We were not able to load some items`,
                    });
                }
                onFinished();
            } catch (e) {
                if (isStale()) {
                    return;
                }
                const error =
                    e instanceof Error ? e : new Error(c('Error').t`Something went wrong during folder listing`);
                if (reconcile) {
                    throw error;
                }
                handleFolderError(error);
            } finally {
                if (!isStale() && !reconcile) {
                    setIsLoading(false);
                }
            }
        },
        [createNotification, drive, handleFolderError, isDriveDocsDisabled, isSheetsEnabled]
    );

    return {
        load,
    };
}
