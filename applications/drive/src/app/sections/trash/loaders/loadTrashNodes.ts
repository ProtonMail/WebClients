import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import { createIntervalBuffer } from '@proton/drive/modules/intervalBuffer';
import { driveMetrics } from '@proton/drive/modules/metrics';
import {
    getFormattedNodeLocation,
    getFormattedNodeLocationFromHierarchy,
    iterateNodesFromUidsGenerator,
} from '@proton/drive/modules/nodes';
import { type NodeEntity, getDrive, getDriveForPhotos } from '@proton/drive/sdk';

import { getSignatureIssues } from '../../../utils/sdk/getSignatureIssues';
import { getRootNode } from '../../../utils/sdk/mapNodeToLegacyItem';
import { type TrashItem, createTrashItem, useTrashStore } from '../useTrash.store';

// Both loaders return the UIDs listed. They throw if the listing fails or is
// aborted; a node that fails to load is reported and skipped. Every listed
// item is in the store once they return, also when they throw.

const listTrashNodes = async <T extends NodeEntity>(
    trashNodes: AsyncIterable<T>,
    getLocationAndRoot: (trashNode: T) => Promise<{ location: string; rootNode: NodeEntity }>,
    onItemsLoadedToState?: (count: number) => void
): Promise<Set<string>> => {
    const { startLoading, endLoading } = useTrashStore.getState();
    startLoading();
    try {
        let shownErrorNotification = false;
        const listedUids = new Set<string>();
        // Cached nodes load without a pause: written one by one, they make React throw
        // "Maximum update depth exceeded".
        const batch = createIntervalBuffer<TrashItem>((items) => {
            useTrashStore.getState().setItems(items);
            onItemsLoadedToState?.(items.length);
        });
        try {
            for await (const trashNode of trashNodes) {
                listedUids.add(trashNode.uid);
                try {
                    const { location, rootNode } = await getLocationAndRoot(trashNode);
                    const { node } = getNodeEntity(trashNode);
                    const haveSignatureIssues = !getSignatureIssues(trashNode).ok;
                    batch.push(createTrashItem(trashNode, node, location, rootNode, haveSignatureIssues));
                } catch (e) {
                    handleSdkError(e, { showNotification: !shownErrorNotification });
                    shownErrorNotification = true;
                }
            }
        } finally {
            batch.drain();
        }
        return listedUids;
    } finally {
        endLoading();
    }
};

export const loadTrashNodes = async (abortSignal: AbortSignal): Promise<Set<string>> => {
    const drive = getDrive();
    const { onItemsLoadedToState, onFinished } = driveMetrics.drivePerformance.startDataLoad('trash');
    const listedUids = await listTrashNodes(
        iterateNodesFromUidsGenerator(drive.iterateTrashedNodeUids(abortSignal), drive, { signal: abortSignal }),
        async (trashNode) => {
            const hierarchy = await drive.getNodeHierarchy(trashNode.uid);
            const location = await getFormattedNodeLocationFromHierarchy(drive, hierarchy);
            return { location, rootNode: hierarchy[0] };
        },
        onItemsLoadedToState
    );
    onFinished();
    return listedUids;
};

export const loadTrashPhotoNodes = async (abortSignal: AbortSignal): Promise<Set<string>> => {
    const drive = getDriveForPhotos();
    return listTrashNodes(
        iterateNodesFromUidsGenerator(drive.iterateTrashedNodeUids(abortSignal), drive, { signal: abortSignal }),
        async (trashNode) => ({
            location: await getFormattedNodeLocation(drive, trashNode),
            rootNode: await getRootNode(trashNode, drive),
        })
    );
};
