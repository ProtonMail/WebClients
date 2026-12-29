import type { PhotoItem } from './photos.types';

export const makePhotoItem = (nodeUid: string, overrides: Partial<PhotoItem> = {}): PhotoItem => ({
    nodeUid,
    captureTime: new Date(0),
    tags: [],
    relatedPhotoNodeUids: [],
    ...overrides,
});

export const makeAdditionalInfo = (name: string): NonNullable<PhotoItem['additionalInfo']> => ({
    name,
    mediaType: 'image/jpeg',
    duration: undefined,
    haveSignatureIssues: false,
    isShared: false,
    parentNodeUid: 'photos-root',
    activeRevisionUid: `revision-${name}`,
    claimedCaptureTime: undefined,
    deprecatedShareId: undefined,
});
