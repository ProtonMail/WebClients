import { fireEvent, render, screen } from '@testing-library/react';

import { SettingsLayoutVariant } from '@proton/components/containers/layout/interface';

import RecoveryScoreRow from './RecoveryScoreRow';

const mockOpenDetails = vi.fn();
let mockRecoveryScore = {};

vi.mock('./useRecoveryScore', () => ({ useRecoveryScore: () => mockRecoveryScore }));
vi.mock('./SecureAccountButton', () => ({
    useSafetyReviewLink: () => ({ to: '/safety-review', onClick: () => {} }),
}));
vi.mock('@proton/components/components/link/AppLink', () => ({
    default: function MockAppLink({ to, children, className }: { to: string; children: string; className?: string }) {
        return (
            <a href={to} className={className}>
                {children}
            </a>
        );
    },
}));

const renderRow = (overrides = {}) => {
    mockRecoveryScore = {
        loading: false,
        score: 3,
        maxScore: 10,
        scoreLabel: 'Weak',
        showCta: true,
        openDetails: mockOpenDetails,
        detailsModal: null,
        ...overrides,
    };
    return render(<RecoveryScoreRow variant={SettingsLayoutVariant.Card} />);
};

describe('RecoveryScoreRow', () => {
    beforeEach(() => {
        mockOpenDetails.mockClear();
    });

    it('shows the score, its label and a link to the safety review', () => {
        renderRow();

        expect(screen.getByText('Recoverability')).toBeInTheDocument();
        expect(screen.getByText('Weak')).toBeInTheDocument();
        expect(screen.getByText('/10')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Add options' })).toHaveAttribute('href', '/safety-review');
    });

    it('opens the details from the score badge, announced with the score', () => {
        renderRow();

        fireEvent.click(screen.getByRole('button', { name: 'Recovery score 3 out of 10, Weak, view details' }));

        expect(mockOpenDetails).toHaveBeenCalledTimes(1);
    });

    it('opens the details from the shield too, without a second tab stop', () => {
        renderRow();
        const shieldButton = screen.getByText('/10').closest('button')!;

        fireEvent.click(shieldButton);

        expect(mockOpenDetails).toHaveBeenCalledTimes(1);
        expect(shieldButton).toHaveAttribute('tabindex', '-1');
        expect(shieldButton).toHaveAttribute('aria-hidden', 'true');
    });

    it.each([
        [0, 'No recovery options', 'Set up recovery'],
        [1, 'Incomplete recovery setup', 'Set up recovery'],
        [2, 'Incomplete recovery setup', 'Set up recovery'],
        [3, 'Unsafe recovery setup', 'Add options'],
        [4, 'Unsafe recovery setup', 'Add options'],
        [5, 'Unsafe recovery setup', 'Add options'],
        [6, 'Unsafe recovery setup', 'Review options'],
        [7, 'Solid recovery setup', 'Review options'],
        [8, 'Excellent recovery setup', 'Review options'],
        [9, 'Excellent recovery setup', 'Review options'],
    ])('at score %i says "%s" and links to the safety review with "%s"', (score, status, cta) => {
        renderRow({ score });

        expect(screen.getByText(status)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: cta })).toHaveAttribute('href', '/safety-review');
    });

    it('says the setup is complete at the maximum score, with nothing left to link to', () => {
        renderRow({ score: 10, scoreLabel: 'Maximum', showCta: false });

        expect(screen.getByText('Complete recovery setup')).toBeInTheDocument();
        expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it('shows neither the label nor the setup status while the score loads', () => {
        renderRow({ loading: true });

        expect(screen.queryByText('Weak')).not.toBeInTheDocument();
        expect(screen.queryByText('Unsafe recovery setup')).not.toBeInTheDocument();
    });

    it('hides the safety review link when there is nothing to suggest', () => {
        renderRow({ showCta: false });

        expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });
});
