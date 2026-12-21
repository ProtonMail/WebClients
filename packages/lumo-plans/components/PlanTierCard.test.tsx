import { render, screen } from '@testing-library/react';

import { CYCLE, PLANS } from '@proton/payments/core/constants';

import { PlanTierCard } from './PlanTierCard';

const monthlyPrice = { amount: 2499, cycle: CYCLE.MONTHLY, currency: 'USD' } as const;
const switchToYearly = { label: 'Switch to yearly', onClick: () => {}, badge: 'Save 20%', primary: true };

it('shows "Starting from" on the current plan when it can switch to yearly', () => {
    render(<PlanTierCard tier={PLANS.LUMO} variant="current" price={monthlyPrice} action={switchToYearly} />);

    expect(screen.getByText('Starting from')).toBeVisible();
});

it('leaves out "Starting from" on the current plan without a switch', () => {
    render(<PlanTierCard tier={PLANS.LUMO} variant="current" price={monthlyPrice} />);

    expect(screen.queryByText('Starting from')).not.toBeInTheDocument();
});

it('keeps the crossed-out price on yearly upgrade cards', () => {
    render(
        <PlanTierCard
            tier={PLANS.LUMO_ULTRA}
            variant="default"
            price={{
                ...monthlyPrice,
                amount: 47988,
                cycle: CYCLE.YEARLY,
                savings: { percent: 20, monthlyAmount: 4999 },
            }}
            action={{ label: 'Upgrade to Ultra', onClick: () => {} }}
        />
    );

    expect(screen.queryByText('Starting from')).not.toBeInTheDocument();
    expect(screen.getByText('$49.99').tagName).toBe('S');
});

it('shows a plan that is not a Lumo tier with its own description, features and billing', () => {
    render(
        <PlanTierCard
            title="Proton Unlimited"
            description="All premium Proton apps"
            features={[{ id: 'mail', text: 'Premium Mail & Calendar' }]}
            variant="default"
            price={{ amount: 11988, cycle: CYCLE.YEARLY, currency: 'USD' }}
        />
    );

    expect(screen.getByText('All premium Proton apps')).toBeVisible();
    expect(screen.getByText('Premium Mail & Calendar')).toBeVisible();
    expect(screen.getByText('$119.88 billed yearly')).toBeVisible();
    expect(screen.queryByText('No payment needed')).not.toBeInTheDocument();
    expect(screen.queryByText('Try Lumo')).not.toBeInTheDocument();
});

it('says no payment is needed on the Free plan', () => {
    render(<PlanTierCard variant="default" price={{ amount: 0, cycle: CYCLE.YEARLY, currency: 'USD' }} />);

    expect(screen.getByText('No payment needed')).toBeVisible();
});
