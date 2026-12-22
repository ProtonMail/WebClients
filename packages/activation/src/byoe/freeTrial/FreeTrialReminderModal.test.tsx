import { fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { FreeTrialReminderModal } from './FreeTrialReminderModal';

const trial = {
    open: true,
    daysLeft: 3,
    trialEndDate: new Date(2027, 1, 9),
    monthlyPrice: '€4.99',
    onClose: vi.fn(),
};

const expectSharedBenefits = () => {
    const reasons = screen.getAllByRole('listitem', { hidden: true }).map((item) => item.textContent);
    expect(reasons).toEqual([
        'Get a heads-up if your email turns up on the dark web.',
        'Sign up for what you love without sharing your main email address.',
        'Give your inbox room to grow with 15 GB of storage.',
    ]);
};

describe('FreeTrialReminderModal', () => {
    it('shows the renewal and benefits for a trial with a card', () => {
        const onKeepMailPlus = vi.fn();
        const onCancelTrial = vi.fn();

        render(
            <FreeTrialReminderModal
                open={trial.open}
                daysLeft={trial.daysLeft}
                trialEndDate={trial.trialEndDate}
                monthlyPrice={trial.monthlyPrice}
                onClose={trial.onClose}
                payment={{
                    hasCard: true,
                    cardLastFour: '4242',
                    onKeepMailPlus,
                    onCancelTrial,
                }}
            />
        );

        const dialog = screen.getByRole('dialog', { hidden: true });
        expect(document.getElementById(dialog.getAttribute('aria-labelledby')!)?.textContent).toBe(
            'Your Mail Plus trial ends in 3 days'
        );
        expect(document.getElementById(dialog.getAttribute('aria-describedby')!)?.textContent).toContain('€4.99/month');
        expect(screen.getByText(/card ending in 4242/)).toBeInTheDocument();
        expectSharedBenefits();

        fireEvent.click(screen.getByText('Keep Mail Plus'));
        fireEvent.click(screen.getByText('Cancel renewal'));
        expect(onKeepMailPlus).toHaveBeenCalledOnce();
        expect(onCancelTrial).toHaveBeenCalledOnce();
    });

    it('explains how to reactivate a non-renewing trial', () => {
        const onManageRenewal = vi.fn();
        const onGoBackToFree = vi.fn();

        render(
            <FreeTrialReminderModal
                open={trial.open}
                daysLeft={1}
                trialEndDate={trial.trialEndDate}
                monthlyPrice={trial.monthlyPrice}
                onClose={trial.onClose}
                payment={{
                    hasCard: false,
                    freeStorageLimit: '1 GB',
                    overFreeStorageGracePeriodDays: 30,
                    onManageRenewal,
                    onGoBackToFree,
                }}
            />
        );

        expect(screen.getByText('Keep Mail Plus after your trial')).toBeInTheDocument();
        expect(screen.getByText('1 day left')).toBeInTheDocument();
        expectSharedBenefits();
        expect(screen.getByText(/Your imported emails will remain in your account/)).toBeInTheDocument();
        expect(screen.getByText(/30 days to free up space or upgrade/)).toBeInTheDocument();
        expect(screen.queryByText(/We'll charge/)).not.toBeInTheDocument();

        expect(
            screen.getByText(/add a payment method if needed, then select "Reactivate" under "Your subscriptions"/)
        ).toBeInTheDocument();
        fireEvent.click(screen.getByText('Manage renewal'));
        fireEvent.click(screen.getByText('Continue with Free'));
        expect(onManageRenewal).toHaveBeenCalledOnce();
        expect(onGoBackToFree).toHaveBeenCalledOnce();
    });

    it('shows the renewal date when the price is unavailable', () => {
        render(
            <FreeTrialReminderModal
                open
                daysLeft={trial.daysLeft}
                trialEndDate={trial.trialEndDate}
                onClose={trial.onClose}
                payment={{ hasCard: true, onKeepMailPlus: vi.fn(), onCancelTrial: vi.fn() }}
            />
        );

        expect(screen.getByText(/Mail Plus will renew on/)).toBeInTheDocument();
        expect(screen.queryByText(/month/)).not.toBeInTheDocument();
    });

    it('does not show card digits when they are unavailable', () => {
        render(
            <FreeTrialReminderModal
                open={trial.open}
                daysLeft={trial.daysLeft}
                trialEndDate={trial.trialEndDate}
                monthlyPrice={trial.monthlyPrice}
                onClose={trial.onClose}
                payment={{ hasCard: true, onKeepMailPlus: vi.fn(), onCancelTrial: vi.fn() }}
            />
        );

        expect(screen.queryByText(/card ending/)).not.toBeInTheDocument();
        expect(screen.getByText(/We'll charge €4\.99 on/)).toBeInTheDocument();
    });
});
