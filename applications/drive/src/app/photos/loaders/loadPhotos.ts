import { getDriveForPhotos } from '@proton/drive/sdk';

import { createDebouncedBuffer } from '../../utils/createDebouncedBuffer';
import type { GetPhotosStoreState, PhotoItem } from '../photos.types';

// Returns the UIDs of the photos listed. Throws if the listing fails.
export const loadTimelinePhotos = async (
    getPhotosStoreState: GetPhotosStoreState,
    abortSignal: AbortSignal
): Promise<Set<string>> => {
    const drive = getDriveForPhotos();
    const photosStore = getPhotosStoreState();
    photosStore.startLoading();
    const { push, drain } = createDebouncedBuffer<PhotoItem>((items) => getPhotosStoreState().setPhotoItems(items));

    try {
        const listedUids = new Set<string>();
        for await (const photo of drive.iterateTimeline(abortSignal)) {
            listedUids.add(photo.nodeUid);
            push({
                nodeUid: photo.nodeUid,
                captureTime: photo.captureTime,
                tags: photo.tags,
                relatedPhotoNodeUids: [],
            });
        }
        drain();
        return listedUids;
    } finally {
        photosStore.endLoading();
    }
};
