import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import type { NodeEntity, ShareResult } from '@proton/drive/sdk';

import { getSignatureIssues } from '../../../utils/sdk/getSignatureIssues';
import type { SharedByMeItem } from '../sharedByMe.types';
import { getOldestShareCreationTime } from './getOldestShareCreationTime';

type SharedByMeDetails = Pick<SharedByMeItem, 'location' | 'creationTime' | 'publicLink'>;

/**
 * Maps a shared node to the item shown. Its location and sharing details
 * come from other lookups and are given when known.
 */
export const mapNodeToSharedByMeItem = (
    sharedByMeMaybeNode: NodeEntity,
    details: SharedByMeDetails = {}
): SharedByMeItem => {
    const { node } = getNodeEntity(sharedByMeMaybeNode);
    return {
        nodeUid: node.uid,
        name: node.name,
        type: node.type,
        mediaType: node.mediaType,
        activeRevisionUid: node.activeRevision?.uid,
        size: node.activeRevision?.storageSize || node.totalStorageSize,
        parentUid: node.parentUid,
        haveSignatureIssues: !getSignatureIssues(sharedByMeMaybeNode).ok,
        ...details,
    };
};

// TODO: Update or remove the creation time once we figure out what product want in "Created" column
export const getSharingDetails = (shareResult: ShareResult): Pick<SharedByMeItem, 'creationTime' | 'publicLink'> => ({
    creationTime: getOldestShareCreationTime(shareResult),
    publicLink: shareResult.urlAccess
        ? {
              expirationTime: shareResult.urlAccess.expirationTime,
              numberOfInitializedDownloads: shareResult.urlAccess.numberOfInitializedDownloads,
              url: shareResult.urlAccess.url,
          }
        : undefined,
});
