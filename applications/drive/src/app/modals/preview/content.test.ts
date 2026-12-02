import type { NodeEntity } from '@proton/drive/sdk';
import { MemberRole, NodeType, RevisionState } from '@proton/drive/sdk';
import { isHEICSupported } from '@proton/shared/lib/helpers/mimetype';

import { ContentPreviewMethod, getContentPreviewMethod } from './content';

vi.mock('@proton/shared/lib/helpers/mimetype', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/mimetype')),
    isHEICSupported: vi.fn(),
}));

const mockedIsHEICSupported = vi.mocked(isHEICSupported);

describe('getContentPreviewMethod', () => {
    const baseDate = new Date();
    const baseNodeProps: NodeEntity = {
        uid: 'test-uid',
        parentUid: 'parent-uid',
        directRole: MemberRole.Viewer,
        type: NodeType.File,
        isShared: false,
        isSharedByUrl: false,
        creationTime: baseDate,
        modificationTime: baseDate,
        trashTime: undefined,
        totalStorageSize: 100,
        folder: undefined,
        treeEventScopeId: 'test-scope',
        activeRevision: {
            uid: 'revision-uid',
            state: RevisionState.Active,
            creationTime: baseDate,
            storageSize: 100,
            isImported: false,
            claimedSize: 100,
            claimedModificationTime: baseDate,
            claimedDigests: {
                sha1: 'abc123',
                sha1Verified: false,
            },
            claimedAdditionalMetadata: {},
            contentAuthor: { ok: true as const, value: 'content@proton.me' },
        },
        name: { ok: true, value: 'test-name' },
        keyAuthor: { ok: true as const, value: 'test@proton.me' },
        nameAuthor: { ok: true as const, value: 'test@proton.me' },
        ownedBy: {},
        mediaType: 'text/plain',
    };

    it('should return Streaming for video', () => {
        const node: NodeEntity = {
            ...baseNodeProps,
            mediaType: 'video/mp4',
        };

        const result = getContentPreviewMethod(node);

        expect(result).toBe(ContentPreviewMethod.Streaming);
    });

    it('should return Streaming even for a video mimeType the browser reports as undecodable (e.g. AVI) — the stored mimeType is extension-derived and can be wrong, so the actual player decides', () => {
        const node: NodeEntity = {
            ...baseNodeProps,
            mediaType: 'video/x-msvideo',
        };

        const result = getContentPreviewMethod(node);

        expect(result).toBe(ContentPreviewMethod.Streaming);
    });

    it('should return Buffer for image/jpeg', () => {
        const node: NodeEntity = {
            ...baseNodeProps,
            mediaType: 'image/jpeg',
        };

        const result = getContentPreviewMethod(node);

        expect(result).toBe(ContentPreviewMethod.Buffer);
    });

    it('should return Buffer for text/plain', () => {
        const node: NodeEntity = {
            ...baseNodeProps,
            mediaType: 'text/plain',
        };

        const result = getContentPreviewMethod(node);

        expect(result).toBe(ContentPreviewMethod.Buffer);
    });

    it('should return Buffer for IWAD', () => {
        const node: NodeEntity = {
            ...baseNodeProps,
            mediaType: 'application/x-doom',
        };

        const result = getContentPreviewMethod(node);

        expect(result).toBe(ContentPreviewMethod.Buffer);
    });

    it('should return Thumbnail for application/octet-stream', () => {
        const node: NodeEntity = {
            ...baseNodeProps,
            mediaType: 'application/octet-stream',
        };

        const result = getContentPreviewMethod(node);

        expect(result).toBe(ContentPreviewMethod.Thumbnail);
    });

    it('should return Thumbnail when mediaType is missing', () => {
        const node: NodeEntity = {
            ...baseNodeProps,
            mediaType: undefined,
        };

        const result = getContentPreviewMethod(node);

        expect(result).toBe(ContentPreviewMethod.Thumbnail);
    });

    it('should return Thumbnail for unsupported mimeType', () => {
        const node: NodeEntity = {
            ...baseNodeProps,
            mediaType: 'application/x-unknown',
        };

        const result = getContentPreviewMethod(node);

        expect(result).toBe(ContentPreviewMethod.Thumbnail);
    });

    it.each(['audio/mpeg,text/html', 'audio/mpeg, text/html', 'text/html,audio/mpeg', 'video/mp4,text/html'])(
        'should return Thumbnail for the invalid media type %j',
        (mediaType) => {
            const result = getContentPreviewMethod({ ...baseNodeProps, mediaType });

            expect(result).toBe(ContentPreviewMethod.Thumbnail);
        }
    );

    it.each([
        ['AUDIO/MPEG', ContentPreviewMethod.Buffer],
        [' audio/mpeg; codecs=mp3 ', ContentPreviewMethod.Buffer],
        ['Video/MP4', ContentPreviewMethod.Streaming],
    ])('should normalise the media type %j', (mediaType, expected) => {
        const result = getContentPreviewMethod({ ...baseNodeProps, mediaType });

        expect(result).toBe(expected);
    });

    it('should return Buffer for image/heic on Safari 17+', () => {
        mockedIsHEICSupported.mockReturnValue(true);

        const node: NodeEntity = {
            ...baseNodeProps,
            mediaType: 'image/heic',
        };

        const result = getContentPreviewMethod(node);

        expect(result).toBe(ContentPreviewMethod.Buffer);
    });

    it('should return Thumbnail for image/heic on non-Safari browsers', () => {
        mockedIsHEICSupported.mockReturnValue(false);

        const node: NodeEntity = {
            ...baseNodeProps,
            mediaType: 'image/heic',
        };

        const result = getContentPreviewMethod(node);

        expect(result).toBe(ContentPreviewMethod.Thumbnail);
    });
});
