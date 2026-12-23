import { NodeType } from '@proton/drive/sdk';

import type { SharedByMeItem } from './sharedByMe.types';

export const makeSharedByMeItem = (nodeUid: string, overrides: Partial<SharedByMeItem> = {}): SharedByMeItem => ({
    nodeUid,
    name: nodeUid,
    type: NodeType.File,
    mediaType: 'text/plain',
    activeRevisionUid: undefined,
    size: undefined,
    parentUid: undefined,
    haveSignatureIssues: false,
    ...overrides,
});
