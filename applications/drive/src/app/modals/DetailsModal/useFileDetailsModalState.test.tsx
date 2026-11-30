import { renderHook, waitFor } from '@testing-library/react';

import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { recentlyAccessed } from '@proton/drive/modules/recentlyAccessed';
import { createMockNodeEntity } from '@proton/drive/modules/testing';
import type { NodeEntity } from '@proton/drive/sdk';
import { NodeType, RevisionState } from '@proton/drive/sdk';

import { useFileDetailsModalState } from './useFileDetailsModalState';

// The real handler logs and reports to Sentry, which under CI load can block long enough for waitFor to time out.
vi.mock('@proton/drive/legacy/errorHandling', async () => ({
    ...(await vi.importActual('@proton/drive/legacy/errorHandling')),
    handleSdkError: vi.fn(),
}));

const noop = () => {};

function renderDetails(
    node: NodeEntity,
    drive: { getNode: () => Promise<NodeEntity> } = { getNode: async () => node }
) {
    return renderHook(() =>
        useFileDetailsModalState({ nodeUid: node.uid, drive, open: true, onClose: noop, onExit: noop })
    );
}

describe('useFileDetailsModalState - isImported', () => {
    it('is true when the file active revision was imported', async () => {
        const node = createMockNodeEntity({
            type: NodeType.File,
            activeRevision: {
                uid: 'revision-uid',
                state: RevisionState.Active,
                creationTime: new Date('2024-01-01T00:00:00Z'),
                contentAuthor: { ok: true, value: 'content-author' },
                storageSize: 1024,
                isImported: true,
            },
        });

        const { result } = renderDetails(node);

        await waitFor(() => expect(result.current.details).toBeDefined());
        expect(result.current.details?.isImported).toBe(true);
    });

    it('is false when the file active revision was not imported', async () => {
        const node = createMockNodeEntity({
            type: NodeType.File,
            activeRevision: {
                uid: 'revision-uid',
                state: RevisionState.Active,
                creationTime: new Date('2024-01-01T00:00:00Z'),
                contentAuthor: { ok: true, value: 'content-author' },
                storageSize: 1024,
                isImported: false,
            },
        });

        const { result } = renderDetails(node);

        await waitFor(() => expect(result.current.details).toBeDefined());
        expect(result.current.details?.isImported).toBe(false);
    });

    it('is read from the folder details for a folder', async () => {
        const node = createMockNodeEntity({
            type: NodeType.Folder,
            activeRevision: undefined,
            folder: { isImported: true },
        });

        const { result } = renderDetails(node);

        await waitFor(() => expect(result.current.details).toBeDefined());
        expect(result.current.details?.isImported).toBe(true);
    });

    it('is undefined for a folder without folder details', async () => {
        const node = createMockNodeEntity({
            type: NodeType.Folder,
            activeRevision: undefined,
            folder: undefined,
        });

        const { result } = renderDetails(node);

        await waitFor(() => expect(result.current.details).toBeDefined());
        expect(result.current.details?.isImported).toBeUndefined();
    });
});

describe('useFileDetailsModalState - file details', () => {
    const contentFields = {
        mediaType: 'image/jpeg',
        activeRevision: {
            uid: 'revision-uid',
            state: RevisionState.Active,
            creationTime: new Date('2024-01-01T00:00:00Z'),
            contentAuthor: { ok: true as const, value: 'content-author' },
            storageSize: 2048,
            claimedSize: 1900,
            claimedDigests: { sha1: 'sha1-digest', sha1Verified: false },
            isImported: true,
        },
    };

    it('is filled for a photo, with type, media type, size and original size', async () => {
        const node = createMockNodeEntity({ type: NodeType.Photo, ...contentFields });

        const { result } = renderDetails(node);

        await waitFor(() => expect(result.current.details).toBeDefined());
        expect(result.current.details?.file).toEqual({
            descriptiveMediaType: expect.any(String),
            mediaType: 'image/jpeg',
            storageSize: 2048,
            claimedSize: 1900,
            claimedSha1: 'sha1-digest',
        });
        expect(result.current.details?.file?.descriptiveMediaType).not.toBe('');
        expect(result.current.details?.isImported).toBe(true);
    });

    it('is the same for a photo as for a regular file with the same content', async () => {
        const photo = createMockNodeEntity({ type: NodeType.Photo, ...contentFields });
        const file = createMockNodeEntity({ type: NodeType.File, ...contentFields });

        const { result: photoResult } = renderDetails(photo);
        const { result: fileResult } = renderDetails(file);

        await waitFor(() => expect(photoResult.current.details).toBeDefined());
        await waitFor(() => expect(fileResult.current.details).toBeDefined());
        expect(photoResult.current.details?.file).toEqual(fileResult.current.details?.file);
        expect(photoResult.current.details?.isImported).toEqual(fileResult.current.details?.isImported);
    });

    it('leaves sizes undefined for a photo without an active revision', async () => {
        const node = createMockNodeEntity({ type: NodeType.Photo, mediaType: 'image/jpeg', activeRevision: undefined });

        const { result } = renderDetails(node);

        await waitFor(() => expect(result.current.details).toBeDefined());
        expect(result.current.details?.file?.mediaType).toBe('image/jpeg');
        expect(result.current.details?.file?.storageSize).toBeUndefined();
        expect(result.current.details?.file?.claimedSize).toBeUndefined();
    });

    it('is not filled for a folder or an album', async () => {
        const folder = createMockNodeEntity({ type: NodeType.Folder, activeRevision: undefined });
        const album = createMockNodeEntity({ type: NodeType.Album, activeRevision: undefined });

        const { result: folderResult } = renderDetails(folder);
        const { result: albumResult } = renderDetails(album);

        await waitFor(() => expect(folderResult.current.details).toBeDefined());
        await waitFor(() => expect(albumResult.current.details).toBeDefined());
        expect(folderResult.current.details?.file).toBeUndefined();
        expect(albumResult.current.details?.file).toBeUndefined();
    });
});

describe('useFileDetailsModalState - recently accessed reporting', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('reports the node as recently accessed once details load', async () => {
        const reportSpy = vi.spyOn(recentlyAccessed, 'report');
        const node = createMockNodeEntity({ type: NodeType.File });
        const drive = { getNode: async () => node };

        const { result } = renderDetails(node, drive);

        await waitFor(() => expect(result.current.details).toBeDefined());
        expect(reportSpy).toHaveBeenCalledWith(drive, [node.uid]);
    });

    it('does not report when loading the node fails', async () => {
        const reportSpy = vi.spyOn(recentlyAccessed, 'report');
        const node = createMockNodeEntity({ type: NodeType.File });
        const error = new Error('load error');
        const drive = {
            getNode: async () => {
                throw error;
            },
        };

        const { result } = renderDetails(node, drive);

        await waitFor(() => expect(result.current.hasError).toBe(true));
        expect(handleSdkError).toHaveBeenCalledWith(error, expect.objectContaining({ extra: { nodeUid: node.uid } }));
        expect(reportSpy).not.toHaveBeenCalled();
    });
});
