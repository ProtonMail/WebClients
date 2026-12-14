import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { FreeTrialSuccessModal } from './FreeTrialSuccessModal';

vi.mock('./useFreeTrialPlan', () => ({
    useFreeTrialPlan: () => ({ monthlyPrice: '€4.99' }),
}));

describe('FreeTrialSuccessModal', () => {
    const renderModal = () =>
        render(
            <FreeTrialSuccessModal
                open
                trialEndDate={new Date(2027, 1, 9)}
                onCreateAddress={vi.fn()}
                onGoToInbox={vi.fn()}
            />
        );

    it('names and describes the dialog', () => {
        renderModal();

        // The dialog is not open in jsdom, so the accessible name is not computed: check what it points at.
        const dialog = screen.getByRole('dialog', { hidden: true });
        const title = document.getElementById(dialog.getAttribute('aria-labelledby')!);
        const description = document.getElementById(dialog.getAttribute('aria-describedby')!);

        expect(title?.textContent).toMatch(/trial is on/i);
        expect(description?.textContent).toMatch(/create an extra email address/i);
    });

    it('keeps the end date readable for screen readers', () => {
        renderModal();

        expect(screen.getByText(/Free until/).closest('[aria-hidden="true"]')).toBeNull();
    });
});
