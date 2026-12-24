import { c } from 'ttag';

import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { createIntervalBuffer } from '@proton/drive/modules/intervalBuffer';
import { getDrive } from '@proton/drive/sdk';

import { getBookmark } from '../../../utils/sdk/getBookmark';
import { ItemType, type SharedWithMeItem, useSharedWithMeStore } from '../useSharedWithMe.store';

export const loadBookmarks = async (abortSignal: AbortSignal) => {
    const { isLoadingBookmarks, setLoadingBookmarks, setSharedWithMeItems, cleanupStaleItems } =
        useSharedWithMeStore.getState();
    if (isLoadingBookmarks) {
        return;
    }
    setLoadingBookmarks(true);
    const batch = createIntervalBuffer<SharedWithMeItem>(setSharedWithMeItems, abortSignal);
    try {
        const loadedUids = new Set<string>();

        for await (const maybeBookmark of getDrive().iterateBookmarks(abortSignal)) {
            const { bookmark } = getBookmark(maybeBookmark);
            loadedUids.add(bookmark.uid);
            batch.push({
                name: bookmark.node.name,
                type: bookmark.node.type,
                mediaType: bookmark.node.mediaType,
                itemType: ItemType.BOOKMARK,
                activeRevisionUid: undefined,
                size: undefined,
                bookmark: {
                    uid: bookmark.uid,
                    creationTime: bookmark.creationTime,
                    url: bookmark.url,
                },
            });
        }

        if (abortSignal.aborted) {
            return;
        }
        batch.drain();
        cleanupStaleItems(ItemType.BOOKMARK, loadedUids);
    } catch (e) {
        handleSdkError(e, {
            fallbackMessage: c('Error').t`We were not able to load some of your saved shared links`,
        });
    } finally {
        batch.drain();
        setLoadingBookmarks(false);
    }
};
