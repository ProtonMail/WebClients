import { getDriveForPhotos } from '@proton/drive/sdk';

import { usePhotosStore } from '../usePhotos.store';
import { loadTimelinePhotos } from './loadPhotos';

vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    getDriveForPhotos: vi.fn(),
}));

const blockedIterable = (blocked: Promise<void>) =>
    (async function* () {
        await blocked;
        yield* [];
    })();

describe('loadTimelinePhotos', () => {
    const iterateTimeline = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getDriveForPhotos).mockReturnValue({ iterateTimeline } as any);
    });

    it('keeps loading until the last of overlapping loads finishes', async () => {
        const first = Promise.withResolvers<void>();
        const second = Promise.withResolvers<void>();
        iterateTimeline
            .mockReturnValueOnce(blockedIterable(first.promise))
            .mockReturnValueOnce(blockedIterable(second.promise));

        // A refresh aborts the first load and starts a second one.
        const firstAbortController = new AbortController();
        const firstLoad = loadTimelinePhotos(usePhotosStore.getState, firstAbortController.signal);
        firstAbortController.abort();
        const secondLoad = loadTimelinePhotos(usePhotosStore.getState, new AbortController().signal);

        first.resolve();
        await firstLoad;
        expect(usePhotosStore.getState().isLoading).toBe(true);

        second.resolve();
        await secondLoad;
        expect(usePhotosStore.getState().isLoading).toBe(false);
        expect(usePhotosStore.getState().hasEverLoaded).toBe(true);
    });

    it('returns the photos listed', async () => {
        iterateTimeline.mockReturnValueOnce(
            (async function* () {
                yield { nodeUid: 'photo-1', captureTime: new Date(0), tags: [] };
            })()
        );

        const listedUids = await loadTimelinePhotos(usePhotosStore.getState, new AbortController().signal);

        expect(listedUids).toEqual(new Set(['photo-1']));
        expect(usePhotosStore.getState().photoTimelineUids.has('photo-1')).toBe(true);
    });

    it('throws when the listing fails, and ends loading', async () => {
        iterateTimeline.mockReturnValueOnce(
            (async function* () {
                yield* [];
                throw new Error('Offline');
            })()
        );

        await expect(loadTimelinePhotos(usePhotosStore.getState, new AbortController().signal)).rejects.toThrow(
            'Offline'
        );
        expect(usePhotosStore.getState().isLoading).toBe(false);
    });
});
