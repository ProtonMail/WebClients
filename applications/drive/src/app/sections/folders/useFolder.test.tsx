import { act, renderHook, waitFor } from '@testing-library/react';

import { useNotifications } from '@proton/app-context/useNotifications';
import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { MemberRole, type NodeEntity, NodeType, useDrive } from '@proton/drive/sdk';

import { mapNodeToFolderViewItem } from './mapNodeToFolderViewItem';
import type * as MapNodeToFolderViewItemModule from './mapNodeToFolderViewItem';
import { useFolder } from './useFolder';
import { useFolderStore } from './useFolder.store';

vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    useDrive: vi.fn(),
}));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: vi.fn() }));
vi.mock('@proton/drive/legacy/errorHandling', async () => ({
    ...(await vi.importActual('@proton/drive/legacy/errorHandling')),
    handleSdkError: vi.fn(),
}));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => false }));
vi.mock('./mapNodeToFolderViewItem', () => ({ mapNodeToFolderViewItem: vi.fn() }));

const { mapNodeToFolderViewItem: actualMapNodeToFolderViewItem } =
    await vi.importActual<typeof MapNodeToFolderViewItemModule>('./mapNodeToFolderViewItem');

const createFolderNode = (uid: string, parentUid?: string) =>
    ({
        uid,
        parentUid,
        type: NodeType.Folder,
        name: { ok: true, value: uid },
        keyAuthor: { ok: true },
        nameAuthor: { ok: true },
        directRole: MemberRole.Admin,
        treeEventScopeId: 'scope-id',
        creationTime: new Date(),
        modificationTime: new Date(),
    }) as unknown as NodeEntity;

const nodes: Record<string, NodeEntity> = {
    'volume~folder-a': createFolderNode('volume~folder-a'),
    'volume~child': createFolderNode('volume~child', 'volume~folder-a'),
};

let releaseChildren: (() => void) | undefined;
let failChildren: ((error: Error) => void) | undefined;

beforeEach(() => {
    releaseChildren = undefined;
    failChildren = undefined;
    vi.mocked(handleSdkError).mockClear();
    useFolderStore.getState().reset();
    vi.mocked(mapNodeToFolderViewItem).mockReset().mockImplementation(actualMapNodeToFolderViewItem);
    vi.mocked(useNotifications).mockReturnValue({ createNotification: vi.fn() } as unknown as ReturnType<
        typeof useNotifications
    >);
    vi.mocked(useDrive).mockReturnValue({
        drive: {
            getNodeHierarchy: async (uid: string) => [nodes[uid]],
            iterateFolderChildrenNodeUids: async function* () {
                await new Promise<void>((resolve, reject) => {
                    releaseChildren = resolve;
                    failChildren = reject;
                });
                yield 'volume~child';
            },
            iterateNodes: async function* (uids: string[]) {
                for (const uid of uids) {
                    yield nodes[uid];
                }
            },
        },
    } as unknown as ReturnType<typeof useDrive>);
});

const startLoadingFolderA = (options?: { reconcile: boolean }) => {
    const { result } = renderHook(() => useFolder());
    return result.current.load('volume~folder-a', 'share-id', new AbortController().signal, options);
};

// Waits for the next listing, not the finished one. A function, so that
// TypeScript doesn't narrow releaseChildren to undefined in the tests.
const forgetListing = () => {
    releaseChildren = undefined;
    failChildren = undefined;
};

// An item copied from the loaded child, for items the listing doesn't return.
const loadedChild = () => {
    const item = useFolderStore.getState().items.get('volume~child');
    if (!item) {
        throw new Error('Child not loaded');
    }
    return item;
};

const loadFolderAWithItems = async (uids: string[]) => {
    const listing = startLoadingFolderA();
    await waitFor(() => expect(releaseChildren).toBeDefined());
    releaseChildren?.();
    await act(() => listing);
    act(() => {
        useFolderStore.getState().setItems(uids.map((uid) => ({ ...loadedChild(), uid, id: uid })));
    });
};

describe('useFolder', () => {
    it('lists the folder children once loaded', async () => {
        const listing = startLoadingFolderA();
        await waitFor(() => expect(releaseChildren).toBeDefined());

        releaseChildren?.();
        await act(() => listing);

        const { isLoading, folder, items } = useFolderStore.getState();
        expect(isLoading).toBe(false);
        expect(folder?.uid).toBe('volume~folder-a');
        expect([...items.keys()]).toEqual(['volume~child']);
    });

    it('leaves the next folder loading when the previous folder finishes listing after navigation', async () => {
        const listing = startLoadingFolderA();
        await waitFor(() => expect(releaseChildren).toBeDefined());

        act(() => {
            useFolderStore.getState().reset();
            useFolderStore.getState().setIsLoading(true);
        });
        releaseChildren?.();
        await act(() => listing);

        const { isLoading, hasEverLoaded, folder, items } = useFolderStore.getState();
        expect(isLoading).toBe(true);
        expect(hasEverLoaded).toBe(false);
        expect(folder).toBeUndefined();
        expect(items.size).toBe(0);
    });

    describe('reconcile', () => {
        it('keeps the items shown while reloading, then removes the ones not listed anymore', async () => {
            await loadFolderAWithItems(['volume~removed']);
            forgetListing();

            const reload = startLoadingFolderA({ reconcile: true });
            await waitFor(() => expect(releaseChildren).toBeDefined());
            // Added by an event during the reload.
            act(() => {
                useFolderStore.getState().setItems([{ ...loadedChild(), uid: 'volume~added' }]);
            });

            expect(useFolderStore.getState().isLoading).toBe(false);
            expect([...useFolderStore.getState().items.keys()].sort()).toEqual([
                'volume~added',
                'volume~child',
                'volume~removed',
            ]);

            releaseChildren?.();
            await act(() => reload);

            expect([...useFolderStore.getState().items.keys()].sort()).toEqual(['volume~added', 'volume~child']);
            expect(useFolderStore.getState().error).toBeNull();
        });

        it('keeps every item, sets no error and leaves reporting to the caller when the reload fails', async () => {
            await loadFolderAWithItems(['volume~other']);
            forgetListing();

            const reload = startLoadingFolderA({ reconcile: true });
            await waitFor(() => expect(failChildren).toBeDefined());
            failChildren?.(new Error('Listing failed'));
            await act(() => expect(reload).rejects.toThrow('Listing failed'));

            const { error, isLoading, items } = useFolderStore.getState();
            expect(error).toBeNull();
            expect(isLoading).toBe(false);
            expect([...items.keys()].sort()).toEqual(['volume~child', 'volume~other']);
            // reloadOnMissedEvents reports it, without a notification.
            expect(handleSdkError).not.toHaveBeenCalled();
        });

        it('does not notify about items that failed to load during a reload', async () => {
            await loadFolderAWithItems([]);
            forgetListing();
            vi.mocked(mapNodeToFolderViewItem).mockImplementation(async (node, ...rest) => {
                if (node.uid === 'volume~child') {
                    throw new Error('Node failed');
                }
                return actualMapNodeToFolderViewItem(node, ...rest);
            });

            const reload = startLoadingFolderA({ reconcile: true });
            await waitFor(() => expect(releaseChildren).toBeDefined());
            releaseChildren?.();
            await act(() => reload);

            expect(vi.mocked(useNotifications)().createNotification).not.toHaveBeenCalled();
        });

        it('sets the error when a normal load fails', async () => {
            const listing = startLoadingFolderA();
            await waitFor(() => expect(failChildren).toBeDefined());
            failChildren?.(new Error('Listing failed'));
            await act(() => listing);

            expect(useFolderStore.getState().error).not.toBeNull();
        });
    });
});
