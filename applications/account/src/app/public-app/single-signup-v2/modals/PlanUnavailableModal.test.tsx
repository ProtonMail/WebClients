import { render, screen } from '@testing-library/react';

import { APPS } from '@proton/shared/lib/constants';

import PlanUnavailableModal from './PlanUnavailableModal';

const renderModal = (description?: string) =>
    render(
        <PlanUnavailableModal
            open
            app={APPS.PROTONPASS}
            onContinue={vi.fn()}
            onSignOut={async () => {}}
            description={description}
        />
    );

describe('PlanUnavailableModal', () => {
    it('explains that the offer is not available with the current plan by default', () => {
        renderModal();

        expect(screen.getByText('Sorry, this offer is not available with your current plan.')).toBeInTheDocument();
    });

    it('shows the description it is given instead', () => {
        renderModal('Pass Basic is only available for new accounts.');

        expect(screen.getByText('Pass Basic is only available for new accounts.')).toBeInTheDocument();
        expect(screen.queryByText(/not available with your current plan/)).not.toBeInTheDocument();
    });
});
