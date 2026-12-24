import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import type { BusDriverClient } from '@proton/drive/modules/busDriver';
import {
    BusDriverEventName,
    getBusDriver,
    reloadAndRemoveNotListed,
    reloadOnMissedEvents,
} from '@proton/drive/modules/busDriver';
import { logging } from '@proton/drive/modules/logging';
import type { NodeEntity, PhotoNode } from '@proton/drive/sdk';
import { NodeType, getDriveForPhotos } from '@proton/drive/sdk';

import { mapNodeToPhotoItem } from './PhotosWithAlbums/loaders/mapNodeToAdditionalInfo';
import { AlbumsPageTypes, usePhotoLayoutStore } from './layout.store';
import { loadCurrentAlbum } from './loaders/loadAlbum';
import { loadAllAlbums } from './loaders/loadAlbums';
import { loadTimelinePhotos } from './loaders/loadPhotos';
import type { GetPhotosStoreState } from './photos.types';
import { useAlbumsStore } from './useAlbums.store';
import { toAlbumItem } from './utils/toAlbumItem';

const logger = logging.getLogger('subscribe-to-photos-events');

const isPhotoNode = (node: NodeEntity): node is PhotoNode => {
    return [NodeType.Photo, NodeType.Album].includes(node.type);
};

const onCreatedOrRestoredNodes =
    (photosRootNodeUid: string | undefined, getPhotosStoreState: GetPhotosStoreState) =>
    async (
        event: { items: { uid: string; parentUid?: string; isTrashed?: boolean; isShared?: boolean }[] },
        driveClient: BusDriverClient
    ) => {
        for (const item of event.items) {
            try {
                if (item.isTrashed) {
                    continue;
                }
                const isMyPhotos = item.parentUid === photosRootNodeUid;
                // Skip events not related to my photos or with a known non-photos parent
                if (!isMyPhotos && item.parentUid !== undefined) {
                    continue;
                }
                const node = await driveClient.getNode(item.uid);
                const { photoAttributes, albumAttributes } = getNodeEntity(node);
                if (isPhotoNode(node) && !photoAttributes && !albumAttributes) {
                    logger.warn(
                        `[subscribeToPhotosEvents] A photo/album element doesn't have photo/album attributes: ${JSON.stringify(item)}`
                    );
                    continue;
                }
                if (node.type === NodeType.Photo && photoAttributes) {
                    if (isMyPhotos) {
                        if (photoAttributes.mainPhotoNodeUid) {
                            getPhotosStoreState().addRelatedPhotoNodeUid(photoAttributes.mainPhotoNodeUid, node.uid);
                        } else {
                            const mapped = mapNodeToPhotoItem(node);
                            getPhotosStoreState().setPhotoItem({
                                nodeUid: node.uid,
                                captureTime: photoAttributes.captureTime,
                                tags: photoAttributes.tags,
                                relatedPhotoNodeUids: photoAttributes.relatedPhotoNodeUids,
                                additionalInfo: mapped?.additionalInfo,
                            });
                        }
                    }
                    // Sync album membership using node data
                    const currentAlbumUids = new Set(photoAttributes.albums.map((a) => a.nodeUid));
                    for (const [albumUid] of useAlbumsStore.getState().albums) {
                        if (currentAlbumUids.has(albumUid)) {
                            useAlbumsStore.getState().addPhotoNodeUid(albumUid, node.uid);
                        }
                    }
                } else if (node.type === NodeType.Album && albumAttributes) {
                    useAlbumsStore.getState().upsertAlbum(toAlbumItem(node, node.deprecatedShareId));
                }
            } catch (e) {
                handleSdkError(e);
            }
        }
    };

const onUpdatedNodes =
    (photosRootNodeUid: string | undefined, getPhotosStoreState: GetPhotosStoreState) =>
    async (
        event: { items: { uid: string; parentUid?: string; isTrashed?: boolean; isShared?: boolean }[] },
        driveClient: BusDriverClient
    ) => {
        const { currentAlbumNodeUid } = useAlbumsStore.getState();
        // Skip events not related to my photos or with a known non-photos parent
        const trashedItems = event.items.filter(
            ({ uid, parentUid, isTrashed }) =>
                isTrashed && (parentUid === photosRootNodeUid || parentUid === undefined || uid === currentAlbumNodeUid)
        );
        // Before the loop: it awaits, and a photo restored meanwhile must not be removed again.
        getPhotosStoreState().removePhotoItems(
            trashedItems.filter(({ parentUid }) => parentUid === photosRootNodeUid).map(({ uid }) => uid)
        );
        // A trashed album leaves the list too, as with TRASHED_NODES.
        useAlbumsStore.getState().removeNodes(trashedItems.map(({ uid }) => uid));

        for (const item of event.items) {
            if (item.isTrashed) {
                continue;
            }
            const isMyPhotos = item.parentUid === photosRootNodeUid;
            const isCurrentAlbum = useAlbumsStore.getState().currentAlbumNodeUid === item.uid;
            // Skip events not related to my photos or with a known non-photos parent
            if (!isMyPhotos && item.parentUid !== undefined && !isCurrentAlbum) {
                continue;
            }

            try {
                const node = await driveClient.getNode(item.uid);
                const { photoAttributes, albumAttributes } = getNodeEntity(node);
                if (isPhotoNode(node) && !photoAttributes && !albumAttributes) {
                    logger.warn(
                        `[subscribeToPhotosEvents] A photo/album element doesn't have photo/album attributes: ${JSON.stringify(item)}`
                    );
                    continue;
                }
                if (node.type === NodeType.Photo && photoAttributes) {
                    if (isMyPhotos) {
                        if (photoAttributes.mainPhotoNodeUid) {
                            getPhotosStoreState().addRelatedPhotoNodeUid(photoAttributes.mainPhotoNodeUid, node.uid);
                        } else {
                            const existing = getPhotosStoreState().getPhotoItem(node.uid);
                            const mapped = mapNodeToPhotoItem(node);
                            getPhotosStoreState().setPhotoItem({
                                nodeUid: node.uid,
                                captureTime: photoAttributes.captureTime,
                                tags: photoAttributes.tags,
                                relatedPhotoNodeUids: photoAttributes.relatedPhotoNodeUids,
                                additionalInfo: mapped?.additionalInfo ?? existing?.additionalInfo,
                            });
                        }
                    }
                    // Sync album membership for all known albums using node data
                    const currentAlbumUids = new Set(photoAttributes.albums.map((a) => a.nodeUid));
                    for (const [albumUid, album] of useAlbumsStore.getState().albums) {
                        if (currentAlbumUids.has(albumUid)) {
                            useAlbumsStore.getState().addPhotoNodeUid(albumUid, node.uid);
                        } else if (album.photoNodeUids?.has(node.uid)) {
                            useAlbumsStore.getState().removePhotoNodeUids(albumUid, [node.uid]);
                        }
                    }
                } else if (node.type === NodeType.Album && albumAttributes) {
                    useAlbumsStore.getState().upsertAlbum(toAlbumItem(node, node.deprecatedShareId));
                    if (!isMyPhotos || isCurrentAlbum) {
                        await loadCurrentAlbum(item.uid, getPhotosStoreState);
                    }
                }
            } catch (e) {
                handleSdkError(e);
            }
        }
    };

const onDeletedOrTrashedNodes = (getPhotosStoreState: GetPhotosStoreState) => async (event: { uids: string[] }) => {
    getPhotosStoreState().removePhotoItems(event.uids);
    useAlbumsStore.getState().removeNodes(event.uids);
};

const onInvitationAccepted = async (event: { uids: string[] }, driveClient: BusDriverClient) => {
    for (const uid of event.uids) {
        try {
            const node = await driveClient.getNode(uid);
            const { albumAttributes } = getNodeEntity(node);
            if (node.type === NodeType.Album && albumAttributes) {
                useAlbumsStore.getState().upsertAlbum(toAlbumItem(node, node.deprecatedShareId));
            }
        } catch (e) {
            handleSdkError(e);
        }
    }
};

const reloadTimeline = (getPhotosStoreState: GetPhotosStoreState, abortSignal: AbortSignal) =>
    reloadAndRemoveNotListed({
        shown: () => getPhotosStoreState().photoTimelineUids,
        load: () => loadTimelinePhotos(getPhotosStoreState, abortSignal),
        remove: (uids) => getPhotosStoreState().removePhotoItems(uids),
    });

const reloadCurrentAlbum = (albumNodeUid: string, getPhotosStoreState: GetPhotosStoreState, abortSignal: AbortSignal) =>
    reloadAndRemoveNotListed({
        shown: () => useAlbumsStore.getState().albums.get(albumNodeUid)?.photoNodeUids ?? [],
        load: () => loadCurrentAlbum(albumNodeUid, getPhotosStoreState, abortSignal),
        remove: (uids) => useAlbumsStore.getState().removePhotoNodeUids(albumNodeUid, uids),
    });

// Reloads what the current photos page shows, as its view does when opened.
const reloadCurrentPage = async (getPhotosStoreState: GetPhotosStoreState, abortSignal: AbortSignal) => {
    const { currentPageType } = usePhotoLayoutStore.getState();
    const { currentAlbumNodeUid } = useAlbumsStore.getState();
    switch (currentPageType) {
        case AlbumsPageTypes.ALBUMS:
            await loadAllAlbums(abortSignal);
            break;
        case AlbumsPageTypes.ALBUMSGALLERY:
        case AlbumsPageTypes.ALBUMSADDPHOTOS:
            await Promise.all([
                currentAlbumNodeUid && reloadCurrentAlbum(currentAlbumNodeUid, getPhotosStoreState, abortSignal),
                currentPageType === AlbumsPageTypes.ALBUMSADDPHOTOS && reloadTimeline(getPhotosStoreState, abortSignal),
            ]);
            break;
        case AlbumsPageTypes.GALLERY:
            await reloadTimeline(getPhotosStoreState, abortSignal);
            break;
    }
};

export const subscribeToPhotosEvents = async (getPhotosStoreState: GetPhotosStoreState) => {
    const rootFolder = await getDriveForPhotos().getMyPhotosRootFolder();
    const photosRootNodeUid = rootFolder.uid;

    const createdOrRestoredHandler = onCreatedOrRestoredNodes(photosRootNodeUid, getPhotosStoreState);
    const deletedOrTrashedHandler = onDeletedOrTrashedNodes(getPhotosStoreState);
    const unsubCreated = getBusDriver().subscribe(BusDriverEventName.CREATED_NODES, createdOrRestoredHandler);
    const unsubRestored = getBusDriver().subscribe(BusDriverEventName.RESTORED_NODES, createdOrRestoredHandler);
    const unsubUpdated = getBusDriver().subscribe(
        BusDriverEventName.UPDATED_NODES,
        onUpdatedNodes(photosRootNodeUid, getPhotosStoreState)
    );
    const unsubDeleted = getBusDriver().subscribe(BusDriverEventName.DELETED_NODES, deletedOrTrashedHandler);
    const unsubTrashed = getBusDriver().subscribe(BusDriverEventName.TRASHED_NODES, deletedOrTrashedHandler);
    const unsubInvitation = getBusDriver().subscribe(BusDriverEventName.ACCEPT_INVITATIONS, onInvitationAccepted);
    // Events of the photos, or of the open album shared with the user, were
    // missed: photos removed meanwhile are unknown. The current page reloads
    // whatever the scope.
    const unsubRefreshTree = reloadOnMissedEvents(getBusDriver(), {
        isShownScope: (treeEventScopeId) =>
            treeEventScopeId === rootFolder.treeEventScopeId ||
            treeEventScopeId === useAlbumsStore.getState().getCurrentAlbum()?.treeEventScopeId,
        reload: (_, abortSignal) => reloadCurrentPage(getPhotosStoreState, abortSignal),
        abortPrevious: 'anyScope',
    });

    return () => {
        unsubCreated();
        unsubRestored();
        unsubUpdated();
        unsubDeleted();
        unsubTrashed();
        unsubInvitation();
        unsubRefreshTree();
    };
};
