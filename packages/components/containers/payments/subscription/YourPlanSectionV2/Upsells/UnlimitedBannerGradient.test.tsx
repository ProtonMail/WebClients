import { screen } from '@testing-library/react';

import { FREE_SUBSCRIPTION } from '@proton/payments/core/constants';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import { APPS } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { buildUser } from '@proton/shared/testing/buildUser';

import { buildPreloadedState } from '../../../../../testing/buildPreloadedState';
import { renderWithProviders } from '../../../../../testing/renderWithProviders';
import UnlimitedBannerGradient, { useUnlimitedBannerGradientUpsells } from './UnlimitedBannerGradient';

vi.mock('../../subscriptionModalContext', () => ({
    __esModule: true,
    useSubscriptionModal: () => [vi.fn(), false],
    useSubscriptionModalRaw: () => vi.fn(),
}));
vi.mock('../../panels/UpsellPanelsV2', () => ({
    __esModule: true,
    default: ({ upsells }: { upsells: { plan: string; customCycle: number }[] }) =>
        upsells.map((upsell) => `${upsell.plan}-${upsell.customCycle}`).join(','),
}));

const freeUser: Partial<UserModel> = { isFree: true, isPaid: false, canPay: true, Subscribed: 0, Currency: 'EUR' };
const noReadableSubscription = FREE_SUBSCRIPTION as unknown as Subscription;

const FreeUserUnlimitedBannerGradient = () => {
    const upsells = useUnlimitedBannerGradientUpsells({
        app: APPS.PROTONACCOUNT,
        plansMap: getPlansMap(getLongTestPlans(), 'EUR'),
        freePlan: FREE_PLAN,
        show24MonthPlan: false,
        user: { ...buildUser(), ...freeUser } as UserModel,
    });

    return (
        <UnlimitedBannerGradient
            app={APPS.PROTONACCOUNT}
            showProductCards={false}
            showUpsellPanels={true}
            showUpsellHeader={true}
            {...upsells}
        />
    );
};

describe('UnlimitedBannerGradient', () => {
    it('shows a free user, who has no subscription, the price header and the upsell panels', async () => {
        renderWithProviders(<FreeUserUnlimitedBannerGradient />, {
            preloadedState: buildPreloadedState({
                user: freeUser,
                subscription: noReadableSubscription,
            }),
        });

        expect(await screen.findByTestId('plan-price')).toHaveTextContent('12.99');
        expect(screen.getByText('/month')).toBeInTheDocument();
        expect(screen.getByText('bundle2022-1,bundle2022-12')).toBeInTheDocument();
    });

    it('prices the header in the preferred currency, not the account currency of a free user', async () => {
        renderWithProviders(<FreeUserUnlimitedBannerGradient />, {
            preloadedState: buildPreloadedState({
                user: { ...freeUser, Currency: 'CHF' },
                subscription: noReadableSubscription,
            }),
        });

        expect((await screen.findByTestId('plan-price')).parentElement).toHaveTextContent('US$12.99/month');
    });
});
