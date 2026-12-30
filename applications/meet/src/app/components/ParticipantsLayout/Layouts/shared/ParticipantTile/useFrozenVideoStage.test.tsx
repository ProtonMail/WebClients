import { act, renderHook } from '@testing-library/react';

import { FROZEN_AFTER_MS, LOST_AFTER_MS, useFrozenVideoStage } from './useFrozenVideoStage';

const renderStage = (initialProps: { isReceiving: boolean; isActive: boolean }) =>
    renderHook(({ isReceiving, isActive }) => useFrozenVideoStage(isReceiving, isActive), { initialProps });

const advance = (ms: number) =>
    act(() => {
        vi.advanceTimersByTime(ms);
    });

describe('useFrozenVideoStage', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('should stay playing while frames arrive', () => {
        const { result } = renderStage({ isReceiving: true, isActive: true });

        advance(LOST_AFTER_MS);

        expect(result.current).toBe('playing');
    });

    it('should go frozen, then lost, while no frame arrives', () => {
        const { result } = renderStage({ isReceiving: false, isActive: true });

        expect(result.current).toBe('playing');

        advance(FROZEN_AFTER_MS);
        expect(result.current).toBe('frozen');

        advance(LOST_AFTER_MS - FROZEN_AFTER_MS);
        expect(result.current).toBe('lost');
    });

    it('should go back to playing on the next decoded frame', () => {
        const { result, rerender } = renderStage({ isReceiving: false, isActive: true });
        advance(LOST_AFTER_MS);

        rerender({ isReceiving: true, isActive: true });

        expect(result.current).toBe('playing');
    });

    it('should stay playing when not watching', () => {
        const { result } = renderStage({ isReceiving: false, isActive: false });

        advance(LOST_AFTER_MS);

        expect(result.current).toBe('playing');
    });

    it('should start over after a recovery', () => {
        const { result, rerender } = renderStage({ isReceiving: false, isActive: true });
        advance(LOST_AFTER_MS);
        rerender({ isReceiving: true, isActive: true });

        rerender({ isReceiving: false, isActive: true });

        expect(result.current).toBe('playing');
        advance(FROZEN_AFTER_MS);
        expect(result.current).toBe('frozen');
    });
});
