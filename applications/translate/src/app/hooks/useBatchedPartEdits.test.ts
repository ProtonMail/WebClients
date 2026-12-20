import { act, renderHook } from '@testing-library/react';

import { useBatchedPartEdits } from './useBatchedPartEdits';

describe('useBatchedPartEdits', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('sends the changes made within the delay together, then stops updating', async () => {
        const edit = vi.fn().mockResolvedValue(undefined);
        const { result } = renderHook(() => useBatchedPartEdits(edit, 300));

        act(() => {
            result.current.queue('a', 'one');
            result.current.queue('b', 'two');
            result.current.queue('a', 'three');
        });
        expect(result.current.isUpdating).toBe(true);
        expect(edit).not.toHaveBeenCalled();

        await act(async () => {
            await vi.advanceTimersByTimeAsync(300);
        });
        expect(edit).toHaveBeenCalledTimes(1);
        expect(edit).toHaveBeenCalledWith({ a: 'three', b: 'two' });
        expect(result.current.isUpdating).toBe(false);
        expect(result.current.hasError).toBe(false);
    });

    it('reports a failed batch, and clears the error when the next one succeeds', async () => {
        const edit = vi.fn().mockRejectedValueOnce(new Error('failed')).mockResolvedValue(undefined);
        const { result } = renderHook(() => useBatchedPartEdits(edit, 300));

        act(() => result.current.queue('a', 'one'));
        await act(async () => {
            await vi.advanceTimersByTimeAsync(300);
        });
        expect(result.current.hasError).toBe(true);

        act(() => result.current.queue('a', 'two'));
        await act(async () => {
            await vi.advanceTimersByTimeAsync(300);
        });
        expect(edit).toHaveBeenLastCalledWith({ a: 'two' });
        expect(result.current.hasError).toBe(false);
    });

    it('aborts its signal and drops the waiting changes when it goes away', async () => {
        const edit = vi.fn().mockResolvedValue(undefined);
        const { result, unmount } = renderHook(() => useBatchedPartEdits(edit, 300));
        const { signal } = result.current;

        act(() => result.current.queue('a', 'one'));
        unmount();
        await vi.advanceTimersByTimeAsync(300);

        expect(signal.aborted).toBe(true);
        expect(edit).not.toHaveBeenCalled();
    });
});
