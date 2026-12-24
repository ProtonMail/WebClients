import { handleSdkError, sendErrorReport } from '@proton/drive/legacy/errorHandling';
import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import { getNodeAncestry } from '@proton/drive/modules/nodes';
import { MemberRole, getDriveForPhotos } from '@proton/drive/sdk';

import { createDebouncedBuffer } from '../../utils/createDebouncedBuffer';
import type { GetPhotosStoreState, PhotoItem } from '../photos.types';
import { useAlbumsStore } from '../useAlbums.store';
import { toAlbumItem } from '../utils/toAlbumItem';

export const refreshAlbumMetadata = async (albumNodeUid: string) => {
    const drive = getDriveForPhotos();
    const albumsStore = useAlbumsStore.getState();

    const maybeAlbumNode = await drive.getNode(albumNodeUid);
    const { node, albumAttributes } = getNodeEntity(maybeAlbumNode);
    if (!albumAttributes) {
        return;
    }

    const isAdmin = node.directRole === MemberRole.Admin;
    let members = undefined;
    if (node.isShared && isAdmin) {
        try {
            members = await drive
                .getSharingInfo(albumNodeUid)
                .then((info) =>
                    info ? [...info.members, ...info.protonInvitations, ...info.nonProtonInvitations] : undefined
                );
        } catch (e) {
            handleSdkError(e);
        }
    }

    // The shareId is on the top root node; we need to climb from the current node to get it.
    const ancestry = await getNodeAncestry(node.uid, getDriveForPhotos());
    if (!ancestry.ok) {
        sendErrorReport(new Error('[loadAlbum] Failed to resolve node ancestry'));
        return;
    }

    const album = { ...toAlbumItem(maybeAlbumNode, ancestry.value[0].deprecatedShareId), members };
    albumsStore.upsertAlbum(album);
    return album;
};

// Returns the UIDs of the album's photos listed. Throws if the listing fails.
export const loadCurrentAlbum = async (
    albumNodeUid: string,
    getPhotosStoreState: GetPhotosStoreState,
    abortSignal?: AbortSignal
): Promise<Set<string>> => {
    const drive = getDriveForPhotos();
    const albumsStore = useAlbumsStore.getState();
    albumsStore.setCurrentAlbumNodeUid(albumNodeUid);
    albumsStore.startLoading();
    try {
        await refreshAlbumMetadata(albumNodeUid);

        const listedUids = new Set<string>();
        const photosStore = getPhotosStoreState();

        const { push, drain } = createDebouncedBuffer<PhotoItem>((items) => {
            photosStore.setPhotoItemsWithoutTimeline(items);
            albumsStore.addPhotoNodeUids(
                albumNodeUid,
                items.map((item) => item.nodeUid)
            );
        });

        for await (const photoItem of drive.iterateAlbum(albumNodeUid, abortSignal)) {
            listedUids.add(photoItem.nodeUid);
            const existing = photosStore.getPhotoItem(photoItem.nodeUid);
            push({
                nodeUid: photoItem.nodeUid,
                captureTime: photoItem.captureTime,
                tags: existing?.tags ?? [],
                relatedPhotoNodeUids: existing?.relatedPhotoNodeUids ?? [],
            });
        }
        drain();
        return listedUids;
    } finally {
        albumsStore.endLoading();
    }
};
