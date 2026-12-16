import { PhotoTag } from '@proton/shared/lib/interfaces/drive/file';

import type { PhotoItem } from '../photos.types';
import { sortWithCategories } from './sortWithCategories';

/**
 * Photos the preview arrows step through: the grid's order (capture time, newest first)
 * and the selected tags. The open photo is always kept, so the arrows stay when it stops
 * matching a tag (e.g. unfavorited under the Favorites filter).
 */
export const getPreviewableNodeUids = (
    timelineUids: Iterable<string>,
    photoItems: Map<string, PhotoItem>,
    selectedTags: PhotoTag[],
    openNodeUid: string
): string[] => {
    const items = Array.from(timelineUids).flatMap((uid) => {
        const item = photoItems.get(uid);
        const matches =
            item &&
            (uid === openNodeUid ||
                selectedTags.includes(PhotoTag.All) ||
                selectedTags.some((tag) => item.tags.includes(tag)));
        return matches ? [item] : [];
    });
    return sortWithCategories(items).flatMap((item) => (typeof item === 'string' ? [] : [item.nodeUid]));
};
