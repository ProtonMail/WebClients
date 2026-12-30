import { act, renderHook } from '@testing-library/react';

import { usePagination } from './usePagination';
import { usePaginationAsync } from './usePaginationAsync';

describe('usePagination', () => {
    it('slices the list and clamps the page when the list shrinks', () => {
        const { result, rerender } = renderHook(({ items }) => usePagination(items, 2, 2), {
            initialProps: { items: [1, 2, 3, 4, 5] },
        });

        expect(result.current.page).toBe(2);
        expect(result.current.list).toEqual([3, 4]);
        expect(result.current.isLastPage).toBe(false);

        act(() => result.current.onNext());
        expect(result.current.list).toEqual([5]);
        expect(result.current.isLastPage).toBe(true);

        rerender({ items: [1, 2, 3] });
        expect(result.current.page).toBe(2);
        expect(result.current.list).toEqual([3]);
        expect(result.current.isLastPage).toBe(true);

        act(() => result.current.onPrevious());
        expect(result.current.list).toEqual([1, 2]);
    });
});

describe('usePaginationAsync', () => {
    it('tracks the selected page and resets it to the initial page', () => {
        const { result } = renderHook(() => usePaginationAsync(2));

        expect(result.current.page).toBe(2);
        act(() => result.current.onNext());
        expect(result.current.page).toBe(3);
        act(() => result.current.onPrevious());
        expect(result.current.page).toBe(2);
        act(() => result.current.onSelect(5));
        expect(result.current.page).toBe(5);
        act(() => result.current.reset());
        expect(result.current.page).toBe(2);
    });
});
