import { c } from 'ttag';

import { EnrichedError, handleSdkError } from '@proton/drive/legacy/errorHandling';
import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import { createIntervalBuffer } from '@proton/drive/modules/intervalBuffer';
import { driveMetrics } from '@proton/drive/modules/metrics';
import { iterateNodesFromUidsGenerator } from '@proton/drive/modules/nodes';
import { getNotificationsManager } from '@proton/drive/modules/notifications';
import { getDrive, getDriveForPhotos, splitNodeUid } from '@proton/drive/sdk';

import { getSignatureIssues } from '../../../utils/sdk/getSignatureIssues';
import { ItemType, type SharedWithMeItem, useSharedWithMeStore } from '../useSharedWithMe.store';

export const loadSharedWithMeNodes = async (abortSignal: AbortSignal) => {
    const { isLoadingNodes, setLoadingNodes, setSharedWithMeItems, cleanupStaleItems } =
        useSharedWithMeStore.getState();
    if (isLoadingNodes) {
        return;
    }
    setLoadingNodes(true);
    const { onItemsLoadedToState, onFinished } = driveMetrics.drivePerformance.startDataLoad('sharedWithMe');
    const batch = createIntervalBuffer<SharedWithMeItem>((items) => {
        setSharedWithMeItems(items);
        onItemsLoadedToState(items.length);
    }, abortSignal);
    try {
        let showErrorNotification = false;
        const loadedUids = new Set<string>();
        const volumeShareMap = new Map<string, string[]>();

        try {
            const drive = getDrive();
            const sharedUidsIterator = drive.iterateSharedWithMeNodeUids(abortSignal);
            for await (const sharedWithMeMaybeNode of iterateNodesFromUidsGenerator(sharedUidsIterator, drive, {
                signal: abortSignal,
            })) {
                const { node } = getNodeEntity(sharedWithMeMaybeNode);
                const signatureResult = getSignatureIssues(sharedWithMeMaybeNode);
                // User can open via public link, then be invited directly, and that direct share
                // might be removed again. User then still has access to the node via the public
                // session, but without any memberhsip.
                // Simply skipping such an itme is ok as it is not shared directly anymore.
                if (!node.membership) {
                    continue;
                }
                if (!node.deprecatedShareId) {
                    handleSdkError(new Error('The shared with me node has missing deprecatedShareId'), {
                        showNotification: false,
                        extra: { nodeUid: node.uid },
                    });
                    continue;
                }

                loadedUids.add(node.uid);
                batch.push({
                    nodeUid: node.uid,
                    name: node.name,
                    type: node.type,
                    mediaType: node.mediaType,
                    itemType: ItemType.DIRECT_SHARE,
                    activeRevisionUid: node.activeRevision?.uid,
                    size: node.totalStorageSize,
                    directShare: {
                        sharedOn: node.membership.inviteTime,
                        // TODO: Add indication that we weren't able to load the sharedBy, this way we will be able to show some info in the UI
                        sharedBy:
                            (node.membership.sharedBy.ok
                                ? node.membership.sharedBy.value
                                : node.membership.sharedBy.error.claimedAuthor) || '',
                    },
                    role: node.directRole,
                    haveSignatureIssues: !signatureResult.ok,
                    shareId: node.deprecatedShareId,
                });
            }
        } catch (e) {
            if (abortSignal.aborted) {
                return;
            }
            handleSdkError(e, {
                showNotification: false,
            });
            showErrorNotification = true;
        }

        // TODO: Quick fix, we should combine with logic above
        try {
            const drive = getDriveForPhotos();
            const sharedUidsIterator = drive.iterateSharedWithMeNodeUids(abortSignal);
            for await (const sharedWithMeMaybeNode of iterateNodesFromUidsGenerator(sharedUidsIterator, drive, {
                signal: abortSignal,
            })) {
                const { node } = getNodeEntity(sharedWithMeMaybeNode);
                const signatureResult = getSignatureIssues(sharedWithMeMaybeNode);
                // User can open via public link, then be invited directly, and that direct share
                // might be removed again. User then still has access to the node via the public
                // session, but without any memberhsip.
                // Simply skipping such an itme is ok as it is not shared directly anymore.
                if (!node.membership) {
                    continue;
                }
                if (!node.deprecatedShareId) {
                    handleSdkError(
                        new EnrichedError('The shared with me node entity is missing deprecatedShareId', {
                            tags: { component: 'drive-sdk' },
                            extra: { uid: node.uid },
                        }),
                        { showNotification: false }
                    );
                    continue;
                }
                const { volumeId } = splitNodeUid(node.uid);

                // TODO: Remove that when we will fully migrate to upload using sdk
                // Basically for upload we need to have the volume inside our volume state
                const currentShareIds = volumeShareMap.get(volumeId);
                volumeShareMap.set(
                    volumeId,
                    currentShareIds ? [...currentShareIds, node.deprecatedShareId] : [node.deprecatedShareId]
                );

                loadedUids.add(node.uid);
                batch.push({
                    nodeUid: node.uid,
                    name: node.name,
                    type: node.type,
                    mediaType: node.mediaType,
                    itemType: ItemType.DIRECT_SHARE,
                    activeRevisionUid: node.activeRevision?.uid,
                    size: node.totalStorageSize,
                    directShare: {
                        sharedOn: node.membership.inviteTime,
                        // TODO: Add indication that we weren't able to load the sharedBy, this way we will be able to show some info in the UI
                        sharedBy:
                            (node.membership.sharedBy.ok
                                ? node.membership.sharedBy.value
                                : node.membership.sharedBy.error.claimedAuthor) || '',
                    },
                    role: node.directRole,
                    haveSignatureIssues: !signatureResult.ok,
                    shareId: node.deprecatedShareId,
                });
            }
        } catch (e) {
            if (abortSignal.aborted) {
                return;
            }
            handleSdkError(e, {
                showNotification: false,
            });
            showErrorNotification = true;
        }

        if (abortSignal.aborted) {
            return;
        }

        if (showErrorNotification) {
            getNotificationsManager().createNotification({
                type: 'error',
                text: c('Error').t`We were not able to load some items shared with you`,
            });
        }

        batch.drain();
        cleanupStaleItems(ItemType.DIRECT_SHARE, loadedUids);
    } catch (e) {
        handleSdkError(e, {
            fallbackMessage: c('Error').t`We were not able to load some items shared with you`,
        });
    } finally {
        batch.drain();
        setLoadingNodes(false);
        onFinished();
    }
};
