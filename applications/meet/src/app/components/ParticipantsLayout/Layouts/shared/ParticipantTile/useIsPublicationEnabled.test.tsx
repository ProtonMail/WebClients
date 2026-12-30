import { act, renderHook } from '@testing-library/react';
import type { TrackPublication } from 'livekit-client';

import { useIsPublicationEnabled } from './useIsPublicationEnabled';

const createPublication = (isEnabled: boolean) => ({ isEnabled }) as TrackPublication & { isEnabled: boolean };

const advance = async (ms: number) => {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
    });
};

describe('useIsPublicationEnabled', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('picks up a publication enabled after the render, without anything else re-rendering', async () => {
        const publication = createPublication(false);
        const { result } = renderHook(() => useIsPublicationEnabled(publication, true));
        expect(result.current).toBe(false);

        publication.isEnabled = true;
        await advance(1_000);

        expect(result.current).toBe(true);
    });

    it('picks up a publication disabled after the render', async () => {
        const publication = createPublication(true);
        const { result } = renderHook(() => useIsPublicationEnabled(publication, true));

        publication.isEnabled = false;
        await advance(1_000);

        expect(result.current).toBe(false);
    });

    it('does not re-render while the value stays the same', async () => {
        const publication = createPublication(true);
        let renderCount = 0;
        renderHook(() => {
            renderCount += 1;
            return useIsPublicationEnabled(publication, true);
        });
        await advance(1_000);
        const renderCountAfterFirstRead = renderCount;

        await advance(5_000);

        // React may render once more before it starts bailing out of same-state updates, but not once per read
        expect(renderCount - renderCountAfterFirstRead).toBeLessThanOrEqual(1);
    });

    it('stops reading while inactive', async () => {
        const publication = createPublication(false);
        const { result } = renderHook(() => useIsPublicationEnabled(publication, false));

        publication.isEnabled = true;
        await advance(5_000);

        expect(result.current).toBe(false);
    });

    it('reads false without a publication', () => {
        const { result } = renderHook(() => useIsPublicationEnabled(undefined, true));

        expect(result.current).toBe(false);
    });
});
