import { c } from 'ttag';

import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { removeNotListed } from '@proton/drive/modules/busDriver';
import { createIntervalBuffer } from '@proton/drive/modules/intervalBuffer';
import { driveMetrics } from '@proton/drive/modules/metrics';
import {
    getFormattedNodeLocation,
    getFormattedNodeLocationUsingHierarchy,
    iterateNodesFromUidsGenerator,
} from '@proton/drive/modules/nodes';
import { type NodeEntity, type ProtonDriveClient, getDrive, getDriveForPhotos } from '@proton/drive/sdk';

import { noDataLoadMetric } from '../../../utils/noDataLoadMetric';
import { type SharedByMeChange, useSharedByMeStore } from '../useSharedByMe.store';
import { getSharingDetails, mapNodeToSharedByMeItem } from '../utils/mapNodeToSharedByMeItem';

type Drive = Pick<ProtonDriveClient, 'iterateSharedNodeUids' | 'getSharingInfo' | 'getNode' | 'iterateNodes'>;

const fetchSharedByMeNodes = async (
    abortSignal: AbortSignal,
    drive: Drive,
    getLocation: (node: NodeEntity) => Promise<string>,
    background: boolean
): Promise<Set<string>> => {
    const { onItemsLoadedToState, onFinished } = background
        ? noDataLoadMetric
        : driveMetrics.drivePerformance.startDataLoad('sharedByMe');
    const loadedUids = new Set<string>();
    const sharedUidsIterator = drive.iterateSharedNodeUids(abortSignal);
    const batch = createIntervalBuffer<SharedByMeChange>((changes) => {
        useSharedByMeStore.getState().applyChanges(changes);
        const added = changes.filter((change) => 'item' in change).length;
        if (added) {
            onItemsLoadedToState(added);
        }
    }, abortSignal);
    try {
        for await (const sharedByMeMaybeNode of iterateNodesFromUidsGenerator(sharedUidsIterator, drive, {
            signal: abortSignal,
        })) {
            try {
                const item = mapNodeToSharedByMeItem(sharedByMeMaybeNode);
                const nodeUid = item.nodeUid;
                // A reloaded item keeps its location and sharing details until the
                // lookups answer, so that its columns and order don't change meanwhile.
                const shown = useSharedByMeStore.getState().getSharedByMeItem(nodeUid);
                loadedUids.add(nodeUid);
                batch.push({
                    item: {
                        ...item,
                        location: shown?.location,
                        creationTime: shown?.creationTime,
                        publicLink: shown?.publicLink,
                    },
                });

                void getLocation(sharedByMeMaybeNode).then((location) => {
                    batch.push({ uid: nodeUid, updates: { location } });
                });

                void drive.getSharingInfo(nodeUid).then((shareResult) => {
                    if (shareResult) {
                        batch.push({ uid: nodeUid, updates: getSharingDetails(shareResult) });
                    }
                });
            } catch (e) {
                handleSdkError(e);
            }
        }
    } finally {
        batch.drain();
    }
    onFinished();
    return loadedUids;
};

/**
 * Loads all the items, then removes the items listed before but not anymore.
 * Items added meanwhile by events are kept, and so is everything if a listing
 * fails. A new load aborts the one in progress.
 *
 * With `background` (a reload after missed events), there is no loading
 * state, metric or notification, and a failure is thrown for the caller to
 * report, unless it replaces a load shown with a loading state: it then
 * takes that loading state over.
 */
export const loadSharedByMeNodes = async (abortSignal: AbortSignal, { background = false } = {}) => {
    const { sharedByMeItems, pendingLoads, startLoad, startLoading, endLoading } = useSharedByMeStore.getState();
    // A background reload that replaces a load shown with a loading state takes it over: the list
    // keeps its spinner, and a failure notifies, as for the load it replaces.
    const isShown = !background || pendingLoads > 0;
    const loadAbortController = startLoad();
    const signal = loadAbortController.signal;
    const abortLoad = () => loadAbortController.abort();
    if (abortSignal.aborted) {
        abortLoad();
    }
    abortSignal.addEventListener('abort', abortLoad, { once: true });

    const uidsBefore = sharedByMeItems.keys();
    if (isShown) {
        startLoading();
    }
    try {
        const drive = getDrive();
        const photosDrive = getDriveForPhotos();
        const [driveUids, photosUids] = await Promise.all([
            fetchSharedByMeNodes(
                signal,
                drive,
                (node) => getFormattedNodeLocationUsingHierarchy(drive, node),
                !isShown
            ),
            fetchSharedByMeNodes(signal, photosDrive, (node) => getFormattedNodeLocation(photosDrive, node), !isShown),
        ]);
        // An aborted listing may end early: what it missed must not be removed.
        if (signal.aborted) {
            return;
        }
        removeNotListed({
            before: uidsBefore,
            listed: new Set([...driveUids, ...photosUids]),
            remove: useSharedByMeStore.getState().removeSharedByMeItems,
        });
    } catch (e) {
        if (!isShown) {
            throw e;
        }
        handleSdkError(e, {
            showNotification: true,
            fallbackMessage: c('Error').t`We were not able to load some of your shared items`,
        });
    } finally {
        abortSignal.removeEventListener('abort', abortLoad);
        if (isShown) {
            endLoading();
        }
    }
};
