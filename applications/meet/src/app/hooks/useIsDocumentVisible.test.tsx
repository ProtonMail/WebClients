import { act, renderHook } from '@testing-library/react';

import { useIsDocumentVisible } from './useIsDocumentVisible';

const setVisibility = (state: DocumentVisibilityState) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
};

describe('useIsDocumentVisible', () => {
    afterEach(() => {
        setVisibility('visible');
    });

    it('should follow the page visibility', () => {
        setVisibility('visible');
        const { result } = renderHook(() => useIsDocumentVisible());
        expect(result.current).toBe(true);

        act(() => setVisibility('hidden'));
        expect(result.current).toBe(false);

        act(() => setVisibility('visible'));
        expect(result.current).toBe(true);
    });
});
