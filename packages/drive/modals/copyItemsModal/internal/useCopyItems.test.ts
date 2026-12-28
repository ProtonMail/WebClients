import { renderHook } from '@testing-library/react';

import { BusDriverEventName } from '../../../modules/busDriver';
import { NodeType, NodeWithSameNameExistsValidationError, ValidationError, generateNodeUid } from '../../../sdk';
import { useCopyItems } from './useCopyItems';

const mockCopyNodes = vi.fn();
const mockGetAvailableName = vi.fn();
const mockTrashNodes = vi.fn();
const mockEmit = vi.fn();
const mockShowCopiedItemsNotifications = vi.fn();

const drive = {
    copyNodes: mockCopyNodes,
    getAvailableName: mockGetAvailableName,
    trashNodes: mockTrashNodes,
    getNode: vi.fn(),
    getSharingInfo: vi.fn(),
};

vi.mock('../../../modules/busDriver', async () => ({
    ...(await vi.importActual('../../../modules/busDriver')),
    getBusDriver: vi.fn(() => ({ emit: mockEmit })),
}));

vi.mock('./useCopiedItemsNotification', () => ({
    useCopiedItemsNotification: vi.fn(() => ({
        showCopiedItemsNotifications: mockShowCopiedItemsNotifications,
        showUndoCopyNotification: vi.fn(),
    })),
}));

vi.mock('../../../legacy/errorHandling', () => ({
    handleSdkError: vi.fn(),
}));

const TARGET_UID = generateNodeUid('vol1', 'target');
const item1 = { uid: generateNodeUid('vol1', 'node1'), name: 'a.txt', type: NodeType.File };
const item2 = { uid: generateNodeUid('vol1', 'node2'), name: 'b.txt', type: NodeType.File };
const copyUidOf = (uid: string) => `${uid}-copy`;
const copyOf = ({ uid, name }: typeof item1) => ({ uid: copyUidOf(uid), name, parentUid: TARGET_UID });

const copyItems = (signal?: AbortSignal) =>
    renderHook(() => useCopyItems(drive)).result.current([item1, item2], TARGET_UID, signal);

const copiedUids = () => mockEmit.mock.calls[0][0].items.map(({ uid }: { uid: string }) => uid);

describe('useCopyItems', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockEmit.mockResolvedValue(undefined);
        mockTrashNodes.mockImplementation(async function* (uids: string[]) {
            for (const uid of uids) {
                yield { uid, ok: true };
            }
        });
        // The original name of item 1 is taken in the target folder.
        mockCopyNodes.mockImplementation(async function* (items: (typeof item1)[]) {
            for (const { uid, name } of items) {
                if (name === item1.name) {
                    yield { uid, ok: false, error: new NodeWithSameNameExistsValidationError('Name taken', 2500) };
                } else {
                    yield { uid, ok: true, newUid: copyUidOf(uid) };
                }
            }
        });
        mockGetAvailableName.mockResolvedValue('a (1).txt');
    });

    it('copies with an available name on a name conflict', async () => {
        await copyItems();

        expect(mockShowCopiedItemsNotifications).toHaveBeenCalledWith(
            [copyOf({ ...item1, name: 'a (1).txt' }), copyOf(item2)],
            [],
            expect.any(Function)
        );
    });

    it('shows one error and copies the next item when the available name lookup fails', async () => {
        mockGetAvailableName.mockRejectedValue(new Error('Network error'));

        await copyItems();

        expect(copiedUids()).toEqual([copyUidOf(item2.uid)]);
        expect(mockShowCopiedItemsNotifications).toHaveBeenCalledWith(
            [copyOf(item2)],
            [{ error: 'Something went wrong, please try again later' }],
            expect.any(Function)
        );
    });

    // Error guessing: backend refusal 200002 (insufficient space) on copy. The SDK's message is meant for the user.
    it('shows the storage quota error of an item as is, and copies the next item', async () => {
        mockCopyNodes.mockImplementation(async function* (items: (typeof item1)[]) {
            for (const { uid, name } of items) {
                yield name === item1.name
                    ? { uid, ok: false, error: new ValidationError('Storage quota exceeded', 200002) }
                    : { uid, ok: true, newUid: copyUidOf(uid) };
            }
        });

        await copyItems();

        expect(mockGetAvailableName).not.toHaveBeenCalled();
        expect(mockShowCopiedItemsNotifications).toHaveBeenCalledWith(
            [copyOf(item2)],
            [{ error: 'Storage quota exceeded' }],
            expect.any(Function)
        );
    });

    it('stops after the item in flight when aborted, and keeps the event, notification and undo of copied items', async () => {
        const controller = new AbortController();
        const processed: string[] = [];
        mockCopyNodes.mockImplementation(async function* (items: (typeof item1)[]) {
            for (const { uid } of items) {
                processed.push(uid);
                controller.abort();
                yield { uid, ok: true, newUid: copyUidOf(uid) };
            }
        });

        await copyItems(controller.signal);

        expect(processed).toEqual([item1.uid]);
        expect(mockEmit).toHaveBeenCalledWith(
            { type: BusDriverEventName.CREATED_NODES, items: [copyOf(item1)] },
            drive
        );
        expect(mockShowCopiedItemsNotifications).toHaveBeenCalledWith([copyOf(item1)], [], expect.any(Function));

        const undo = mockShowCopiedItemsNotifications.mock.calls[0][2];
        await undo();
        expect(mockTrashNodes).toHaveBeenCalledWith([copyUidOf(item1.uid)]);
    });

    it('copies nothing when aborted during the available name lookup', async () => {
        const controller = new AbortController();
        mockGetAvailableName.mockImplementation(async () => {
            controller.abort();
            return 'a (1).txt';
        });

        await copyItems(controller.signal);

        expect(mockCopyNodes).toHaveBeenCalledTimes(1);
        expect(mockShowCopiedItemsNotifications).toHaveBeenCalledWith([], [], expect.any(Function));
    });
});
