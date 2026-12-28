import { featureFlagStore } from '@proton/drive/modules/flags';
import { NodeType } from '@proton/drive/sdk';
import { MAX_PREVIEW_FILE_SIZE } from '@proton/shared/lib/helpers/preview';

import type { PublicFolderItem } from '../usePublicFolder.store';
import { createActionsItemChecker } from './actionsItemsChecker';

const movie: PublicFolderItem = {
    uid: 'movie',
    type: NodeType.File,
    name: 'Movie.mkv',
    mediaType: 'application/octet-stream',
    size: 1024,
    activeRevisionUid: undefined,
    parentUid: undefined,
    haveSignatureIssues: undefined,
    uploadedBy: undefined,
};

it('offers public preview for one video by extension within the regular size limit', () => {
    vi.spyOn(featureFlagStore.getState(), 'isEnabled').mockReturnValue(false);
    expect(createActionsItemChecker([movie]).hasPreviewAvailable).toBe(true);
    expect(createActionsItemChecker([{ ...movie, size: MAX_PREVIEW_FILE_SIZE }]).hasPreviewAvailable).toBe(false);
    expect(createActionsItemChecker([{ ...movie, type: NodeType.Folder }]).hasPreviewAvailable).toBe(false);
    expect(createActionsItemChecker([movie, { ...movie, uid: 'other' }]).hasPreviewAvailable).toBe(false);
    expect(createActionsItemChecker([]).hasPreviewAvailable).toBe(false);
});
