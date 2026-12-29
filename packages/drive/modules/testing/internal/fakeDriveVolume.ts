import type { EventScheduler, NodeEntity, NodeOrUid } from '@protontech/drive-sdk';

import {
    type Device,
    DeviceType,
    MemberRole,
    NodeType,
    NodeWithSameNameExistsValidationError,
    ServerError,
    ValidationError,
} from '../../../sdk';
import { NotificationsText } from '../pageObjects';
import { createFakeDownloads } from './fakeDownloads';
import { FakeDriveClient, FakeDrivePhotosClient } from './fakeDriveClients';
import { serveRevisions } from './fakeRevisions';
import { createFakeSharing } from './fakeSharing';
import { serveTrash } from './fakeTrash';
import { serveUploads } from './fakeUploads';
import { createMockNodeEntity } from './nodeEntity';

/**
 * One item of a fake volume, in the shape of the e2e `volumeConfig` (quark), so a migrated e2e test keeps its data.
 * An item with `children` is a folder.
 *
 * NOTE: a hand-made copy of quark's `VolumeConfig` (`@tpe/quark-client`, used by tests/drive). It is not imported
 * because `@tpe/quark-client` is internal and needs Playwright, while packages/drive is mirrored publicly.
 * If quark ships its config types as a public, dependency-free package, switch to them.
 */
export type FakeVolumeItem = {
    name: string;
    mime?: string;
    state?: 'Trashed';
    /** File size, as quark takes it: `{ type: 'size', size: '15KB' }`. Without it, a file is 1 KB. */
    content?: { type: 'empty' } | { type: 'size'; size: string } | { type: 'text'; value: string };
    /**
     * Shared by public link, as quark takes it: `{ shareUrl: { permission: 'read' } }`, and with members who accepted,
     * as quark's `members` but by email (quark takes the invitee's user name and password).
     */
    share?: { shareUrl?: FakeShareUrl; members?: FakeShareMemberConfig[] };
    /** Shared by another user with this role: in Shared with me instead of My files. Top level only. */
    sharedWithMe?: 'read' | 'read_write';
    /**
     * Earlier versions of a file: when each was uploaded (`'2023-06-15T12:00:00Z'`), before the file itself
     * (2024-01-01), and its size as `content` says (the file's by default). Not in quark: the e2e tests upload the
     * file again to make one.
     */
    revisions?: readonly { creationTime: string; content?: FakeVolumeItem['content'] }[];
    children?: Record<string, FakeVolumeItem>;
};
/** A member of a share, as quark's `share.members` with `permissions`, by the email the sharing modal lists. */
export type FakeShareMemberConfig = { email: string; permissions: 'read' | 'read_write' };
/** A computer, at the top level of the config: quark's device with its synced folders (`folders`). */
type FakeVolumeDevice = {
    type: 'windows' | 'mac' | 'linux';
    synced?: boolean;
    /** Device name, also the name of its root folder. Quark's default is `RootFolder`. */
    name?: string;
    folders: Record<string, FakeVolumeItem>;
};
export type FakeVolumeConfig = Record<string, FakeVolumeItem | FakeVolumeDevice>;
/** A public link, in quark's shape. `expiresIn` is in seconds from now, `0` for an expired link. */
export type FakeShareUrl = {
    permission?: 'read' | 'read_write';
    permissions?: 'read' | 'read_write';
    expiresIn?: number;
    password?: string;
};

const DEVICE_TYPES = { windows: DeviceType.Windows, mac: DeviceType.MacOS, linux: DeviceType.Linux };

const VOLUME_ID = 'volume';
const uidOf = (node: NodeOrUid) => (typeof node === 'string' ? node : node.uid);
const nameOf = (node: NodeEntity) => (node.name.ok ? node.name.value : undefined);

const UNITS = ['B', 'KB', 'MB', 'GB'];
const sizeOf = (content: FakeVolumeItem['content']) => {
    if (!content) {
        return 1024;
    }
    if (content.type === 'empty') {
        return 0;
    }
    if (content.type === 'text') {
        return new TextEncoder().encode(content.value).length;
    }
    const [, value, unit] = /^([\d.]+)\s*(B|KB|MB|GB)$/.exec(content.size) ?? [];
    if (!value || !unit) {
        throw new Error(`Unsupported size ${content.size}`);
    }
    return Math.round(Number(value) * 1024 ** UNITS.indexOf(unit));
};

/**
 * A fake Drive client serving My files, the folders shared with the user and the computers from `config`.
 * Node uids are `volume~<path of config keys>` (`volume~folder.file2`), the root is `volume~root`.
 * A device `<key>` has the uid `device~<key>`, the share `device-<key>` and the root folder `volume~<key>`.
 * Moves, copies, trash and new folders follow the backend rules and errors, a rename to a name taken in the folder fails as the backend does,
 * items with `state: 'Trashed'` are listed in the trash, devices are listed and removed with their folders and links,
 * public links are served as the SDK does, uploads as `serveUploads` says, within `availableSpace` when set.
 * The members of a share are served as the SDK does, with their role changes and removals.
 * The role of a `sharedWithMe` folder is not enforced on writes, and created or copied nodes don't take it.
 * `photos` serves an empty Photos root, which the app loads on start.
 * File versions (`revisions` of a file) are served as `serveRevisions` says.
 * Downloads serve zero-filled files of the configured size.
 * Anything else throws: stub it on `drive` or `photos` in the test.
 */
export const createFakeDriveVolume = (
    config: FakeVolumeConfig = {},
    {
        author = 'user@example.com',
        availableSpace,
    }: {
        author?: string;
        /** Bytes the user can still upload, as the backend's quota; unlimited by default. */
        availableSpace?: number;
    } = {}
) => {
    const signedByAuthor: NodeEntity['keyAuthor'] = { ok: true, value: author };
    const createFolderNode = (fields: Partial<NodeEntity>) =>
        createMockNodeEntity({
            keyAuthor: signedByAuthor,
            nameAuthor: signedByAuthor,
            type: NodeType.Folder,
            mediaType: undefined,
            activeRevision: undefined,
            ...fields,
        });
    const createFileNode = (fields: Partial<NodeEntity>, size: number) => {
        const node = createMockNodeEntity({ keyAuthor: signedByAuthor, nameAuthor: signedByAuthor, ...fields });
        const activeRevision = node.activeRevision && {
            ...node.activeRevision,
            uid: `${node.uid}~revision`,
            storageSize: size,
            contentAuthor: node.keyAuthor,
        };
        return { ...node, activeRevision };
    };

    const root = createFolderNode({
        uid: `${VOLUME_ID}~root`,
        name: { ok: true, value: 'root' },
        deprecatedShareId: 'share',
    });
    const nodes = new Map<string, NodeEntity>([[root.uid, root]]);
    const sharing = createFakeSharing({ author });
    const { setMembers, setUrlAccess, withSharing } = sharing;

    const drive = new FakeDriveClient();
    const revisions = serveRevisions(drive, nodes);

    // As the SDK: a share's root carries the user's role and membership, and what is in it inherits the role.
    const getMemberFields = ({ sharedWithMe }: FakeVolumeItem, parentUid: string | undefined) => {
        if (sharedWithMe) {
            const role = sharedWithMe === 'read_write' ? MemberRole.Editor : MemberRole.Viewer;
            const sharedBy: NodeEntity['keyAuthor'] = { ok: true, value: 'owner@example.com' };
            const inviteTime = new Date('2024-01-01T00:00:00Z');
            return { directRole: role, membership: { role, sharedBy, inviteTime, acceptedBy: signedByAuthor } };
        }
        return parentUid && nodes.get(parentUid)?.directRole !== MemberRole.Admin
            ? { directRole: MemberRole.Inherited }
            : {};
    };
    const addItems = (items: Record<string, FakeVolumeItem>, parentUid: string | undefined, path: string) => {
        for (const [key, item] of Object.entries(items)) {
            const itemPath = path ? `${path}.${key}` : key;
            const fields = {
                uid: `${VOLUME_ID}~${itemPath}`,
                parentUid,
                name: { ok: true, value: item.name },
                trashTime: item.state === 'Trashed' ? new Date('2024-02-01T00:00:00Z') : undefined,
                ...getMemberFields(item, parentUid),
            } satisfies Partial<NodeEntity>;
            const node = item.children
                ? createFolderNode(fields)
                : createFileNode(
                      { ...fields, mediaType: item.mime ?? 'application/octet-stream' },
                      sizeOf(item.content)
                  );
            nodes.set(node.uid, node);
            if (item.share?.members) {
                setMembers(
                    node.uid,
                    item.share.members.map(({ email, permissions }) => ({
                        email,
                        role: permissions === 'read_write' ? MemberRole.Editor : MemberRole.Viewer,
                    }))
                );
            }
            if (item.share?.shareUrl) {
                const { permission, permissions, expiresIn, password } = item.share.shareUrl;
                setUrlAccess(node.uid, {
                    role: (permission ?? permissions) === 'read_write' ? MemberRole.Editor : MemberRole.Viewer,
                    customPassword: password,
                    expiration: expiresIn === undefined ? undefined : new Date(Date.now() + expiresIn * 1000),
                });
            }
            item.revisions?.forEach(({ creationTime, content }, index) => {
                if (node.activeRevision) {
                    revisions.supersede(node.uid, {
                        ...node.activeRevision,
                        uid: `${node.uid}~revision-${index + 1}`,
                        creationTime: new Date(creationTime),
                        storageSize: content ? sizeOf(content) : node.activeRevision.storageSize,
                    });
                }
            });
            if (item.children) {
                addItems(item.children, node.uid, itemPath);
            }
        }
    };
    const devices = new Map<string, Device>();
    for (const [key, item] of Object.entries(config)) {
        if (!('folders' in item)) {
            addItems({ [key]: item }, item.sharedWithMe ? undefined : root.uid, '');
            continue;
        }
        const name = item.name ?? 'RootFolder';
        const shareId = `device-${key}`;
        const deviceRoot = createFolderNode({
            uid: `${VOLUME_ID}~${key}`,
            name: { ok: true, value: name },
            deprecatedShareId: shareId,
        });
        nodes.set(deviceRoot.uid, deviceRoot);
        addItems(item.folders, deviceRoot.uid, key);
        devices.set(`device~${key}`, {
            uid: `device~${key}`,
            type: DEVICE_TYPES[item.type],
            name: { ok: true, value: name },
            rootFolderUid: deviceRoot.uid,
            creationTime: new Date('2024-01-01T00:00:00Z'),
            lastSyncTime: item.synced ? new Date('2024-01-01T01:00:00Z') : undefined,
            shareId,
        });
    }

    const getNode = async (node: NodeOrUid) => {
        const found = nodes.get(uidOf(node));
        if (!found) {
            throw new Error(`Unknown node ${uidOf(node)}`);
        }
        return withSharing(found);
    };
    const childrenOf = (parent: NodeOrUid, type?: NodeType) =>
        [...nodes.values()]
            .filter((node) => node.parentUid === uidOf(parent) && !node.trashTime && (!type || node.type === type))
            .map(withSharing);
    const findChild = (parentUid: string, name: string | undefined) =>
        childrenOf(parentUid).find((child) => nameOf(child) === name);

    const shareIds = new Set([root.deprecatedShareId, ...[...devices.values()].map((device) => device.shareId)]);

    drive.getMyFilesRootFolder = async () => root;
    drive.getNode = getNode;
    // As the app's URLs: `/<share id>/folder/<node id>`. The SDK only loads the share, so any node id gives a uid.
    // An unknown share fails as the backend does with an id it cannot read (400, 2061). The SDK throws an
    // `APICodeError`, which it does not export: this is its parent class, with the same message and code.
    drive.getNodeUid = async (shareId, nodeId) => {
        if (!shareIds.has(shareId)) {
            throw Object.assign(new ServerError('Invalid ID'), { code: 2061, statusCode: 400 });
        }
        return `${VOLUME_ID}~${nodeId}`;
    };
    drive.getNodeHierarchy = async (node) => {
        const hierarchy = [await getNode(node)];
        while (hierarchy[0].parentUid) {
            hierarchy.unshift(await getNode(hierarchy[0].parentUid));
        }
        return hierarchy;
    };
    drive.iterateNodes = async function* (uids) {
        for (const uid of uids) {
            yield await getNode(uid);
        }
    };
    drive.iterateFolderChildren = async function* (parent, filterOptions) {
        yield* childrenOf(parent, filterOptions?.type);
    };
    drive.iterateFolderChildrenNodeUids = async function* (parent, filterOptions) {
        for (const node of childrenOf(parent, filterOptions?.type)) {
            yield node.uid;
        }
    };
    const isSelfOrAncestor = async (uid: string, of: string) =>
        (await drive.getNodeHierarchy(of)).some((node) => node.uid === uid);
    // Errors of the SDK (non-folder target) and of the move endpoint (2000, 2500), yielded as the SDK does.
    drive.moveNodes = async function* (uids, newParent) {
        const target = await getNode(newParent);
        const newParentUid = target.uid;
        for (const uid of uids.map(uidOf)) {
            const node = await getNode(uid);
            const existing = findChild(newParentUid, nameOf(node));
            if (target.type !== NodeType.Folder) {
                yield { uid, ok: false, error: new ValidationError('Moving item to a non-folder is not allowed') };
            } else if (await isSelfOrAncestor(uid, newParentUid)) {
                yield { uid, ok: false, error: new ValidationError('Cannot move a folder into a sub-folder', 2000) };
            } else if (existing) {
                const error = new NodeWithSameNameExistsValidationError(
                    NotificationsText.errorSameNameMove,
                    2500,
                    existing.uid
                );
                yield { uid, ok: false, error };
            } else {
                nodes.set(uid, { ...node, parentUid: newParentUid });
                yield { uid, ok: true };
            }
        }
    };
    drive.renameNode = async (nodeOrUid, newName) => {
        const node = await getNode(nodeOrUid);
        const existing = childrenOf(node.parentUid ?? '').find(
            (child) => child.uid !== node.uid && nameOf(child) === newName
        );
        if (existing) {
            throw new NodeWithSameNameExistsValidationError(NotificationsText.errorSameName, 2500, existing.uid);
        }
        throw new Error('A rename that succeeds is not served yet: stub drive.renameNode in the test');
    };
    drive.iterateTrashedNodeUids = async function* () {
        for (const node of nodes.values()) {
            if (node.trashTime) {
                yield node.uid;
            }
        }
    };
    drive.iterateSharedWithMeNodeUids = async function* () {
        for (const node of nodes.values()) {
            if (node.membership && !node.trashTime) {
                yield node.uid;
            }
        }
    };
    drive.iterateDevices = async function* () {
        yield* devices.values();
    };
    let nextFolderId = 1;
    drive.createFolder = async (parent, name, modificationTime) => {
        // As the SDK's validateNodeName.
        if (!name) {
            throw new ValidationError('Name must not be empty');
        }
        if (name.length > 255) {
            throw new ValidationError('Name must be 255 characters long at most');
        }
        const parentNode = await getNode(parent);
        if (parentNode.type !== NodeType.Folder) {
            throw new ValidationError('Creating folders in non-folders is not allowed');
        }
        const parentUid = parentNode.uid;
        const existing = findChild(parentUid, name);
        if (existing) {
            throw new NodeWithSameNameExistsValidationError(
                'A file or folder with that name already exists',
                2500,
                existing.uid
            );
        }
        // Seeded items can use any key, including new-1.
        let uid: string;
        do {
            uid = `${VOLUME_ID}~new-${nextFolderId}`;
            nextFolderId += 1;
        } while (nodes.has(uid));
        const folder = createFolderNode({
            uid,
            parentUid,
            name: { ok: true, value: name },
            creationTime: new Date(),
            modificationTime: modificationTime ?? new Date(),
        });
        nodes.set(folder.uid, folder);
        return withSharing(folder);
    };
    drive.deleteDevice = async (device) => {
        const uid = typeof device === 'string' ? device : device.uid;
        const removed = devices.get(uid);
        // As the backend (422, 2501) for a device it does not have or already removed. The SDK throws a
        // `NotFoundAPIError`, which it does not export: this is its parent class, with the same message and code.
        if (!removed) {
            throw new ValidationError('Device not found', 2501);
        }
        devices.delete(uid);
        shareIds.delete(removed.shareId);
        // As the backend: the device's share, root folder and everything in it go too, with their links.
        const removeFolder = (folderUid: string) => {
            nodes.delete(folderUid);
            sharing.forget(folderUid);
            for (const node of [...nodes.values()].filter((child) => child.parentUid === folderUid)) {
                removeFolder(node.uid);
            }
        };
        removeFolder(removed.rootFolderUid);
    };
    // A copy of `node` and everything inside it, under `parentUid`: returns the copy's uid.
    const copyTree = (node: NodeEntity, parentUid: string, name: string | undefined): string => {
        const copy = {
            ...node,
            uid: `${VOLUME_ID}~created${nodes.size}`,
            parentUid,
            name: { ok: true as const, value: name ?? '' },
        };
        const children = [...nodes.values()].filter((child) => child.parentUid === node.uid && !child.trashTime);
        nodes.set(copy.uid, copy);
        for (const child of children) {
            copyTree(child, copy.uid, nameOf(child));
        }
        return copy.uid;
    };
    // Errors of the SDK (non-folder target) and of the copy endpoint (2500), yielded as the SDK does.
    drive.copyNodes = async function* (items, newParent) {
        const target = await getNode(newParent);
        for (const item of items) {
            const node = await getNode(uidOf(item as NodeOrUid));
            const uid = node.uid;
            const name = typeof item !== 'string' && typeof item.name === 'string' ? item.name : nameOf(node);
            const existing = findChild(target.uid, name);
            if (target.type !== NodeType.Folder) {
                yield { uid, ok: false, error: new ValidationError('Copying item to a non-folder is not allowed') };
            } else if (existing) {
                const error = new NodeWithSameNameExistsValidationError(
                    'A file or folder with this name already exists',
                    2500,
                    existing.uid
                );
                yield { uid, ok: false, error };
            } else {
                yield { uid, ok: true, newUid: copyTree(node, target.uid, name) };
            }
        }
    };
    // "Name (1).ext", "Name (2).ext"… like the SDK: the first name not taken in the folder.
    drive.getAvailableName = async (parent, name, nodeType) => {
        const parentUid = uidOf(parent);
        const dot = nodeType === NodeType.Folder ? -1 : name.lastIndexOf('.');
        const [base, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
        let candidate = name;
        for (let index = 1; findChild(parentUid, candidate); index++) {
            candidate = `${base} (${index})${extension}`;
        }
        return candidate;
    };
    drive.trashNodes = async function* (uids) {
        for (const uid of uids.map(uidOf)) {
            const node = await getNode(uid);
            nodes.set(uid, { ...node, trashTime: new Date() });
            yield { uid, ok: true };
        }
    };
    drive.getSharingInfo = async (node) => sharing.getSharingInfo(uidOf(node));
    drive.shareNode = async (node, settings) => sharing.shareNode((await getNode(node)).uid, settings);
    drive.unshareNode = async (node, settings) => sharing.unshareNode((await getNode(node)).uid, settings);
    drive.subscribeToTreeEvents = async () => ({ dispose: () => {}, getLatestEventId: () => null });
    drive.subscribeToDriveEvents = async () => ({ dispose: () => {}, getLatestEventId: () => null });
    const { downloads, createDownloader } = createFakeDownloads();
    drive.getFileDownloader = async (node, signal) => createDownloader(await getNode(node), signal);
    drive.getFileRevisionDownloader = async (revisionUid, signal) => {
        const found = revisions.findRevision(revisionUid);
        if (!found) {
            throw new ValidationError('Revision not found', 2501);
        }
        return createDownloader({ ...found.node, activeRevision: found.revision }, signal);
    };
    // No invitation yet: the sidebar loads them on start.
    drive.iterateInvitations = async function* () {
        yield* [];
    };
    // Shared by me: the nodes with a share, in the order they were shared.
    drive.iterateSharedNodeUids = async function* () {
        yield* sharing.uids();
    };
    // Inert: no events are produced.
    drive.getEventScheduler = async () =>
        ({
            addScope: () => {},
            removeScope: () => {},
            setForeground: () => {},
            setBackground: () => {},
        }) as unknown as EventScheduler;
    drive.iterateEvents = async function* () {
        yield* [];
    };

    const photos = new FakeDrivePhotosClient();
    const photosRoot = createFolderNode({
        uid: 'photos~root',
        name: { ok: true, value: 'root' },
        deprecatedShareId: 'photos-share',
    });
    photos.getMyPhotosRootFolder = async () => photosRoot;
    photos.subscribeToTreeEvents = async () => ({ dispose: () => {}, getLatestEventId: () => null });
    photos.iterateInvitations = async function* () {
        yield* [];
    };
    photos.iterateSharedNodeUids = async function* () {
        yield* [];
    };
    photos.subscribeToDriveEvents = async () => ({ dispose: () => {}, getLatestEventId: () => null });

    serveTrash(drive, photos, nodes);

    serveUploads(drive, {
        volumeId: VOLUME_ID,
        getNode,
        findChild,
        hasNode: (uid) => nodes.has(uid),
        // A new revision keeps the one it replaces as an earlier version.
        setNode: (node) => {
            const replaced = nodes.get(node.uid)?.activeRevision;
            if (replaced && replaced.uid !== node.activeRevision?.uid) {
                revisions.supersede(node.uid, replaced);
            }
            nodes.set(node.uid, node);
        },
        createFileNode,
        availableSpace,
    });

    return { drive, photos, root, downloads };
};
