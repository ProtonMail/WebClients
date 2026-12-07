import { screen } from '@testing-library/react';

import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';

import { mailTestRender } from '../../../helpers/tests/render';
import { newElementsState } from '../../../store/elements/elementsSlice';
import { layoutInitialState } from '../../../store/layout/layoutSlice';
import { mockActiveCategoriesData } from '../testUtils/helpers';
import { CategoryContextMenu } from './CategoryContextMenu';

const mockUseCategoriesView = vi.fn();
vi.mock('../useCategoriesView', () => ({
    useCategoriesView: () => mockUseCategoriesView(),
}));

const setCanMove = (canMoveToCategories: boolean) =>
    mockUseCategoriesView.mockReturnValue({
        canMoveToCategories,
        activeCategoriesTabs: mockActiveCategoriesData,
    });

describe('CategoryContextMenu', () => {
    beforeEach(() => setCanMove(true));

    it('should not offer the categories when categories cannot be moved to', async () => {
        setCanMove(false);
        await mailTestRender(<CategoryContextMenu onCategoryMove={vi.fn()} />, {
            preloadedState: {
                layout: { ...layoutInitialState, selectAll: false },
                elements: newElementsState({ params: { categoryIDs: [MAILBOX_LABEL_IDS.CATEGORY_DEFAULT] } }),
            },
        });
        expect(screen.queryByText('Move to category...')).not.toBeInTheDocument();
    });

    it('should offer the categories when a normal selection is checked', async () => {
        await mailTestRender(<CategoryContextMenu onCategoryMove={vi.fn()} />, {
            preloadedState: {
                layout: { ...layoutInitialState, selectAll: false },
                elements: newElementsState({ params: { categoryIDs: [MAILBOX_LABEL_IDS.CATEGORY_DEFAULT] } }),
            },
        });
        expect(screen.getByText('Move to category...')).toBeInTheDocument();
    });

    it('should not offer the categories during a select all', async () => {
        await mailTestRender(<CategoryContextMenu onCategoryMove={vi.fn()} />, {
            preloadedState: {
                layout: { ...layoutInitialState, selectAll: true },
                elements: newElementsState({ params: { categoryIDs: [MAILBOX_LABEL_IDS.CATEGORY_DEFAULT] } }),
            },
        });
        expect(screen.queryByText('Move to category...')).not.toBeInTheDocument();
    });
});
