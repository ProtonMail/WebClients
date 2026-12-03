import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';

import { renderHook } from '../../helpers/tests/render';
import type { ElementsStructure } from '../../hooks/mailbox/useElements';
import { newElementsState } from '../../store/elements/elementsSlice';
import type { RouterNavigation } from '../interface';
import { useElementActions } from './useElementActions';

const navigation: RouterNavigation = {
    page: 0,
    handlePage: vi.fn(),
    handleBack: vi.fn(),
} as unknown as RouterNavigation;

const elementsData: ElementsStructure = {
    labelID: MAILBOX_LABEL_IDS.INBOX,
    elements: [],
    elementIDs: [],
    placeholderCount: 0,
    loading: false,
    total: 0,
};

describe('useElementActions', () => {
    it('keeps the same actions while its inputs do not change', async () => {
        const { result, rerender } = await renderHook({
            useCallback: () => useElementActions({ navigation, elementsData }),
            preloadedState: {
                elements: newElementsState({ params: { labelID: MAILBOX_LABEL_IDS.INBOX } }),
            },
        });

        const first = result.current.actions;

        rerender();
        rerender();

        expect(result.current.actions).toBe(first);
    });
});
