import { removeNotListed } from '@proton/drive/modules/busDriver';

import type { PhotoItem } from './photos.types';
import { usePhotosStore } from './usePhotos.store';

vi.mock('@proton/drive/modules/busDriver', async () => ({
    ...(await vi.importActual('@proton/drive/modules/busDriver')),
    getBusDriver: vi.fn(),
}));
vi.mock('./subscribeToPhotosEvents', () => ({ subscribeToPhotosEvents: vi.fn() }));

const makePhoto = (nodeUid: string, overrides: Partial<PhotoItem> = {}): PhotoItem => ({
    nodeUid,
    captureTime: new Date('2026-01-01'),
    tags: [],
    relatedPhotoNodeUids: [],
    ...overrides,
});

const timeline = () => [...usePhotosStore.getState().photoTimelineUids].sort();
const items = () => [...usePhotosStore.getState().photoItems.keys()].sort();

// Only what the timeline reload relies on: the other store actions are covered by usePhotos.store.test.ts.
describe('usePhotosStore timeline', () => {
    beforeEach(() => {
        usePhotosStore.setState({ photoTimelineUids: new Set(), photoItems: new Map() });
    });

    it('drops the timeline photos no longer listed, keeping album photos and photos added meanwhile', () => {
        const store = usePhotosStore.getState;
        store().setPhotoItems([makePhoto('kept'), makePhoto('gone')]);
        store().setPhotoItemsWithoutTimeline([makePhoto('album-photo')]);

        const before = store().photoTimelineUids;
        store().setPhotoItems([makePhoto('kept')]);
        store().setPhotoItem(makePhoto('added-by-event'));
        removeNotListed({ before, listed: new Set(['kept']), remove: store().removePhotoItems });

        expect(timeline()).toEqual(['added-by-event', 'kept']);
        expect(items()).toEqual(['added-by-event', 'album-photo', 'kept']);
    });

    it('stays loading until the last of overlapping loads ends', () => {
        const store = usePhotosStore.getState;
        store().startLoading();
        store().startLoading();

        store().endLoading();
        expect(store().isLoading).toBe(true);
        expect(store().hasEverLoaded).toBe(false);

        store().endLoading();
        expect(store().isLoading).toBe(false);
        expect(store().hasEverLoaded).toBe(true);
    });
});
