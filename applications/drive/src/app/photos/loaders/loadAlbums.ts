import { sendErrorReport } from '@proton/drive/legacy/errorHandling';
import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import { reloadAndRemoveNotListed } from '@proton/drive/modules/busDriver';
import { getNodeAncestry, iterateNodesFromUidsGenerator } from '@proton/drive/modules/nodes';
import { type PhotoNode, getDriveForPhotos } from '@proton/drive/sdk';

import { createDebouncedBuffer } from '../../utils/createDebouncedBuffer';
import { type AlbumItem, useAlbumsStore } from '../useAlbums.store';
import { toAlbumItem } from '../utils/toAlbumItem';

const loadAlbumsFromIterator = async (iterator: AsyncIterable<PhotoNode>): Promise<Set<string>> => {
    const drive = getDriveForPhotos();
    const fetchedUids = new Set<string>();
    const { push, drain } = createDebouncedBuffer<AlbumItem>((albums) =>
        useAlbumsStore.getState().upsertAlbums(albums)
    );

    for await (const maybeAlbum of iterator) {
        const { node: albumNode, albumAttributes } = getNodeEntity(maybeAlbum);
        if (!albumAttributes) {
            continue;
        }
        const ancestry = await getNodeAncestry(albumNode.uid, drive);
        if (!ancestry.ok || !ancestry.value[0]) {
            sendErrorReport(new Error('[loadAlbums] Failed to resolve node ancestry'));
            continue;
        }

        fetchedUids.add(albumNode.uid);
        // The share ID is on the top root node.
        push(toAlbumItem(maybeAlbum, ancestry.value[0].deprecatedShareId));
    }
    drain();
    return fetchedUids;
};

// Album list loaders: they reconcile the list on every load, as before, and
// throw if the listing fails. Albums shown before the listing started and not
// listed anymore are removed; albums added meanwhile (created, or by events)
// are kept.

export const loadSharedWithMeAlbums = async (abortSignal?: AbortSignal) => {
    const drive = getDriveForPhotos();
    const { startLoadingList, endLoadingList } = useAlbumsStore.getState();
    startLoadingList();
    try {
        await reloadAndRemoveNotListed({
            shown: () => {
                const { albums, albumsUids } = useAlbumsStore.getState();
                return albumsUids.filter((uid) => !albums.get(uid)?.isOwner);
            },
            load: () =>
                loadAlbumsFromIterator(
                    iterateNodesFromUidsGenerator(drive.iterateSharedWithMeNodeUids(abortSignal), drive, {
                        signal: abortSignal,
                    })
                ),
            remove: (uids) => useAlbumsStore.getState().removeNodes(uids),
        });
    } finally {
        endLoadingList();
    }
};

export const loadAllAlbums = async (abortSignal?: AbortSignal) => {
    const drive = getDriveForPhotos();
    const { startLoadingList, endLoadingList } = useAlbumsStore.getState();
    startLoadingList();
    try {
        await reloadAndRemoveNotListed({
            shown: () => useAlbumsStore.getState().albumsUids,
            load: async () => {
                const [ownedSeenUids, sharedSeenUids] = await Promise.all([
                    loadAlbumsFromIterator(
                        iterateNodesFromUidsGenerator(drive.experimental.iterateAlbumUids(abortSignal), drive, {
                            signal: abortSignal,
                        })
                    ),
                    loadAlbumsFromIterator(
                        iterateNodesFromUidsGenerator(drive.iterateSharedWithMeNodeUids(abortSignal), drive, {
                            signal: abortSignal,
                        })
                    ),
                ]);
                return new Set([...ownedSeenUids, ...sharedSeenUids]);
            },
            remove: (uids) => useAlbumsStore.getState().removeNodes(uids),
        });
    } finally {
        endLoadingList();
    }
};
