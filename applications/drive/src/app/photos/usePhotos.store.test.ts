import { PhotoTag } from '@proton/shared/lib/interfaces/drive/file';

import { makeAdditionalInfo, makePhotoItem } from './photos.testUtils';
import { usePhotosStore } from './usePhotos.store';

const getPhotoItems = () => usePhotosStore.getState().photoItems;
const getTimelineUids = () => Array.from(usePhotosStore.getState().photoTimelineUids).sort();

describe('usePhotosStore', () => {
    describe('setPhotoItem', () => {
        it('adds the photo and keeps the other photos', () => {
            const store = usePhotosStore.getState();
            store.setPhotoItem(makePhotoItem('a'));
            store.setPhotoItem(makePhotoItem('b'));

            expect(getPhotoItems().get('a')).toEqual(makePhotoItem('a'));
            expect(getPhotoItems().get('b')).toEqual(makePhotoItem('b'));
            expect(getPhotoItems().size).toBe(2);
        });

        it('adds the photo to the timeline', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a'));
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a'));

            expect(getTimelineUids()).toEqual(['a']);
        });

        it('stores the photo as given when it already exists', () => {
            const store = usePhotosStore.getState();
            store.setPhotoItem(makePhotoItem('a', { additionalInfo: makeAdditionalInfo('old') }));

            const updated = makePhotoItem('a', {
                captureTime: new Date('2025-06-01T00:00:00Z'),
                tags: [PhotoTag.Favorites],
                relatedPhotoNodeUids: ['a-related'],
                additionalInfo: makeAdditionalInfo('new'),
            });
            store.setPhotoItem(updated);

            expect(getPhotoItems().get('a')).toEqual(updated);
            expect(getPhotoItems().size).toBe(1);
        });
    });

    describe('setPhotoItems', () => {
        it('adds every photo of the batch', () => {
            usePhotosStore.getState().setPhotoItems([makePhotoItem('a'), makePhotoItem('b'), makePhotoItem('c')]);

            expect(Array.from(getPhotoItems().keys()).sort()).toEqual(['a', 'b', 'c']);
        });

        it('adds every photo of the batch to the timeline and keeps the photos already in it', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a'));

            usePhotosStore.getState().setPhotoItems([makePhotoItem('b'), makePhotoItem('c')]);

            expect(getTimelineUids()).toEqual(['a', 'b', 'c']);
        });

        it('adds to the timeline a photo already loaded without the timeline', () => {
            usePhotosStore.getState().setPhotoItemsWithoutTimeline([makePhotoItem('a')]);

            usePhotosStore.getState().setPhotoItems([makePhotoItem('a')]);

            expect(getTimelineUids()).toEqual(['a']);
        });

        it('leaves the photos untouched for an empty batch', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a'));

            usePhotosStore.getState().setPhotoItems([]);

            expect(getPhotoItems().size).toBe(1);
            expect(getPhotoItems().get('a')).toEqual(makePhotoItem('a'));
        });

        it('keeps the loaded additional info of a photo when the new data has none', () => {
            const info = makeAdditionalInfo('loaded');
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a', { additionalInfo: info }));

            const newCaptureTime = new Date('2025-06-01T00:00:00Z');
            usePhotosStore
                .getState()
                .setPhotoItems([makePhotoItem('a', { captureTime: newCaptureTime, tags: [PhotoTag.Favorites] })]);

            expect(getPhotoItems().get('a')).toEqual(
                makePhotoItem('a', { captureTime: newCaptureTime, tags: [PhotoTag.Favorites], additionalInfo: info })
            );
        });

        it('takes the new additional info when the new data has one', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a', { additionalInfo: makeAdditionalInfo('old') }));

            usePhotosStore
                .getState()
                .setPhotoItems([makePhotoItem('a', { additionalInfo: makeAdditionalInfo('new') })]);

            expect(getPhotoItems().get('a')?.additionalInfo).toEqual(makeAdditionalInfo('new'));
        });
    });

    describe('getPhotoItem', () => {
        it('returns the stored photo', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a', { tags: [PhotoTag.Videos] }));

            expect(usePhotosStore.getState().getPhotoItem('a')).toEqual(
                makePhotoItem('a', { tags: [PhotoTag.Videos] })
            );
        });

        it('returns undefined for an unknown uid', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a'));

            expect(usePhotosStore.getState().getPhotoItem('unknown')).toBeUndefined();
        });
    });

    describe('upsertPhotoAdditionalInfo', () => {
        it('adds the photo when it is not stored yet', () => {
            const photo = makePhotoItem('a', { additionalInfo: makeAdditionalInfo('a') });

            usePhotosStore.getState().upsertPhotoAdditionalInfo(photo);

            expect(getPhotoItems().get('a')).toEqual(photo);
        });

        it('does not add the photo to the timeline', () => {
            usePhotosStore
                .getState()
                .upsertPhotoAdditionalInfo(makePhotoItem('a', { additionalInfo: makeAdditionalInfo('a') }));

            expect(getTimelineUids()).toEqual([]);
        });

        it('sets the additional info of a stored photo and keeps the other photos', () => {
            usePhotosStore.getState().setPhotoItems([makePhotoItem('a'), makePhotoItem('b')]);

            usePhotosStore
                .getState()
                .upsertPhotoAdditionalInfo(makePhotoItem('a', { additionalInfo: makeAdditionalInfo('a') }));

            expect(getPhotoItems().get('a')?.additionalInfo).toEqual(makeAdditionalInfo('a'));
            expect(getPhotoItems().get('b')).toEqual(makePhotoItem('b'));
        });

        it('keeps the stored additional info when the new data has none', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a', { additionalInfo: makeAdditionalInfo('a') }));

            usePhotosStore.getState().upsertPhotoAdditionalInfo(makePhotoItem('a'));

            expect(getPhotoItems().get('a')?.additionalInfo).toEqual(makeAdditionalInfo('a'));
        });
    });

    describe('upsertPhotoAdditionalInfoBulk', () => {
        it('sets the additional info and the node data of stored photos', () => {
            usePhotosStore.getState().setPhotoItems([makePhotoItem('a'), makePhotoItem('b')]);

            const fromNode = makePhotoItem('a', {
                tags: [PhotoTag.Favorites],
                relatedPhotoNodeUids: ['a-related'],
                additionalInfo: makeAdditionalInfo('a'),
            });
            usePhotosStore.getState().upsertPhotoAdditionalInfoBulk([fromNode]);

            expect(getPhotoItems().get('a')).toEqual(fromNode);
            expect(getPhotoItems().get('b')).toEqual(makePhotoItem('b'));
        });

        it('adds the photos that are not stored yet', () => {
            const photos = [
                makePhotoItem('a', { additionalInfo: makeAdditionalInfo('a') }),
                makePhotoItem('b', { additionalInfo: makeAdditionalInfo('b') }),
            ];

            usePhotosStore.getState().upsertPhotoAdditionalInfoBulk(photos);

            expect(getPhotoItems().get('a')).toEqual(photos[0]);
            expect(getPhotoItems().get('b')).toEqual(photos[1]);
        });

        it('does not add the photos to the timeline and keeps the photos already in it', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a'));

            usePhotosStore
                .getState()
                .upsertPhotoAdditionalInfoBulk([
                    makePhotoItem('a', { additionalInfo: makeAdditionalInfo('a') }),
                    makePhotoItem('b', { additionalInfo: makeAdditionalInfo('b') }),
                ]);

            expect(getTimelineUids()).toEqual(['a']);
        });

        it('keeps the stored additional info when the new data has none', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a', { additionalInfo: makeAdditionalInfo('a') }));

            usePhotosStore.getState().upsertPhotoAdditionalInfoBulk([makePhotoItem('a')]);

            expect(getPhotoItems().get('a')?.additionalInfo).toEqual(makeAdditionalInfo('a'));
        });

        it('leaves the photos untouched for an empty batch', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a'));

            usePhotosStore.getState().upsertPhotoAdditionalInfoBulk([]);

            expect(getPhotoItems().size).toBe(1);
            expect(getPhotoItems().get('a')).toEqual(makePhotoItem('a'));
        });
    });

    describe('removePhotoItems', () => {
        it('removes only the targeted photo', () => {
            usePhotosStore.getState().setPhotoItems([makePhotoItem('a'), makePhotoItem('b')]);

            usePhotosStore.getState().removePhotoItems(['a']);

            expect(usePhotosStore.getState().getPhotoItem('a')).toBeUndefined();
            expect(getPhotoItems().get('b')).toEqual(makePhotoItem('b'));
            expect(getPhotoItems().size).toBe(1);
        });

        it('removes only the targeted photo from the timeline', () => {
            usePhotosStore.getState().setPhotoItems([makePhotoItem('a'), makePhotoItem('b')]);

            usePhotosStore.getState().removePhotoItems(['a']);

            expect(getTimelineUids()).toEqual(['b']);
        });

        it('removes a photo added without the timeline', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('timeline'));
            usePhotosStore.getState().setPhotoItemsWithoutTimeline([makePhotoItem('a')]);

            usePhotosStore.getState().removePhotoItems(['a']);

            expect(usePhotosStore.getState().getPhotoItem('a')).toBeUndefined();
            expect(getTimelineUids()).toEqual(['timeline']);
        });

        it('removes every targeted photo and keeps the others', () => {
            usePhotosStore.getState().setPhotoItems([makePhotoItem('a'), makePhotoItem('b'), makePhotoItem('c')]);

            usePhotosStore.getState().removePhotoItems(['a', 'b']);

            expect(usePhotosStore.getState().getPhotoItem('a')).toBeUndefined();
            expect(usePhotosStore.getState().getPhotoItem('b')).toBeUndefined();
            expect(getPhotoItems().get('c')).toEqual(makePhotoItem('c'));
            expect(getPhotoItems().size).toBe(1);
            expect(getTimelineUids()).toEqual(['c']);
        });

        it('does nothing for an unknown uid', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a'));
            const { photoItems, photoTimelineUids } = usePhotosStore.getState();

            usePhotosStore.getState().removePhotoItems(['unknown']);

            expect(getPhotoItems().size).toBe(1);
            expect(getPhotoItems().get('a')).toEqual(makePhotoItem('a'));
            expect(usePhotosStore.getState().photoItems).toBe(photoItems);
            expect(usePhotosStore.getState().photoTimelineUids).toBe(photoTimelineUids);
        });
    });

    describe('setPhotoItemsWithoutTimeline', () => {
        it('adds every photo of the batch', () => {
            usePhotosStore.getState().setPhotoItemsWithoutTimeline([makePhotoItem('a'), makePhotoItem('b')]);

            expect(getPhotoItems().get('a')).toEqual(makePhotoItem('a'));
            expect(getPhotoItems().get('b')).toEqual(makePhotoItem('b'));
        });

        it('does not add the photos to the timeline and keeps the photos already in it', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a'));

            usePhotosStore.getState().setPhotoItemsWithoutTimeline([makePhotoItem('a'), makePhotoItem('b')]);

            expect(getTimelineUids()).toEqual(['a']);
        });

        it('keeps the loaded additional info of a photo when the new data has none', () => {
            const info = makeAdditionalInfo('loaded');
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a', { additionalInfo: info }));

            const newCaptureTime = new Date('2025-06-01T00:00:00Z');
            usePhotosStore
                .getState()
                .setPhotoItemsWithoutTimeline([makePhotoItem('a', { captureTime: newCaptureTime })]);

            expect(getPhotoItems().get('a')).toEqual(
                makePhotoItem('a', { captureTime: newCaptureTime, additionalInfo: info })
            );
        });

        it('takes the new additional info when the new data has one', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a', { additionalInfo: makeAdditionalInfo('old') }));

            usePhotosStore
                .getState()
                .setPhotoItemsWithoutTimeline([makePhotoItem('a', { additionalInfo: makeAdditionalInfo('new') })]);

            expect(getPhotoItems().get('a')?.additionalInfo).toEqual(makeAdditionalInfo('new'));
        });

        it('leaves the photos untouched for an empty batch', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a'));

            usePhotosStore.getState().setPhotoItemsWithoutTimeline([]);

            expect(getPhotoItems().size).toBe(1);
        });
    });

    describe('addRelatedPhotoNodeUid', () => {
        it('adds the related photo to the main photo and keeps its other data', () => {
            const info = makeAdditionalInfo('main');
            const main = makePhotoItem('main', {
                tags: [PhotoTag.LivePhotos],
                relatedPhotoNodeUids: ['r1'],
                additionalInfo: info,
            });
            usePhotosStore.getState().setPhotoItem(main);

            usePhotosStore.getState().addRelatedPhotoNodeUid('main', 'r2');

            expect(getPhotoItems().get('main')).toEqual(
                makePhotoItem('main', {
                    tags: [PhotoTag.LivePhotos],
                    relatedPhotoNodeUids: ['r1', 'r2'],
                    additionalInfo: info,
                })
            );
        });

        it('adds the same related photo only once', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('main'));

            usePhotosStore.getState().addRelatedPhotoNodeUid('main', 'r1');
            usePhotosStore.getState().addRelatedPhotoNodeUid('main', 'r1');

            expect(getPhotoItems().get('main')?.relatedPhotoNodeUids).toEqual(['r1']);
        });

        it('does nothing when the main photo is unknown', () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('a'));

            usePhotosStore.getState().addRelatedPhotoNodeUid('unknown', 'r1');

            expect(usePhotosStore.getState().getPhotoItem('unknown')).toBeUndefined();
            expect(getPhotoItems().size).toBe(1);
            expect(getPhotoItems().get('a')).toEqual(makePhotoItem('a'));
        });
    });

    describe('loading flags', () => {
        it('starts not loading and never loaded', () => {
            expect(usePhotosStore.getState().isLoading).toBe(false);
            expect(usePhotosStore.getState().hasEverLoaded).toBe(false);
        });

        it('is not marked as loaded while the first load runs', () => {
            usePhotosStore.getState().setLoading(true);

            expect(usePhotosStore.getState().isLoading).toBe(true);
            expect(usePhotosStore.getState().hasEverLoaded).toBe(false);
        });

        it('is marked as loaded once the first load ends', () => {
            usePhotosStore.getState().setLoading(true);
            usePhotosStore.getState().setLoading(false);

            expect(usePhotosStore.getState().isLoading).toBe(false);
            expect(usePhotosStore.getState().hasEverLoaded).toBe(true);
        });

        it('stays marked as loaded during a later load', () => {
            usePhotosStore.getState().setLoading(true);
            usePhotosStore.getState().setLoading(false);

            usePhotosStore.getState().setLoading(true);

            expect(usePhotosStore.getState().isLoading).toBe(true);
            expect(usePhotosStore.getState().hasEverLoaded).toBe(true);
        });

        it('setHasEverLoaded marks the photos as loaded', () => {
            usePhotosStore.getState().setHasEverLoaded();

            expect(usePhotosStore.getState().hasEverLoaded).toBe(true);
        });

        it('checkAndSetHasEverLoaded does not mark the photos as loaded while loading', () => {
            usePhotosStore.setState({ isLoading: true });

            usePhotosStore.getState().checkAndSetHasEverLoaded();

            expect(usePhotosStore.getState().hasEverLoaded).toBe(false);
        });

        it('checkAndSetHasEverLoaded marks the photos as loaded when not loading', () => {
            usePhotosStore.setState({ isLoading: false });

            usePhotosStore.getState().checkAndSetHasEverLoaded();

            expect(usePhotosStore.getState().hasEverLoaded).toBe(true);
        });
    });
});
