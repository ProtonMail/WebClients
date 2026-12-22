import { useCallback } from 'react';

import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import { driveMetrics } from '@proton/drive/modules/metrics';
import {
    getFormattedNodeLocation,
    getFormattedNodeLocationFromHierarchy,
    iterateNodesFromUidsGenerator,
} from '@proton/drive/modules/nodes';
import { getDrive, getDriveForPhotos } from '@proton/drive/sdk';

import { createIntervalBuffer } from '../../utils/createIntervalBuffer';
import { getSignatureIssues } from '../../utils/sdk/getSignatureIssues';
import { getRootNode } from '../../utils/sdk/mapNodeToLegacyItem';
import { type TrashItem, createTrashItem, useTrashStore } from './useTrash.store';

export const useTrashNodes = () => {
    const loadTrashNodes = useCallback(async (abortSignal: AbortSignal) => {
        const { setLoading } = useTrashStore.getState();

        try {
            const drive = getDrive();
            setLoading('drive', true);
            let shownErrorNotification = false;
            const { onItemsLoadedToState, onFinished } = driveMetrics.drivePerformance.startDataLoad('trash');
            const trashedUidsIterator = drive.iterateTrashedNodeUids(abortSignal);
            // Cached nodes load without a pause: written one by one, they make React throw
            // "Maximum update depth exceeded".
            const batch = createIntervalBuffer<TrashItem>((items) => {
                useTrashStore.getState().setItems(items);
                onItemsLoadedToState(items.length);
            }, 30);
            try {
                for await (const trashNode of iterateNodesFromUidsGenerator(trashedUidsIterator, drive, {
                    signal: abortSignal,
                })) {
                    try {
                        const hierarchy = await drive.getNodeHierarchy(trashNode.uid);
                        const location = await getFormattedNodeLocationFromHierarchy(drive, hierarchy);
                        const { node } = getNodeEntity(trashNode);
                        const haveSignatureIssues = !getSignatureIssues(trashNode).ok;
                        batch.push(createTrashItem(trashNode, node, location, hierarchy[0], haveSignatureIssues));
                    } catch (e) {
                        handleSdkError(e, { showNotification: !shownErrorNotification });
                        shownErrorNotification = true;
                    }
                }
            } finally {
                batch.drain();
            }
            onFinished();
        } catch (e) {
            handleSdkError(e);
        } finally {
            setLoading('drive', false);
        }
    }, []);

    const loadTrashPhotoNodes = useCallback(async (abortSignal: AbortSignal) => {
        const { setLoading } = useTrashStore.getState();
        try {
            const drive = getDriveForPhotos();
            setLoading('photos', true);
            let shownErrorNotification = false;
            const trashedUidsIterator = drive.iterateTrashedNodeUids(abortSignal);
            const batch = createIntervalBuffer<TrashItem>((items) => useTrashStore.getState().setItems(items), 30);
            try {
                for await (const trashNode of iterateNodesFromUidsGenerator(trashedUidsIterator, drive, {
                    signal: abortSignal,
                })) {
                    try {
                        const location = await getFormattedNodeLocation(drive, trashNode);
                        const rootNode = await getRootNode(trashNode, drive);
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
        } catch (e) {
            handleSdkError(e);
        } finally {
            setLoading('photos', false);
        }
    }, []);

    return {
        loadTrashNodes,
        loadTrashPhotoNodes,
    };
};
