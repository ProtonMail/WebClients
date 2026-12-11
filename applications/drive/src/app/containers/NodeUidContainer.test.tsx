import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom-v5-compat';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import * as mod2 from '@proton/drive/legacy/errorHandling';
import { NodeType, generateNodeUid } from '@proton/drive/sdk';
import * as mod1 from '@proton/drive/sdk';

import useDriveNavigationModule from '../legacy/hooks/drive/useNavigate';
import { NodeUidContainer } from './NodeUidContainer';

// Only the client singletons and the app-wired helpers are mocked. getNodeAncestry runs for real on a fake client.
vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    getDrive: vi.fn(),
    getDriveForPhotos: vi.fn(),
}));

vi.mock('@proton/drive/legacy/errorHandling', () => ({
    handleSdkError: vi.fn(),
}));

vi.mock('../legacy/hooks/drive/useNavigate', () => ({
    __esModule: true,
    default: vi.fn(),
}));

const { getDrive, getDriveForPhotos } = vi.mocked(mod1) as unknown as Record<'getDrive' | 'getDriveForPhotos', Mock>;
const useDriveNavigation = vi.mocked(useDriveNavigationModule) as unknown as Mock;
const { handleSdkError } = vi.mocked(mod2);

const VOLUME_ID = 'volume-id';
const LINK_ID = 'link-id';
const ROOT_UID = generateNodeUid(VOLUME_ID, 'root-id');
const NODE_UID = generateNodeUid(VOLUME_ID, LINK_ID);

const redirectToLink = vi.fn();
const redirectToAlbum = vi.fn();
const getNode = vi.fn();

const mockNodes = ({ type, rootShareId = 'share-id' }: { type: NodeType; rootShareId?: string }) => {
    const nodes: Record<string, object> = {
        [ROOT_UID]: { uid: ROOT_UID, type: NodeType.Folder, deprecatedShareId: rootShareId },
        [NODE_UID]: { uid: NODE_UID, parentUid: ROOT_UID, type },
    };
    getNode.mockImplementation(async (uid: string) => nodes[uid]);
};

const NoAccessPage = () => {
    const navigate = useNavigate();
    return <button onClick={() => navigate(-1)}>no access, back</button>;
};

// Starts on the root with the node UID link opened on top of it, like a link opened from inside Drive.
const renderAt = (path: string) =>
    render(
        <MemoryRouter
            initialEntries={['/', path]}
            initialIndex={1}
            future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
            <Routes>
                <Route path="/" element={<div>root</div>} />
                <Route path="no-access" element={<NoAccessPage />} />
                <Route path="n/:nodeUid" element={<NodeUidContainer />} />
            </Routes>
        </MemoryRouter>
    );

describe('NodeUidContainer', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getDrive.mockReturnValue({ getNode });
        getDriveForPhotos.mockReturnValue({
            getMyPhotosRootFolder: vi.fn().mockRejectedValue(new Error('not needed')),
        });
        useDriveNavigation.mockReturnValue({
            redirectToLink,
            redirectToAlbum,
        });
    });

    it('opens a folder', async () => {
        mockNodes({ type: NodeType.Folder });

        renderAt(`/n/${NODE_UID}`);

        await waitFor(() => expect(redirectToLink).toHaveBeenCalledWith('share-id', LINK_ID, false));
        expect(screen.queryByText('no access, back')).not.toBeInTheDocument();
    });

    it('does not redirect once the user has left the page', async () => {
        let resolveRoot: (node: object) => void = () => {};
        getNode.mockImplementation(async (uid: string) =>
            uid === NODE_UID
                ? { uid: NODE_UID, parentUid: ROOT_UID, type: NodeType.Folder }
                : new Promise((resolve) => {
                      resolveRoot = resolve;
                  })
        );

        const { unmount } = renderAt(`/n/${NODE_UID}`);
        await waitFor(() => expect(getNode).toHaveBeenCalledWith(ROOT_UID));
        unmount();
        resolveRoot({ uid: ROOT_UID, type: NodeType.Folder, deprecatedShareId: 'share-id' });

        await new Promise((resolve) => setTimeout(resolve));
        expect(redirectToLink).not.toHaveBeenCalled();
        expect(screen.queryByText('no access, back')).not.toBeInTheDocument();
    });

    it('opens a file', async () => {
        mockNodes({ type: NodeType.File });

        renderAt(`/n/${NODE_UID}`);

        await waitFor(() => expect(redirectToLink).toHaveBeenCalledWith('share-id', LINK_ID, true));
    });

    describe('in the photos volume', () => {
        const getDriveNode = vi.fn();

        beforeEach(() => {
            getDrive.mockReturnValue({ getNode: getDriveNode });
            getDriveForPhotos.mockReturnValue({
                getMyPhotosRootFolder: vi.fn().mockResolvedValue({ uid: ROOT_UID, name: { ok: true, value: '' } }),
                getNode,
            });
        });

        it('opens a photo as a file with the photos client', async () => {
            mockNodes({ type: NodeType.Photo });

            renderAt(`/n/${NODE_UID}`);

            await waitFor(() => expect(redirectToLink).toHaveBeenCalledWith('share-id', LINK_ID, true));
            expect(getDriveNode).not.toHaveBeenCalled();
        });

        it('opens an album with the photos client', async () => {
            mockNodes({ type: NodeType.Album });

            renderAt(`/n/${NODE_UID}`);

            await waitFor(() => expect(redirectToAlbum).toHaveBeenCalledWith('share-id', LINK_ID));
            expect(redirectToLink).not.toHaveBeenCalled();
            expect(getDriveNode).not.toHaveBeenCalled();
        });
    });

    it('reports the error and shows no access when the node cannot be read', async () => {
        const error = new Error('not found');
        getNode.mockRejectedValue(error);

        renderAt(`/n/${NODE_UID}`);

        await screen.findByText('no access, back');
        expect(handleSdkError).toHaveBeenCalledWith(error, { showNotification: false });
        expect(redirectToLink).not.toHaveBeenCalled();
    });

    it('lets Back leave the no access page', async () => {
        getNode.mockRejectedValue(new Error('not found'));

        renderAt(`/n/${NODE_UID}`);
        fireEvent.click(await screen.findByText('no access, back'));

        await screen.findByText('root');
    });

    it('shows no access when the root has no share', async () => {
        mockNodes({ type: NodeType.Folder, rootShareId: '' });

        renderAt(`/n/${NODE_UID}`);

        await screen.findByText('no access, back');
        expect(handleSdkError).not.toHaveBeenCalled();
        expect(redirectToLink).not.toHaveBeenCalled();
    });

    it.each(['/n/not-a-node-uid', '/n/~', '/n/abc~', '/n/~abc', '/n/a~b~c'])(
        'goes to the root for %s',
        async (path) => {
            const { findByText } = renderAt(path);

            await findByText('root');
            expect(getNode).not.toHaveBeenCalled();
            expect(redirectToLink).not.toHaveBeenCalled();
            expect(screen.queryByText('no access, back')).not.toBeInTheDocument();
        }
    );
});
