import { fireEvent, render, screen } from '@testing-library/react';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { APPS } from '@proton/shared/lib/constants';

import DeleteSection from './DeleteSection';

vi.mock('@proton/account/addresses/hooks', () => ({
    useAddresses: vi.fn(),
}));

vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useAllSubscriptions: vi.fn(),
}));

vi.mock('@proton/app-context/useConfig', () => ({
    useConfig: vi.fn(),
}));

vi.mock('./DeleteAccountModal', () => ({
    __esModule: true,
    default: ({ open }: { open?: boolean }) => (open ? <div>Delete account modal</div> : null),
}));

const singleSubscriptionWarning =
    'You’re enjoying a promotional price on your current plan. If you delete your account, you will lose your promotional price and it won’t be available if you create a new account.';
const severalSubscriptionsWarning =
    'You’re enjoying a promotional price on at least one of your subscriptions. If you delete your account, you will lose every promotional price and they won’t be available if you create a new account.';

const withMigrationDiscount = (plan: PLANS) => buildSubscription(plan, { CouponCode: 'MIGRATION_TEST' });

const clickDelete = (subscriptions: Subscription[]) => {
    vi.mocked(useAddresses).mockReturnValue([[], false]);
    vi.mocked(useAllSubscriptions).mockReturnValue([subscriptions, false]);
    vi.mocked(useConfig).mockReturnValue({ APP_NAME: APPS.PROTONACCOUNT } as ReturnType<typeof useConfig>);

    render(<DeleteSection />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete your account' }));
};

describe('DeleteSection', () => {
    it('warns about the promotional price of the only subscription', () => {
        clickDelete([withMigrationDiscount(PLANS.MAIL)]);

        expect(screen.getByText(singleSubscriptionWarning)).toBeInTheDocument();
        expect(screen.queryByText('Delete account modal')).not.toBeInTheDocument();
    });

    it('warns about the promotional price of the second of two subscriptions, with the text for several', () => {
        clickDelete([buildSubscription(PLANS.MAIL), withMigrationDiscount(PLANS.LUMO)]);

        expect(screen.getByText(severalSubscriptionsWarning)).toBeInTheDocument();
        expect(screen.queryByText(singleSubscriptionWarning)).not.toBeInTheDocument();
    });

    it('opens the delete modal directly when no subscription has a promotional price', () => {
        clickDelete([buildSubscription(PLANS.MAIL), buildSubscription(PLANS.LUMO)]);

        expect(screen.getByText('Delete account modal')).toBeInTheDocument();
        expect(screen.queryByText(severalSubscriptionsWarning)).not.toBeInTheDocument();
    });

    it('warns about losing Visionary', () => {
        clickDelete([buildSubscription(PLANS.VISIONARY)]);

        expect(screen.getByTestId('confirm-loss-visionary')).toBeInTheDocument();
        expect(screen.queryByText('Delete account modal')).not.toBeInTheDocument();
    });

    it('opens the delete modal directly for free users and members, who have no readable subscriptions', () => {
        clickDelete([]);

        expect(screen.getByText('Delete account modal')).toBeInTheDocument();
        expect(screen.queryByText(singleSubscriptionWarning)).not.toBeInTheDocument();
        expect(screen.queryByTestId('confirm-loss-visionary')).not.toBeInTheDocument();
    });
});
