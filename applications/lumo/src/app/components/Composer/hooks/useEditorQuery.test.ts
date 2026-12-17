import { act, renderHook } from '@testing-library/react';

import { useEditorQuery } from './useEditorQuery';

describe('quick ask draft scope', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it.each([
        { label: 'sends once in the same editor scope', changeScope: false, sendCount: 1 },
        { label: 'drops the pending send after the editor scope changes', changeScope: true, sendCount: 0 },
    ])('$label', ({ changeScope, sendCount }) => {
        const initialScope = {};
        const textareaRef = { current: null };
        const setValue = vi.fn();
        const onReady = vi.fn();
        const { rerender } = renderHook(
            ({ scope }) => useEditorQuery('Quick ask', textareaRef, setValue, false, onReady, scope),
            { initialProps: { scope: initialScope } }
        );

        rerender({ scope: changeScope ? {} : initialScope });
        act(() => vi.runAllTimers());

        expect(setValue).toHaveBeenCalledTimes(1);
        expect(setValue).toHaveBeenCalledWith('Quick ask');
        expect(onReady).toHaveBeenCalledTimes(sendCount);
    });
});
