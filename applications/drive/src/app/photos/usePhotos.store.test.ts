import { PhotoTag } from '@proton/shared/lib/interfaces/drive/file';

import type { PhotoItem } from './photos.types';
import { usePhotosStore } from './usePhotos.store';

const makeAdditionalInfo = (name: string): NonNullable<PhotoItem['additionalInfo']> => ({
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

const makePhoto = (nodeUid: string, overrides: Partial<PhotoItem> = {}): PhotoItem => ({
    nodeUid,
    captureTime: new Date('2024-01-01T00:00:00Z'),
    tags: [],
    relatedPhotoNodeUids: [],
    ...overrides,
});

const getPhotoItems = () => usePhotosStore.getState().photoItems;
const getTimelineUids = () => Array.from(usePhotosStore.getState().photoTimelineUids).sort();

describe('usePhotosStore', () => {
    beforeEach(() => {
        usePhotosStore.setState(usePhotosStore.getInitialState(), true);
    });

    describe('setPhotoItem', () => {
        it('adds the photo and keeps the other photos', () => {
            const store = usePhotosStore.getState();
            store.setPhotoItem(makePhoto('a'));
            store.setPhotoItem(makePhoto('b'));

            expect(getPhotoItems().get('a')).toEqual(makePhoto('a'));
            expect(getPhotoItems().get('b')).toEqual(makePhoto('b'));
            expect(getPhotoItems().size).toBe(2);
        });

        it('adds the photo to the timeline', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a'));
            usePhotosStore.getState().setPhotoItem(makePhoto('a'));

            expect(getTimelineUids()).toEqual(['a']);
        });

        it('stores the photo as given when it already exists', () => {
            const store = usePhotosStore.getState();
            store.setPhotoItem(makePhoto('a', { additionalInfo: makeAdditionalInfo('old') }));

            const updated = makePhoto('a', {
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
            usePhotosStore.getState().setPhotoItems([makePhoto('a'), makePhoto('b'), makePhoto('c')]);

            expect(Array.from(getPhotoItems().keys()).sort()).toEqual(['a', 'b', 'c']);
        });

        it('adds every photo of the batch to the timeline and keeps the photos already in it', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a'));

            usePhotosStore.getState().setPhotoItems([makePhoto('b'), makePhoto('c')]);

            expect(getTimelineUids()).toEqual(['a', 'b', 'c']);
        });

        it('adds to the timeline a photo already loaded without the timeline', () => {
            usePhotosStore.getState().setPhotoItemsWithoutTimeline([makePhoto('a')]);

            usePhotosStore.getState().setPhotoItems([makePhoto('a')]);

            expect(getTimelineUids()).toEqual(['a']);
        });

        it('leaves the photos untouched for an empty batch', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a'));

            usePhotosStore.getState().setPhotoItems([]);

            expect(getPhotoItems().size).toBe(1);
            expect(getPhotoItems().get('a')).toEqual(makePhoto('a'));
        });

        it('keeps the loaded additional info of a photo when the new data has none', () => {
            const info = makeAdditionalInfo('loaded');
            usePhotosStore.getState().setPhotoItem(makePhoto('a', { additionalInfo: info }));

            const newCaptureTime = new Date('2025-06-01T00:00:00Z');
            usePhotosStore
                .getState()
                .setPhotoItems([makePhoto('a', { captureTime: newCaptureTime, tags: [PhotoTag.Favorites] })]);

            expect(getPhotoItems().get('a')).toEqual(
                makePhoto('a', { captureTime: newCaptureTime, tags: [PhotoTag.Favorites], additionalInfo: info })
            );
        });

        it('takes the new additional info when the new data has one', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a', { additionalInfo: makeAdditionalInfo('old') }));

            usePhotosStore.getState().setPhotoItems([makePhoto('a', { additionalInfo: makeAdditionalInfo('new') })]);

            expect(getPhotoItems().get('a')?.additionalInfo).toEqual(makeAdditionalInfo('new'));
        });
    });

    describe('getPhotoItem', () => {
        it('returns the stored photo', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a', { tags: [PhotoTag.Videos] }));

            expect(usePhotosStore.getState().getPhotoItem('a')).toEqual(makePhoto('a', { tags: [PhotoTag.Videos] }));
        });

        it('returns undefined for an unknown uid', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a'));

            expect(usePhotosStore.getState().getPhotoItem('unknown')).toBeUndefined();
        });
    });

    describe('upsertPhotoAdditionalInfo', () => {
        it('adds the photo when it is not stored yet', () => {
            const photo = makePhoto('a', { additionalInfo: makeAdditionalInfo('a') });

            usePhotosStore.getState().upsertPhotoAdditionalInfo(photo);

            expect(getPhotoItems().get('a')).toEqual(photo);
        });

        it('does not add the photo to the timeline', () => {
            usePhotosStore
                .getState()
                .upsertPhotoAdditionalInfo(makePhoto('a', { additionalInfo: makeAdditionalInfo('a') }));

            expect(getTimelineUids()).toEqual([]);
        });

        it('sets the additional info of a stored photo and keeps the other photos', () => {
            usePhotosStore.getState().setPhotoItems([makePhoto('a'), makePhoto('b')]);

            usePhotosStore
                .getState()
                .upsertPhotoAdditionalInfo(makePhoto('a', { additionalInfo: makeAdditionalInfo('a') }));

            expect(getPhotoItems().get('a')?.additionalInfo).toEqual(makeAdditionalInfo('a'));
            expect(getPhotoItems().get('b')).toEqual(makePhoto('b'));
        });

        it('keeps the stored additional info when the new data has none', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a', { additionalInfo: makeAdditionalInfo('a') }));

            usePhotosStore.getState().upsertPhotoAdditionalInfo(makePhoto('a'));

            expect(getPhotoItems().get('a')?.additionalInfo).toEqual(makeAdditionalInfo('a'));
        });
    });

    describe('upsertPhotoAdditionalInfoBulk', () => {
        it('sets the additional info and the node data of stored photos', () => {
            usePhotosStore.getState().setPhotoItems([makePhoto('a'), makePhoto('b')]);

            const fromNode = makePhoto('a', {
                tags: [PhotoTag.Favorites],
                relatedPhotoNodeUids: ['a-related'],
                additionalInfo: makeAdditionalInfo('a'),
            });
            usePhotosStore.getState().upsertPhotoAdditionalInfoBulk([fromNode]);

            expect(getPhotoItems().get('a')).toEqual(fromNode);
            expect(getPhotoItems().get('b')).toEqual(makePhoto('b'));
        });

        it('adds the photos that are not stored yet', () => {
            const photos = [
                makePhoto('a', { additionalInfo: makeAdditionalInfo('a') }),
                makePhoto('b', { additionalInfo: makeAdditionalInfo('b') }),
            ];

            usePhotosStore.getState().upsertPhotoAdditionalInfoBulk(photos);

            expect(getPhotoItems().get('a')).toEqual(photos[0]);
            expect(getPhotoItems().get('b')).toEqual(photos[1]);
        });

        it('does not add the photos to the timeline and keeps the photos already in it', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a'));

            usePhotosStore
                .getState()
                .upsertPhotoAdditionalInfoBulk([
                    makePhoto('a', { additionalInfo: makeAdditionalInfo('a') }),
                    makePhoto('b', { additionalInfo: makeAdditionalInfo('b') }),
                ]);

            expect(getTimelineUids()).toEqual(['a']);
        });

        it('keeps the stored additional info when the new data has none', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a', { additionalInfo: makeAdditionalInfo('a') }));

            usePhotosStore.getState().upsertPhotoAdditionalInfoBulk([makePhoto('a')]);

            expect(getPhotoItems().get('a')?.additionalInfo).toEqual(makeAdditionalInfo('a'));
        });

        it('leaves the photos untouched for an empty batch', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a'));

            usePhotosStore.getState().upsertPhotoAdditionalInfoBulk([]);

            expect(getPhotoItems().size).toBe(1);
            expect(getPhotoItems().get('a')).toEqual(makePhoto('a'));
        });
    });

    describe('removePhotoItem', () => {
        it('removes only the targeted photo', () => {
            usePhotosStore.getState().setPhotoItems([makePhoto('a'), makePhoto('b')]);

            usePhotosStore.getState().removePhotoItem('a');

            expect(usePhotosStore.getState().getPhotoItem('a')).toBeUndefined();
            expect(getPhotoItems().get('b')).toEqual(makePhoto('b'));
            expect(getPhotoItems().size).toBe(1);
        });

        it('removes only the targeted photo from the timeline', () => {
            usePhotosStore.getState().setPhotoItems([makePhoto('a'), makePhoto('b')]);

            usePhotosStore.getState().removePhotoItem('a');

            expect(getTimelineUids()).toEqual(['b']);
        });

        it('removes a photo added without the timeline', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('timeline'));
            usePhotosStore.getState().setPhotoItemsWithoutTimeline([makePhoto('a')]);

            usePhotosStore.getState().removePhotoItem('a');

            expect(usePhotosStore.getState().getPhotoItem('a')).toBeUndefined();
            expect(getTimelineUids()).toEqual(['timeline']);
        });

        it('does nothing for an unknown uid', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a'));

            usePhotosStore.getState().removePhotoItem('unknown');

            expect(getPhotoItems().size).toBe(1);
            expect(getPhotoItems().get('a')).toEqual(makePhoto('a'));
        });
    });

    describe('setPhotoItemsWithoutTimeline', () => {
        it('adds every photo of the batch', () => {
            usePhotosStore.getState().setPhotoItemsWithoutTimeline([makePhoto('a'), makePhoto('b')]);

            expect(getPhotoItems().get('a')).toEqual(makePhoto('a'));
            expect(getPhotoItems().get('b')).toEqual(makePhoto('b'));
        });

        it('does not add the photos to the timeline and keeps the photos already in it', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a'));

            usePhotosStore.getState().setPhotoItemsWithoutTimeline([makePhoto('a'), makePhoto('b')]);

            expect(getTimelineUids()).toEqual(['a']);
        });

        it('keeps the loaded additional info of a photo when the new data has none', () => {
            const info = makeAdditionalInfo('loaded');
            usePhotosStore.getState().setPhotoItem(makePhoto('a', { additionalInfo: info }));

            const newCaptureTime = new Date('2025-06-01T00:00:00Z');
            usePhotosStore.getState().setPhotoItemsWithoutTimeline([makePhoto('a', { captureTime: newCaptureTime })]);

            expect(getPhotoItems().get('a')).toEqual(
                makePhoto('a', { captureTime: newCaptureTime, additionalInfo: info })
            );
        });

        it('takes the new additional info when the new data has one', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a', { additionalInfo: makeAdditionalInfo('old') }));

            usePhotosStore
                .getState()
                .setPhotoItemsWithoutTimeline([makePhoto('a', { additionalInfo: makeAdditionalInfo('new') })]);

            expect(getPhotoItems().get('a')?.additionalInfo).toEqual(makeAdditionalInfo('new'));
        });

        it('leaves the photos untouched for an empty batch', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a'));

            usePhotosStore.getState().setPhotoItemsWithoutTimeline([]);

            expect(getPhotoItems().size).toBe(1);
        });
    });

    describe('addRelatedPhotoNodeUid', () => {
        it('adds the related photo to the main photo and keeps its other data', () => {
            const info = makeAdditionalInfo('main');
            const main = makePhoto('main', {
                tags: [PhotoTag.LivePhotos],
                relatedPhotoNodeUids: ['r1'],
                additionalInfo: info,
            });
            usePhotosStore.getState().setPhotoItem(main);

            usePhotosStore.getState().addRelatedPhotoNodeUid('main', 'r2');

            expect(getPhotoItems().get('main')).toEqual(
                makePhoto('main', {
                    tags: [PhotoTag.LivePhotos],
                    relatedPhotoNodeUids: ['r1', 'r2'],
                    additionalInfo: info,
                })
            );
        });

        it('adds the same related photo only once', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('main'));

            usePhotosStore.getState().addRelatedPhotoNodeUid('main', 'r1');
            usePhotosStore.getState().addRelatedPhotoNodeUid('main', 'r1');

            expect(getPhotoItems().get('main')?.relatedPhotoNodeUids).toEqual(['r1']);
        });

        it('does nothing when the main photo is unknown', () => {
            usePhotosStore.getState().setPhotoItem(makePhoto('a'));

            usePhotosStore.getState().addRelatedPhotoNodeUid('unknown', 'r1');

            expect(usePhotosStore.getState().getPhotoItem('unknown')).toBeUndefined();
            expect(getPhotoItems().size).toBe(1);
            expect(getPhotoItems().get('a')).toEqual(makePhoto('a'));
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
