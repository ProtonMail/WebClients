import type { FileDownloader, NodeEntity, NodeOrUid, NodeResult, PhotoNode } from '@protontech/drive-sdk';

import { NodeType, PhotoTag } from '../../../sdk';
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
    thumbnail?: false;
};
export type FakePhotosConfig = {
    photos?: Record<string, FakePhoto>;
};

const VOLUME_ID = 'photos';
// A 1x1 PNG: every photo has the same thumbnail.
const THUMBNAIL = Uint8Array.from(
    atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
    (char) => char.charCodeAt(0)
);

const uidOf = (node: NodeOrUid) => (typeof node === 'string' ? node : node.uid);

/**
 * A fake Photos client serving `config`: the timeline, newest first, and the photos' tags.
 * Photo uids are `photos~<key>`, the root is `photos~root`. Every photo has the same 1x1 thumbnail.
 * Tag changes are kept, so the UI shows them. Anything else throws: stub it on the client in the test.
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
    for (const [key, photo] of Object.entries(config.photos ?? {})) {
        const uid = `${VOLUME_ID}~${key}`;
        const node = createMockNodeEntity({
            uid,
            parentUid: root.uid,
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
    // As the SDK: the timeline is sorted by capture time, newest first.
    const timeline = () =>
        [...nodes.values()]
            .filter((node) => node.photo && node.parentUid === root.uid && !node.trashTime)
            .sort((a, b) => (b.photo?.captureTime.getTime() ?? 0) - (a.photo?.captureTime.getTime() ?? 0));

    const photos = new FakeDrivePhotosClient();
    photos.getMyPhotosRootFolder = async () => root;
    photos.getNode = getNode;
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
                return { ...node, photo: { ...node.photo, tags: [...new Set(tags)] } };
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
    photos.subscribeToTreeEvents = async () => ({ dispose: () => {}, getLatestEventId: () => null });
    photos.subscribeToDriveEvents = async () => ({ dispose: () => {}, getLatestEventId: () => null });

    return photos;
};
