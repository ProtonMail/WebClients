import { useEffect, useState } from 'react';

import { render, screen } from '@testing-library/react';

import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { createMockNodeEntity } from '@proton/drive/modules/testing';
import { getDrive, getDriveForPhotos } from '@proton/drive/sdk';

import { useTrashStore } from '../useTrash.store';
import { loadTrashNodes, loadTrashPhotoNodes } from './loadTrashNodes';

vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    getDrive: vi.fn(),
    getDriveForPhotos: vi.fn(),
}));
vi.mock('@proton/drive/legacy/errorHandling');

const COUNT = 200;
const uids = Array.from({ length: COUNT }, (_, index) => `volume~node-${index}`);
const root = createMockNodeEntity({ uid: 'volume~root' });

// Cached nodes: the SDK answers without ever leaving the microtask queue.
const cachedClient = {
    iterateTrashedNodeUids: async function* () {
        yield* uids;
    },
    iterateNodes: async function* (nodeUids: string[]) {
        for (const uid of nodeUids) {
            yield createMockNodeEntity({ uid, parentUid: root.uid });
        }
    },
    getNodeHierarchy: async (uid: string) => [root, createMockNodeEntity({ uid, parentUid: root.uid })],
    getNode: async () => root,
};

// State set in an effect on every change: past 50 chained renders, React 19 throws error #185.
const TrashCount = () => {
    const items = useTrashStore((state) => state.items);
    const [count, setCount] = useState(0);
    useEffect(() => setCount(items.size), [items]);
    return <span>{`${count} items`}</span>;
};

describe('trash loaders with many cached items', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        useTrashStore.getState().clearAll();
        vi.mocked(getDrive).mockReturnValue(cachedClient as unknown as ReturnType<typeof getDrive>);
        vi.mocked(getDriveForPhotos).mockReturnValue(cachedClient as unknown as ReturnType<typeof getDriveForPhotos>);
        // As in the app: `act` would group the renders and hide the error.
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it.each([
        ['loadTrashNodes', loadTrashNodes],
        ['loadTrashPhotoNodes', loadTrashPhotoNodes],
    ] as const)('%s shows them all without an error', async (_name, load) => {
        render(<TrashCount />);

        await load(new AbortController().signal);

        expect(await screen.findByText(`${COUNT} items`)).toBeDefined();
        expect(handleSdkError).not.toHaveBeenCalled();
    });
});
