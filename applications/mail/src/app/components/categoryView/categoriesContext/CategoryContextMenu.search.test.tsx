import { screen } from '@testing-library/react';

import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';

import { mailTestRender } from '../../../helpers/tests/render';
import { newElementsState } from '../../../store/elements/elementsSlice';
import { layoutInitialState } from '../../../store/layout/layoutSlice';
import { mockActiveCategoriesData } from '../testUtils/helpers';
import { CategoryContextMenu } from './CategoryContextMenu';

vi.mock('@proton/mail/features/categoriesView/useCategoriesData', () => ({
    useCategoriesData: () => ({
        activeCategoriesTabs: mockActiveCategoriesData,
        isCategoryViewEnabled: true,
    }),
}));

const render = (labelID: string, categoryIDs: string[]) =>
    mailTestRender(<CategoryContextMenu onCategoryMove={vi.fn()} />, {
        preloadedState: {
            layout: { ...layoutInitialState, selectAll: false },
            elements: newElementsState({ params: { labelID, categoryIDs: categoryIDs as any, isSearching: true } }),
        },
    });

describe('CategoryContextMenu while searching (real useCategoriesView)', () => {
    it('is offered when searching in a category', async () => {
        await render(MAILBOX_LABEL_IDS.INBOX, [MAILBOX_LABEL_IDS.CATEGORY_SOCIAL]);
        expect(screen.getByText('Move to category...')).toBeInTheDocument();
    });

    it('is hidden when searching in all mail', async () => {
        await render(MAILBOX_LABEL_IDS.ALL_MAIL, []);
        expect(screen.queryByText('Move to category...')).not.toBeInTheDocument();
    });
});
