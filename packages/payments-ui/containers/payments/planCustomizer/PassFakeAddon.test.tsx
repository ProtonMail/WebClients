import { fireEvent, render, screen } from '@testing-library/react';

import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';

import { PassFakeAddon } from './PassFakeAddon';

const onAddPass = vi.fn();
const onRemovePass = vi.fn();

const renderPassFakeAddon = (props: { condensed?: boolean; vpnPassBundleSelected?: boolean }) =>
    render(
        <PassFakeAddon
            currency="CHF"
            cycle={CYCLE.YEARLY}
            plansMap={getPlansMap(getLongTestPlans(), 'CHF', false)}
            onAddPass={onAddPass}
            onRemovePass={onRemovePass}
            vpnPassBundleSelected={false}
            {...props}
        />
    );

beforeEach(() => {
    vi.clearAllMocks();
});

it('shows the banner by default', () => {
    renderPassFakeAddon({});

    expect(screen.getByTestId('pass-bundle-banner')).toBeInTheDocument();
    expect(screen.queryByTestId('pass-addon-row')).not.toBeInTheDocument();
});

it('shows a condensed row that adds the VPN and Pass bundle', () => {
    renderPassFakeAddon({ condensed: true });

    expect(screen.queryByTestId('pass-bundle-banner')).not.toBeInTheDocument();
    expect(screen.getByText('Proton Pass')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add Proton Pass' }));
    expect(onAddPass).toHaveBeenCalledWith({ [PLANS.VPN_PASS_BUNDLE]: 1 });
});

it('shows the banner with Remove once the bundle is selected, also when condensed', () => {
    renderPassFakeAddon({ condensed: true, vpnPassBundleSelected: true });

    fireEvent.click(screen.getByTestId('pass-bundle-active-remove-button'));
    expect(onRemovePass).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('pass-addon-row')).not.toBeInTheDocument();
});
