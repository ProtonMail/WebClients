import { NodeType, type NodeEntity, type ShareResult } from '@proton/drive/sdk';

import { getSharingDetails, mapNodeToSharedByMeItem } from './mapNodeToSharedByMeItem';

const node = {
    uid: 'node',
    name: { ok: true, value: 'report.pdf' },
    type: NodeType.File,
    mediaType: 'application/pdf',
    parentUid: 'parent',
    activeRevision: { uid: 'revision', storageSize: 10, contentAuthor: { ok: true } },
    totalStorageSize: 20,
    keyAuthor: { ok: true },
    nameAuthor: { ok: true },
} as unknown as NodeEntity;

const shareResult = (urlAccess?: Partial<NonNullable<ShareResult['urlAccess']>>) =>
    ({
        protonInvitations: [],
        nonProtonInvitations: [],
        members: [],
        urlAccess: urlAccess && { creationTime: new Date(5), ...urlAccess },
    }) as unknown as ShareResult;

describe('mapNodeToSharedByMeItem', () => {
    it('maps the node with the details given', () => {
        expect(mapNodeToSharedByMeItem(node, { location: '/My files' })).toEqual({
            nodeUid: 'node',
            name: 'report.pdf',
            type: NodeType.File,
            mediaType: 'application/pdf',
            activeRevisionUid: 'revision',
            size: 10,
            parentUid: 'parent',
            haveSignatureIssues: false,
            location: '/My files',
        });
    });
});

describe('getSharingDetails', () => {
    it('gives the public link and the oldest share creation time', () => {
        expect(getSharingDetails(shareResult({ url: 'https://link', numberOfInitializedDownloads: 1 }))).toEqual({
            creationTime: new Date(5),
            publicLink: { url: 'https://link', numberOfInitializedDownloads: 1, expirationTime: undefined },
        });
    });

    it('gives no public link without URL access', () => {
        expect(getSharingDetails(shareResult()).publicLink).toBeUndefined();
    });
});
