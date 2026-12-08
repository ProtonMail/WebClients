import { render, screen } from '@testing-library/react';

import { SettingsLayoutVariant } from '@proton/components/containers/layout/interface';

import RecoveryScoreBanner from './RecoveryScoreBanner';

let mockLoadingScore = false;

vi.mock('./useRecoveryScore', () => ({
    useRecoveryScore: () => ({
        loading: mockLoadingScore,
        score: 3,
        maxScore: 10,
        scoreLabel: 'Weak',
        scoreTone: 'danger',
        isMaximumScore: false,
        showCta: true,
        cta: 'Add recovery options',
        openDetails: () => {},
        detailsModal: null,
    }),
}));
vi.mock('./SecureAccountButton', () => ({
    default: ({ label }: { label: string }) => <a href="/safety-review">{label}</a>,
}));

describe('RecoveryScoreBanner', () => {
    beforeEach(() => {
        mockLoadingScore = false;
    });

    it('shows the score label and the link to the safety review once the score is known', () => {
        render(<RecoveryScoreBanner variant={SettingsLayoutVariant.Card} />);

        expect(screen.getByText('Weak')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Add recovery options' })).toBeInTheDocument();
    });

    it('keeps the skeleton when asked to, even once the score is known', () => {
        render(<RecoveryScoreBanner variant={SettingsLayoutVariant.Card} loading />);

        expect(screen.getByText('Recoverability')).toBeInTheDocument();
        expect(screen.queryByText('Weak')).not.toBeInTheDocument();
        expect(screen.queryByRole('link', { name: 'Add recovery options' })).not.toBeInTheDocument();
    });

    it('shows the skeleton while the score loads', () => {
        mockLoadingScore = true;
        render(<RecoveryScoreBanner variant={SettingsLayoutVariant.Card} />);

        expect(screen.queryByText('Weak')).not.toBeInTheDocument();
    });
});
