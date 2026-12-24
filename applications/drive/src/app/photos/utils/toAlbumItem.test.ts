import { MemberRole, type NodeEntity, NodeType } from '@proton/drive/sdk';

import { toAlbumItem } from './toAlbumItem';

const albumNode = (overrides: Partial<NodeEntity> = {}) =>
    ({
        uid: 'volume~album',
        parentUid: 'volume~photos-root',
        type: NodeType.Album,
        name: { ok: true, value: 'Holidays' },
        creationTime: new Date(1),
        isShared: true,
        directRole: MemberRole.Admin,
        membership: undefined,
        ownedBy: { email: 'owner@example.com' },
        treeEventScopeId: 'scope',
        deprecatedShareId: 'album-share',
        keyAuthor: { ok: true },
        nameAuthor: { ok: true },
        album: { coverPhotoNodeUid: 'volume~cover', photoCount: 3, lastActivityTime: new Date(2) },
        ...overrides,
    }) as unknown as NodeEntity;

describe('toAlbumItem', () => {
    it('maps the album node with the given share ID', () => {
        expect(toAlbumItem(albumNode(), 'root-share')).toEqual({
            nodeUid: 'volume~album',
            parentNodeUid: 'volume~photos-root',
            coverNodeUid: 'volume~cover',
            photoCount: 3,
            lastActivityTime: new Date(2),
            name: 'Holidays',
            createTime: new Date(1),
            isShared: true,
            directRole: MemberRole.Admin,
            isOwner: true,
            hasSignatureIssues: false,
            ownedBy: 'owner@example.com',
            treeEventScopeId: 'scope',
            deprecatedShareId: 'root-share',
        });
    });

    it('marks albums shared with the user and signature issues', () => {
        const album = toAlbumItem(
            albumNode({
                membership: { role: MemberRole.Viewer, inviteTime: new Date(0) },
                nameAuthor: { ok: false, error: {} },
            } as Partial<NodeEntity>),
            undefined
        );

        expect(album.isOwner).toBe(false);
        expect(album.hasSignatureIssues).toBe(true);
    });

    it('throws for a node that is not an album', () => {
        expect(() => toAlbumItem(albumNode({ type: NodeType.Folder }), undefined)).toThrow();
    });
});
