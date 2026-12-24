import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import type { NodeEntity } from '@proton/drive/sdk';

import { getSignatureIssues } from '../../utils/sdk/getSignatureIssues';
import type { AlbumItem } from '../useAlbums.store';

/**
 * Maps an album node to the album shown. Values come from the node: event
 * fields only route, and can be left out when unchanged (Drive RFC 0054).
 * The share ID is given: loaders take the root's, events the node's own.
 */
export const toAlbumItem = (nodeEntity: NodeEntity, deprecatedShareId: string | undefined): AlbumItem => {
    const { node, albumAttributes } = getNodeEntity(nodeEntity);
    if (!albumAttributes) {
        throw new Error('toAlbumItem called on non-album node');
    }
    return {
        nodeUid: node.uid,
        parentNodeUid: node.parentUid,
        coverNodeUid: albumAttributes.coverPhotoNodeUid,
        photoCount: albumAttributes.photoCount,
        lastActivityTime: albumAttributes.lastActivityTime,
        name: node.name,
        createTime: node.creationTime,
        isShared: node.isShared,
        directRole: node.directRole,
        isOwner: !Boolean(node.membership),
        hasSignatureIssues: !getSignatureIssues(nodeEntity).ok,
        ownedBy: node.ownedBy.email,
        treeEventScopeId: node.treeEventScopeId,
        deprecatedShareId,
    };
};
