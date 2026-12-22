import type { FileDownloader, NodeEntity, NodeOrUid, NodeResult, PhotoNode } from '@protontech/drive-sdk';

import { MemberRole, NodeType, PhotoTag, ServerError } from '../../../sdk';
import { FakeDrivePhotosClient } from './fakeDriveClients';
import { createMockNodeEntity } from './nodeEntity';

/** A photo of the fake Photos volume. Without `captureTime`, it was taken on 2024-01-01; without `mime`, it is a JPEG. */
export type FakePhoto = {
    name: string;
    mime?: string;
    /** ISO date. */
    captureTime?: string;
    /** Names of the SDK's `PhotoTag` values, as `['Favorites', 'Bursts']`. */
    tags?: (keyof typeof PhotoTag)[];
    /** `false` for a photo uploaded without a thumbnail. */
    thumbnail?: false;
    /** `false` for a photo another member uploaded to an album: it is in the first album that lists it. */
    inTimeline?: false;
};
/** An album, with the keys of its photos. */
type FakeAlbum = {
    name: string;
    photos?: string[];
    /** Shared with another user, `member@example.com`, as an editor. */
    shared?: boolean;
};
export type FakePhotosConfig = {
    photos?: Record<string, FakePhoto>;
    albums?: Record<string, FakeAlbum>;
};

const VOLUME_ID = 'photos';
// A 1x1 PNG: every photo has the same thumbnail.
const THUMBNAIL = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
    (char) => char.charCodeAt(0)
);

const uidOf = (node: NodeOrUid) => (typeof node === 'string' ? node : node.uid);

/**
 * A fake Photos client serving `config`: the timeline, newest first, the photos' tags and the albums.
 * Photo uids are `photos~<key>`, album uids `photos~album-<key>`, created albums `photos~album-new-<n>`,
 * the root is `photos~root`. Every photo has the same 1x1 thumbnail, also its content.
 * A photo not in the timeline (`inTimeline: false`) is in its album: saving it to the timeline, or marking it as a
 * favorite, moves it to the root, as the backend does. Changes to tags, albums and covers are kept, so the UI
 * shows them. Anything else throws: stub it on the client in the test.
 */
export const createFakePhotosVolume = (
    config: FakePhotosConfig = {},
    { author = 'user@example.com' }: { author?: string } = {}
) => {
    const signedByAuthor: NodeEntity['keyAuthor'] = { ok: true, value: author };
    const root: PhotoNode = {
        ...createMockNodeEntity({
            uid: `${VOLUME_ID}~root`,
            name: { ok: true, value: 'root' },
            mediaType: undefined,
            activeRevision: undefined,
            keyAuthor: signedByAuthor,
            nameAuthor: signedByAuthor,
            deprecatedShareId: 'photos-share',
        }),
        type: NodeType.Folder,
    };

    const nodes = new Map<string, PhotoNode>([[root.uid, root]]);
    const withoutThumbnail = new Set<string>();
    // The photos of each album, in the order added.
    const albumPhotos = new Map<string, string[]>();
    const albumKeyOf = (photoKey: string) =>
        Object.entries(config.albums ?? {}).find(([, album]) => album.photos?.includes(photoKey))?.[0];

    const createAlbumNode = (uid: string, name: string, fields: Partial<PhotoNode> = {}): PhotoNode => ({
        ...createMockNodeEntity({
            uid,
            parentUid: root.uid,
            name: { ok: true, value: name },
            mediaType: undefined,
            activeRevision: undefined,
            keyAuthor: signedByAuthor,
            nameAuthor: signedByAuthor,
        }),
        type: NodeType.Album,
        album: { photoCount: 0, lastActivityTime: new Date('2024-01-01T00:00:00Z') },
        ...fields,
    });
    for (const [key, album] of Object.entries(config.albums ?? {})) {
        const uid = `${VOLUME_ID}~album-${key}`;
        nodes.set(uid, createAlbumNode(uid, album.name, { isShared: Boolean(album.shared) }));
        albumPhotos.set(uid, []);
    }

    for (const [key, photo] of Object.entries(config.photos ?? {})) {
        const uid = `${VOLUME_ID}~${key}`;
        const albumKey = albumKeyOf(key);
        if (photo.inTimeline === false && !albumKey) {
            throw new Error(`Photo ${key} is not in the timeline nor in an album`);
        }
        const node = createMockNodeEntity({
            uid,
            parentUid: photo.inTimeline === false ? `${VOLUME_ID}~album-${albumKey}` : root.uid,
            name: { ok: true, value: photo.name },
            mediaType: photo.mime ?? 'image/jpeg',
            keyAuthor: signedByAuthor,
            nameAuthor: signedByAuthor,
        });
        nodes.set(uid, {
            ...node,
            // Thumbnails are loaded by revision: each photo has its own.
            activeRevision: node.activeRevision && { ...node.activeRevision, uid: `${uid}~revision` },
            type: NodeType.Photo,
            photo: {
                captureTime: new Date(photo.captureTime ?? '2024-01-01T00:00:00Z'),
                relatedPhotoNodeUids: [],
                albums: [],
                tags: (photo.tags ?? []).map((tag) => PhotoTag[tag]),
            },
        });
        if (photo.thumbnail === false) {
            withoutThumbnail.add(uid);
        }
    }

    const getNode = async (node: NodeOrUid) => {
        const found = nodes.get(uidOf(node));
        if (!found) {
            throw new Error(`Unknown photo node ${uidOf(node)}`);
        }
        return found;
    };
    const updateNode = async (node: NodeOrUid, update: (node: PhotoNode) => PhotoNode): Promise<NodeResult> => {
        const found = await getNode(node);
        nodes.set(found.uid, update(found));
        return { uid: found.uid, ok: true };
    };
    const byCaptureTime = (a: PhotoNode, b: PhotoNode) =>
        (b.photo?.captureTime.getTime() ?? 0) - (a.photo?.captureTime.getTime() ?? 0);
    // As the SDK: the timeline is sorted by capture time, newest first.
    const timeline = () =>
        [...nodes.values()]
            .filter((node) => node.photo && node.parentUid === root.uid && !node.trashTime)
            .sort(byCaptureTime);

    // As the backend: an album counts its photos, its cover is the first photo added unless one is set, and each
    // photo lists its albums.
    const setAlbumPhotos = (albumUid: string, photoUids: string[], coverUid?: string) => {
        const album = nodes.get(albumUid);
        if (!album?.album) {
            throw new Error(`Unknown album ${albumUid}`);
        }
        albumPhotos.set(albumUid, photoUids);
        nodes.set(albumUid, {
            ...album,
            album: {
                ...album.album,
                photoCount: photoUids.length,
                coverPhotoNodeUid: coverUid ?? album.album.coverPhotoNodeUid ?? photoUids[0],
                lastActivityTime: new Date(),
            },
        });
        for (const photoUid of photoUids) {
            const photo = nodes.get(photoUid);
            if (photo?.photo && !photo.photo.albums.some((entry) => entry.nodeUid === albumUid)) {
                const albums = [...photo.photo.albums, { nodeUid: albumUid, additionTime: new Date() }];
                nodes.set(photoUid, { ...photo, photo: { ...photo.photo, albums } });
            }
        }
    };
    for (const [key, album] of Object.entries(config.albums ?? {})) {
        const uid = `${VOLUME_ID}~album-${key}`;
        setAlbumPhotos(
            uid,
            (album.photos ?? []).map((photoKey) => `${VOLUME_ID}~${photoKey}`)
        );
        // Set up as it was before the test: no activity since.
        const node = nodes.get(uid);
        if (node?.album) {
            nodes.set(uid, { ...node, album: { ...node.album, lastActivityTime: new Date('2024-01-01T00:00:00Z') } });
        }
    }
    const albums = () => [...nodes.values()].filter((node) => node.type === NodeType.Album && !node.trashTime);
    // As the backend: saving a photo of an album, or marking it as a favorite, moves it to the timeline.
    const moveToTimeline = (node: PhotoNode): PhotoNode => ({ ...node, parentUid: root.uid });
    let createdAlbums = 0;

    const photos = new FakeDrivePhotosClient();
    photos.getMyPhotosRootFolder = async () => root;
    photos.getNode = getNode;
    // As the app's album URLs: `/photos/albums/<share id>/album/<node id>`. As the Drive fake, an unknown share fails
    // as the backend does (400, 2061).
    photos.getNodeUid = async (shareId, nodeId) => {
        if (shareId !== root.deprecatedShareId) {
            throw Object.assign(new ServerError('Invalid ID'), { code: 2061, statusCode: 400 });
        }
        return `${VOLUME_ID}~${nodeId}`;
    };
    photos.iterateNodes = async function* (uids) {
        for (const uid of uids) {
            yield await getNode(uid);
        }
    };
    photos.iterateTimeline = async function* () {
        for (const node of timeline()) {
            if (node.photo) {
                yield { nodeUid: node.uid, captureTime: node.photo.captureTime, tags: node.photo.tags };
            }
        }
    };
    // As the SDK for a photo without one.
    photos.iterateThumbnails = async function* (uids) {
        for (const uid of uids.map(uidOf)) {
            yield withoutThumbnail.has(uid)
                ? { nodeUid: uid, ok: false, error: 'This item has no image preview' }
                : { nodeUid: uid, ok: true, thumbnail: Uint8Array.from(THUMBNAIL) };
        }
    };
    photos.updatePhotos = async function* (updates) {
        for (const { nodeUid, tagsToAdd = [], tagsToRemove = [] } of updates) {
            yield await updateNode(nodeUid, (node) => {
                if (!node.photo) {
                    return node;
                }
                const tags = [...node.photo.tags, ...tagsToAdd].filter((tag) => !tagsToRemove.includes(tag));
                const updated = { ...node, photo: { ...node.photo, tags: [...new Set(tags)] } };
                return tagsToAdd.includes(PhotoTag.Favorites) ? moveToTimeline(updated) : updated;
            });
        }
    };
    // The user has no invitation.
    photos.iterateInvitations = async function* () {
        yield* [];
    };
    // Nothing is shared with the user.
    photos.iterateSharedWithMeNodeUids = async function* () {
        yield* [];
    };
    // As the SDK: sorted by last activity, most recent first.
    photos.experimental.iterateAlbumUids = async function* () {
        const sorted = albums().sort(
            (a, b) => (b.album?.lastActivityTime.getTime() ?? 0) - (a.album?.lastActivityTime.getTime() ?? 0)
        );
        for (const album of sorted) {
            yield album.uid;
        }
    };
    photos.iterateAlbum = async function* (album) {
        const albumUid = uidOf(album);
        const items = (albumPhotos.get(albumUid) ?? []).map((uid) => nodes.get(uid)).filter((node) => node?.photo);
        for (const node of (items as PhotoNode[]).sort(byCaptureTime)) {
            if (node.photo && !node.trashTime) {
                yield { nodeUid: node.uid, captureTime: node.photo.captureTime };
            }
        }
    };
    photos.createAlbum = async (name) => {
        createdAlbums += 1;
        const now = new Date();
        const album = createAlbumNode(`${VOLUME_ID}~album-new-${createdAlbums}`, name, {
            creationTime: now,
            modificationTime: now,
            album: { photoCount: 0, lastActivityTime: now },
        });
        nodes.set(album.uid, album);
        albumPhotos.set(album.uid, []);
        return album;
    };
    photos.updateAlbum = async (album, { name, coverPhotoNodeUid }) => {
        const node = await getNode(album);
        if (name !== undefined) {
            nodes.set(node.uid, { ...node, name: { ok: true, value: name } });
        }
        if (coverPhotoNodeUid) {
            setAlbumPhotos(node.uid, albumPhotos.get(node.uid) ?? [], uidOf(coverPhotoNodeUid));
        }
        return getNode(node.uid);
    };
    // As the backend: albums can share a name.
    photos.renameNode = async (node, name) => {
        await updateNode(node, (current) => ({ ...current, name: { ok: true, value: name } }));
        return getNode(node);
    };
    photos.addPhotosToAlbum = async function* (album, photoUids) {
        const albumUid = uidOf(album);
        const current = albumPhotos.get(albumUid) ?? [];
        const uids = photoUids.map(uidOf);
        if (uids.some((uid) => current.includes(uid))) {
            throw new Error('Adding a photo already in the album is not served yet: stub addPhotosToAlbum in the test');
        }
        setAlbumPhotos(albumUid, [...current, ...uids]);
        for (const uid of uids) {
            yield { uid, ok: true };
        }
    };
    photos.savePhotosToTimeline = async function* (photoUids) {
        for (const uid of photoUids) {
            yield await updateNode(uid, moveToTimeline);
        }
    };
    // The content of every photo is its thumbnail, a real image the preview shows. The SDK leaves the stream open.
    photos.getFileDownloader = async (node) => {
        await getNode(node);
        const downloadToStream: FileDownloader['downloadToStream'] = (stream, onProgress) => {
            const writer = stream.getWriter();
            const writing = (async () => {
                try {
                    await writer.write(Uint8Array.from(THUMBNAIL));
                    onProgress?.(THUMBNAIL.length);
                } finally {
                    writer.releaseLock();
                }
            })();
            return {
                pause: () => {},
                resume: () => {},
                completion: () => writing,
                isDownloadCompleteWithSignatureIssues: () => false,
            };
        };
        return {
            getClaimedSizeInBytes: () => THUMBNAIL.length,
            downloadToStream,
            unsafeDownloadToStream: downloadToStream,
            getSeekableStream: () => {
                throw new Error('A seekable stream is not served yet: stub getFileDownloader in the test');
            },
        };
    };
    photos.getSharingInfo = async (node) => {
        const found = await getNode(node);
        if (!found.isShared) {
            return undefined;
        }
        const member = {
            uid: `${found.uid}~member`,
            invitationTime: new Date('2024-01-01T00:00:00Z'),
            addedByEmail: { ok: true as const, value: author },
            inviteeEmail: 'member@example.com',
            role: MemberRole.Editor,
        };
        return { protonInvitations: [], nonProtonInvitations: [], members: [member], editorsCanShare: false };
    };
    photos.subscribeToTreeEvents = async () => ({ dispose: () => {}, getLatestEventId: () => null });
    photos.subscribeToDriveEvents = async () => ({ dispose: () => {}, getLatestEventId: () => null });

    return photos;
};
