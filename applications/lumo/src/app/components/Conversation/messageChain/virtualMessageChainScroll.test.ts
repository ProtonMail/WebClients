import {
    getMountedMessageIndexes,
    getNearbyOffsets,
    isFastScrollJump,
    shouldAdjustForRowResize,
} from './virtualMessageChainScroll';

describe('getMountedMessageIndexes', () => {
    const range = { startIndex: 4, endIndex: 5, overscan: 0, count: 10 };

    it('mounts visible rows before nearby bounds are available', () => {
        expect(getMountedMessageIndexes(range, undefined, [], false)).toEqual([4, 5]);
    });

    it('retains visible rows when the throttled nearby bounds lag behind', () => {
        expect(getMountedMessageIndexes(range, { start: 0, end: 2 }, [], false)).toEqual([0, 1, 2, 4, 5]);
    });

    it('deduplicates visible and retained rows and keeps their natural order', () => {
        expect(getMountedMessageIndexes(range, { start: 3, end: 6 }, [8, 4, undefined, 0], false)).toEqual([
            0, 3, 4, 5, 6, 8,
        ]);
    });

    it('clips a previously calculated nearby range when the active branch is shorter', () => {
        expect(getMountedMessageIndexes(range, { start: 7, end: 12 }, [], false)).toEqual([4, 5, 7, 8, 9]);
    });

    it('keeps the newest row during generation even when the reader is in history', () => {
        expect(getMountedMessageIndexes(range, { start: 3, end: 5 }, [], true)).toEqual([3, 4, 5, 9]);
    });

    it('does not add a streaming row to an empty list', () => {
        expect(
            getMountedMessageIndexes({ startIndex: 0, endIndex: -1, overscan: 0, count: 0 }, undefined, [], true)
        ).toEqual([]);
    });
});

describe('getNearbyOffsets', () => {
    it('extends the window four viewport heights past each visible edge', () => {
        expect(getNearbyOffsets(600, 100)).toEqual({ start: 200, end: 1100 });
    });

    it('clips the window at the start of history', () => {
        expect(getNearbyOffsets(50, 100)).toEqual({ start: 0, end: 550 });
    });
});

describe('isFastScrollJump', () => {
    it.each([
        { distance: 0, fast: false },
        { distance: 79, fast: false },
        { distance: 80, fast: true },
        { distance: 120, fast: true },
    ])('returns $fast for a $distance-pixel jump', ({ distance, fast }) => {
        expect(isFastScrollJump(distance)).toBe(fast);
    });
});

describe('shouldAdjustForRowResize', () => {
    const viewport: Parameters<typeof shouldAdjustForRowResize>[2] = {
        scrollOffset: 100,
        scrollAdjustments: 0,
        scrollRect: { width: 720, height: 200 },
        itemSizeCache: new Map(),
        options: { count: 4 },
    };

    it.each([
        { start: 20, end: 100, index: 0, cached: 80, adjusts: true, case: 'a measured row above the viewport' },
        { start: 80, end: 150, index: 1, cached: undefined, adjusts: true, case: 'an estimate crossing the top edge' },
        { start: 80, end: 150, index: 1, cached: 70, adjusts: false, case: 'a measured row crossing the top edge' },
        { start: 80, end: 300, index: 1, cached: undefined, adjusts: false, case: 'a row filling the viewport' },
        {
            start: 80,
            end: 150,
            index: 3,
            cached: undefined,
            adjusts: false,
            case: 'the last row crossing the top edge',
        },
        { start: 120, end: 150, index: 1, cached: undefined, adjusts: false, case: 'a row wholly inside the viewport' },
        { start: 320, end: 350, index: 2, cached: undefined, adjusts: false, case: 'a row below the viewport' },
    ])('returns $adjusts for $case', ({ start, end, index, cached, adjusts }) => {
        const key = 'message';
        const itemSizeCache = cached === undefined ? new Map() : new Map([[key, cached]]);
        expect(shouldAdjustForRowResize({ start, end, index, key }, 30, { ...viewport, itemSizeCache })).toBe(adjusts);
    });

    it('includes an existing scroll adjustment when deciding whether a row is above the viewport', () => {
        const row = { start: 85, end: 110, index: 1, key: 'message' };
        const itemSizeCache = new Map([[row.key, 25]]);
        expect(shouldAdjustForRowResize(row, 10, { ...viewport, itemSizeCache, scrollAdjustments: 15 })).toBe(true);
    });
});
