import { act, renderHook } from '@testing-library/react';

import { getChartFont, useChartFont } from './font';

const setRootSize = (size: string) => {
    document.documentElement.style.fontSize = size;
};

afterEach(() => {
    setRootSize('');
});

describe('getChartFont', () => {
    it('writes at chart.js’s own size at the default root font size', () => {
        setRootSize('16px');

        expect(getChartFont()).toEqual({ size: 12 });
    });

    it('scales with the root font size the user’s text size sets', () => {
        setRootSize('20px');

        expect(getChartFont()).toEqual({ size: 15 });

        setRootSize('14px');

        expect(getChartFont()).toEqual({ size: 10.5 });
    });

    it('falls back to chart.js’s own size when the root font size cannot be read', () => {
        expect(getChartFont()).toEqual({ size: 12 });
    });
});

describe('useChartFont', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('follows the root font size as the user changes their text size, keeping the same object while it holds', async () => {
        setRootSize('16px');
        const { result } = renderHook(() => useChartFont());
        const first = result.current;

        expect(first).toEqual({ size: 12 });

        await act(async () => {
            await vi.runAllTimersAsync();
        });

        expect(result.current).toBe(first);

        await act(async () => {
            setRootSize('20px');
            await vi.runAllTimersAsync();
        });

        expect(result.current).toEqual({ size: 15 });
    });
});
