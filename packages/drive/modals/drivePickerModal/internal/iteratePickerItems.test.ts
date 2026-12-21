import { createMockNodeEntity } from '../../../modules/testing';
import type { Device, NodeEntity } from '../../../sdk';
import { NodeType } from '../../../sdk';
import { type FilePickerDrive, iteratePickerItems, toPickerItem } from './iteratePickerItems';
import { FilePickerLocation } from './types';

async function* iterate<T>(values: T[]): AsyncGenerator<T> {
    for (const value of values) {
        yield value;
    }
}

const file = createMockNodeEntity({
    uid: 'file',
    name: { ok: true, value: 'Invoice.pdf' },
    type: NodeType.File,
    mediaType: 'application/pdf',
    totalStorageSize: 999,
    activeRevision: {
        ...(createMockNodeEntity().activeRevision as NonNullable<NodeEntity['activeRevision']>),
        claimedSize: 214,
        claimedModificationTime: new Date('2026-11-02T00:00:00Z'),
    },
});
const folder = createMockNodeEntity({ uid: 'folder', name: { ok: true, value: 'Documents' }, type: NodeType.Folder });
const membership = { role: 'viewer', inviteTime: new Date('2026-11-01T00:00:00Z') } as NodeEntity['membership'];
const sharedFolder = createMockNodeEntity({
    uid: 'shared',
    name: { ok: true, value: 'Team' },
    type: NodeType.Folder,
    membership,
});
// Reachable only through a public link session, once its direct share was removed.
const unshared = createMockNodeEntity({ uid: 'unshared', type: NodeType.Folder, membership: undefined });
const forged = createMockNodeEntity({
    uid: 'forged',
    type: NodeType.File,
    nameAuthor: { ok: false, error: { claimedAuthor: 'someone', error: 'bad signature' } } as NodeEntity['nameAuthor'],
});
const trashed = createMockNodeEntity({ uid: 'trashed', trashTime: new Date() });
const photo = createMockNodeEntity({ uid: 'photo', type: NodeType.Photo });

const nodesByUid = new Map<string, NodeEntity>(
    [file, folder, sharedFolder, unshared, forged, trashed, photo].map((node) => [node.uid, node])
);

/** Resolves UIDs like the SDK: the nodes the test knows about, in order. */
const iterateNodes = (uids: string[]) => iterate(uids.map((uid) => nodesByUid.get(uid) as NodeEntity));

const makeDrive = (overrides: Partial<FilePickerDrive> = {}): FilePickerDrive => ({
    getMyFilesRootFolder: vi.fn(async () => createMockNodeEntity({ uid: 'root', type: NodeType.Folder })),
    iterateFolderChildrenNodeUids: vi.fn(() => iterate(['file', 'folder', 'trashed', 'photo'])),
    iterateSharedWithMeNodeUids: vi.fn(() => iterate(['shared', 'unshared'])),
    iterateNodes: vi.fn(iterateNodes) as unknown as FilePickerDrive['iterateNodes'],
    iterateDevices: vi.fn(() =>
        iterate<Device>([
            {
                uid: 'device',
                name: { ok: true, value: 'MacBook Pro' },
                rootFolderUid: 'device-root',
                creationTime: new Date('2026-01-01T00:00:00Z'),
                lastSyncTime: new Date('2026-11-20T00:00:00Z'),
            } as Device,
        ])
    ),
    ...overrides,
});

const signal = new AbortController().signal;

const loadPickerItems = async (...args: Parameters<typeof iteratePickerItems>) => {
    const items = [];
    for await (const item of iteratePickerItems(...args)) {
        items.push(item);
    }
    return items;
};

describe('iteratePickerItems', () => {
    it('lists the My files root, without trashed nodes or photos', async () => {
        const drive = makeDrive();
        const items = await loadPickerItems(drive, { location: FilePickerLocation.MyFiles, crumbs: [] }, signal);

        expect(drive.iterateFolderChildrenNodeUids).toHaveBeenCalledWith('root', undefined, signal);
        expect(items).toEqual([
            {
                uid: 'file',
                name: 'Invoice.pdf',
                type: NodeType.File,
                mediaType: 'application/pdf',
                size: 214,
                modificationTime: new Date('2026-11-02T00:00:00Z'),
                revisionUid: file.activeRevision?.uid,
                hasSignatureIssues: false,
                isViewOnly: false,
            },
            expect.objectContaining({ uid: 'folder', name: 'Documents', type: NodeType.Folder, size: undefined }),
        ]);
    });

    it('replaces right-to-left override characters in names, like the Drive explorer', async () => {
        const spoofed = createMockNodeEntity({
            uid: 'spoofed',
            type: NodeType.File,
            name: { ok: true, value: 'invoice\u202Efdp.exe' },
        });
        const drive = makeDrive({
            iterateFolderChildrenNodeUids: vi.fn(() => iterate(['spoofed'])),
            iterateNodes: vi.fn(() => iterate([spoofed])) as unknown as FilePickerDrive['iterateNodes'],
        });
        const items = await loadPickerItems(drive, { location: FilePickerLocation.MyFiles, crumbs: [] }, signal);

        expect(items[0].name).toBe('invoice_fdp.exe');
    });

    it('yields the items before a failing child, then throws', async () => {
        const error = new Error('child failed');
        const drive = makeDrive({
            iterateNodes: vi.fn(async function* () {
                yield file;
                throw error;
            }) as unknown as FilePickerDrive['iterateNodes'],
        });
        const items: string[] = [];

        const run = async () => {
            for await (const item of iteratePickerItems(
                drive,
                { location: FilePickerLocation.MyFiles, crumbs: [] },
                signal
            )) {
                items.push(item.uid);
            }
        };

        await expect(run()).rejects.toThrow('Some items could not be loaded');
        expect(items).toEqual(['file']);
    });

    it('lists the last opened folder of the path', async () => {
        const drive = makeDrive();
        await loadPickerItems(
            drive,
            {
                location: FilePickerLocation.SharedWithMe,
                crumbs: [
                    { uid: 'a', name: 'A' },
                    { uid: 'b', name: 'B' },
                ],
            },
            signal
        );

        expect(drive.iterateFolderChildrenNodeUids).toHaveBeenCalledWith('b', undefined, signal);
        expect(drive.iterateSharedWithMeNodeUids).not.toHaveBeenCalled();
    });

    it('lists nodes shared with me, without those that lost their membership, like the Drive app', async () => {
        const items = await loadPickerItems(
            makeDrive(),
            { location: FilePickerLocation.SharedWithMe, crumbs: [] },
            signal
        );
        expect(items.map(({ uid }) => uid)).toEqual(['shared']);
    });

    it('flags a node whose signature did not verify', () => {
        expect(toPickerItem(forged)?.hasSignatureIssues).toBe(true);
        expect(toPickerItem(file)?.hasSignatureIssues).toBe(false);
    });

    it('lists devices as folders opening their root', async () => {
        const items = await loadPickerItems(makeDrive(), { location: FilePickerLocation.Devices, crumbs: [] }, signal);
        expect(items).toEqual([
            {
                uid: 'device-root',
                name: 'MacBook Pro',
                type: NodeType.Folder,
                modificationTime: new Date('2026-11-20T00:00:00Z'),
                hasSignatureIssues: false,
            },
        ]);
    });

    describe('size', () => {
        const withSizes = (claimedSize: number | undefined, storageSize: number, total: number) =>
            createMockNodeEntity({
                type: NodeType.File,
                totalStorageSize: total,
                activeRevision: {
                    ...(createMockNodeEntity().activeRevision as NonNullable<NodeEntity['activeRevision']>),
                    claimedSize,
                    storageSize,
                },
            });

        // Like the Drive app's file size: the total of all the revisions would show a file N times its size.
        it.each([
            ['the claimed size first', withSizes(10, 20, 90), 10],
            ['the stored size of the active revision without a claimed size', withSizes(undefined, 20, 90), 20],
            ['the total only when the revision has no size', withSizes(undefined, 0, 90), 90],
        ])('uses %s', (_, node, size) => {
            expect(toPickerItem(node)?.size).toBe(size);
        });
    });
});
