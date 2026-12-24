import { c } from 'ttag';

import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { createIntervalBuffer } from '@proton/drive/modules/intervalBuffer';
import { getNotificationsManager } from '@proton/drive/modules/notifications';
import { type ProtonInvitationWithNode, getDrive, getDriveForPhotos, splitInvitationUid } from '@proton/drive/sdk';

import { type InvitationItem, ItemType, type SharedWithMeItem, useSharedWithMeStore } from '../useSharedWithMe.store';

const toInvitationItem = ({ uid, node, addedByEmail }: ProtonInvitationWithNode): InvitationItem => ({
    nodeUid: node.uid,
    name: node.name.ok ? node.name.value : node.name.error.name,
    type: node.type,
    mediaType: node.mediaType,
    itemType: ItemType.INVITATION,
    activeRevisionUid: undefined,
    size: undefined,
    invitation: {
        uid,
        sharedBy: addedByEmail.ok ? addedByEmail.value : addedByEmail.error.claimedAuthor || '',
    },
    shareId: splitInvitationUid(uid).shareId,
});

export const loadInvitations = async (abortSignal: AbortSignal) => {
    const { isLoadingInvitations, setLoadingInvitations, setSharedWithMeItems, cleanupStaleItems } =
        useSharedWithMeStore.getState();
    if (isLoadingInvitations) {
        return;
    }
    setLoadingInvitations(true);
    const batch = createIntervalBuffer<SharedWithMeItem>(setSharedWithMeItems, abortSignal);
    try {
        let showErrorNotification = false;
        const loadedUids = new Set<string>();

        for (const getClient of [getDrive, getDriveForPhotos]) {
            try {
                for await (const invitation of getClient().iterateInvitations(abortSignal)) {
                    loadedUids.add(invitation.node.uid);
                    batch.push(toInvitationItem(invitation));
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
        }

        if (abortSignal.aborted) {
            return;
        }

        if (showErrorNotification) {
            getNotificationsManager().createNotification({
                type: 'error',
                text: c('Error').t`We were not able to load some invitations`,
            });
        }

        batch.drain();
        cleanupStaleItems(ItemType.INVITATION, loadedUids);
    } catch (e) {
        handleSdkError(e, {
            fallbackMessage: c('Error').t`We were not able to load some of your invitation to shared items`,
            showNotification: false,
        });
    } finally {
        batch.drain();
        setLoadingInvitations(false);
    }
};
