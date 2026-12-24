import { useEffect, useState } from 'react';

import { render, screen } from '@testing-library/react';

import { handleSdkError, sendErrorReport } from '@proton/drive/legacy/errorHandling';
import { getBusDriver } from '@proton/drive/modules/busDriver';
import { DirectoryTreeRootType, directoryTreeFactory } from '@proton/drive/modules/directoryTree';
import { createMockNodeEntity } from '@proton/drive/modules/testing';
import { getDrive, useDrive } from '@proton/drive/sdk';

vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    useDrive: vi.fn(),
    getDrive: vi.fn(),
}));
vi.mock('@proton/drive/legacy/errorHandling');
vi.mock('@proton/drive/modules/busDriver', async () => ({
    ...(await vi.importActual('@proton/drive/modules/busDriver')),
    getBusDriver: vi.fn(),
}));

const COUNT = 200;
const uids = Array.from({ length: COUNT }, (_, index) => `volume~node-${index}`);
const root = createMockNodeEntity({ uid: 'volume~root' });

// Cached nodes: the SDK answers without ever leaving the microtask queue.
const cachedClient = {
    getMyFilesRootFolder: async () => root,
    iterateFolderChildrenNodeUids: async function* () {
        yield* uids;
    },
    iterateSharedWithMeNodeUids: async function* () {
        yield* uids;
    },
    iterateNodes: async function* (nodeUids: string[]) {
        for (const uid of nodeUids) {
            yield createMockNodeEntity({ uid, parentUid: root.uid });
        }
    },
    getNodeHierarchy: async () => [root],
};

let tree: ReturnType<ReturnType<typeof directoryTreeFactory>>;

// Here and not in packages/drive, whose tests run on React 18: only React 19 counts these renders.
describe('sidebar tree with many cached items', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useDrive).mockReturnValue({ drive: cachedClient } as unknown as ReturnType<typeof useDrive>);
        vi.mocked(getDrive).mockReturnValue(cachedClient as unknown as ReturnType<typeof getDrive>);
        vi.mocked(getBusDriver).mockReturnValue({
            subscribeSdkEventsMyUpdates: vi.fn(),
            unsubscribeSdkEventsMyUpdates: vi.fn(),
            subscribe: vi.fn().mockReturnValue(vi.fn()),
        } as unknown as ReturnType<typeof getBusDriver>);
        // As in the app: `act` would group the renders and hide the error.
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it.each([
        ['My files', DirectoryTreeRootType.FilesRoot],
        ['Shared with me', DirectoryTreeRootType.SharesRoot],
    ])('expands %s without an error', async (_, rootType) => {
        const useTree = directoryTreeFactory();

        // State set in an effect on every change: past 50 chained renders, React 19 throws error #185.
        const ChildCount = () => {
            tree = useTree('test', { loadPermissions: true });
            const size = Object.keys(tree.treeRoots.find(({ type }) => type === rootType)?.children ?? {}).length;
            const [count, setCount] = useState(0);
            useEffect(() => setCount(size), [size]);
            return (
                <span>
                    {tree.treeRoots.length} roots, {count} items
                </span>
            );
        };
        render(<ChildCount />);
        await tree.initializeTree();
        await screen.findByText('3 roots, 0 items');

        await tree.toggleExpand(tree.treeRoots.find(({ type }) => type === rootType)?.treeItemId ?? '');

        expect(await screen.findByText(`3 roots, ${COUNT} items`)).toBeDefined();
        expect(handleSdkError).not.toHaveBeenCalled();
        expect(sendErrorReport).not.toHaveBeenCalled();
    });
});
