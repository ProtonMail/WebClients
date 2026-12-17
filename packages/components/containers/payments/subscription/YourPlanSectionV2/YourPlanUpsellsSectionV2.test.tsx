import { screen } from '@testing-library/react';

import { useEntitlementCatalog, useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import {
    buildLumoSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import { APPS } from '@proton/shared/lib/constants';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';
import { useVariant } from '@proton/unleash/useVariant';

import { buildPreloadedState } from '../../../../testing/buildPreloadedState';
import { renderWithProviders } from '../../../../testing/renderWithProviders';
import { YourPlanUpsellsSectionV2 } from './YourPlanUpsellsSectionV2';

vi.mock('@proton/app-context/useConfig');
vi.mock('../../../../hooks/useLoad');

vi.mock('../subscriptionModalContext', () => ({
    __esModule: true,
    useSubscriptionModal: () => [vi.fn(), false],
    useSubscriptionModalRaw: () => vi.fn(),
}));

vi.mock('@proton/account/entitlementCatalog/hooks', async () => ({
    ...(await vi.importActual('@proton/account/entitlementCatalog/hooks')),
    useEntitlementCatalog: vi.fn(),
    useEntitlementCatalogWhen: vi.fn(),
}));

vi.mock('@proton/payments-hooks/ui/context/paymentsContext', () => ({
    __esModule: true,
    usePayments: () => ({ preloaded: true, billingAddress: { CountryCode: 'CH' } }),
    isPaymentsPreloaded: () => true,
}));

const plansMap = getPlansMap(getLongTestPlans(), 'EUR', false);
vi.mock('@proton/payments-hooks/ui/hooks/usePreferredPlansMap', () => ({
    __esModule: true,
    usePreferredPlansMap: () => ({ plansMap, plansMapLoading: false }),
}));

vi.mock('@proton/payments-hooks/client-extensions/useAutomaticCurrency', () => ({
    __esModule: true,
    useAutomaticCurrency: () => ['EUR', false],
}));

vi.mock('@proton/unleash/useVariant', () => ({
    __esModule: true,
    useVariant: vi.fn(),
}));

const yearlyUnlimited = buildSubscription(
    { planName: PLANS.BUNDLE, currency: 'EUR', cycle: CYCLE.YEARLY },
    { ID: 'unlimited-subscription' }
);

const appStoreUnlimited = buildSubscription(
    { planName: PLANS.BUNDLE, currency: 'EUR', cycle: CYCLE.YEARLY },
    { ID: 'app-store-unlimited-subscription', External: SubscriptionPlatform.iOS }
);

const twoYearVpnPlus = buildSubscription(
    { planName: PLANS.VPN2024, currency: 'EUR', cycle: CYCLE.TWO_YEARS },
    { ID: 'vpn-subscription' }
);

const webLumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'lumo-subscription', Currency: 'EUR' });

const nextTo = (subscription: Subscription, other: Subscription): Subscription => ({
    ...subscription,
    SecondarySubscriptions: [other],
});

const paidUser = { isFree: false, isPaid: true, canPay: true, Subscribed: 1 };

const renderSection = (subscription: Subscription, app: typeof APPS.PROTONMAIL | typeof APPS.PROTONVPN_SETTINGS) =>
    renderWithProviders(<YourPlanUpsellsSectionV2 app={app} />, {
        preloadedState: buildPreloadedState({ user: paidUser, subscription }),
    });

describe('YourPlanUpsellsSectionV2 group plan banners', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useConfig).mockReturnValue({ APP_NAME: APPS.PROTONACCOUNT } as ReturnType<typeof useConfig>);
        vi.mocked(useEntitlementCatalog).mockReturnValue([multiSubscriptionTestCatalog, false]);
        vi.mocked(useEntitlementCatalogWhen).mockReturnValue({
            entitlementCatalog: multiSubscriptionTestCatalog,
            isLoading: false,
        });
        vi.mocked(useVariant).mockReturnValue({ name: 'disabled', enabled: false } as ReturnType<typeof useVariant>);
        mockUseFlag().mockImplementation((name) => name === 'LumoMultiSubscriptions');
    });

    it('shows "Explore group plans" to an Unlimited subscriber', async () => {
        renderSection(yearlyUnlimited, APPS.PROTONMAIL);

        expect(await screen.findByRole('button', { name: 'Explore group plans' })).toBeInTheDocument();
    });

    it('hides "Explore group plans" from an Unlimited subscriber who also has Lumo Plus', async () => {
        renderSection(nextTo(yearlyUnlimited, webLumoPlus), APPS.PROTONMAIL);

        expect(await screen.findByRole('button', { name: 'Add Meet Professional' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Explore group plans' })).not.toBeInTheDocument();
    });

    it('shows "Explore group plans" to an Unlimited subscriber with Lumo Plus while LumoMultiSubscriptions is off', async () => {
        mockUseFlag(false);

        renderSection(nextTo(yearlyUnlimited, webLumoPlus), APPS.PROTONMAIL);

        expect(await screen.findByRole('button', { name: 'Explore group plans' })).toBeInTheDocument();
    });

    it('hides "Explore group plans" and the Meet addon from an Unlimited subscriber who pays through the App Store', async () => {
        renderSection(appStoreUnlimited, APPS.PROTONMAIL);

        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(screen.queryByRole('button', { name: 'Add Meet Professional' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Explore group plans' })).not.toBeInTheDocument();
    });

    it('shows "Explore group plans" to an App Store Unlimited subscriber while LumoMultiSubscriptions is off', async () => {
        mockUseFlag(false);

        renderSection(appStoreUnlimited, APPS.PROTONMAIL);

        expect(await screen.findByRole('button', { name: 'Explore group plans' })).toBeInTheDocument();
    });

    describe('in the VPN dashboard B variant', () => {
        beforeEach(() => {
            vi.mocked(useVariant).mockReturnValue({ name: 'B', enabled: true } as ReturnType<typeof useVariant>);
        });

        it('shows the Duo banner to a two-year VPN Plus subscriber', async () => {
            renderSection(twoYearVpnPlus, APPS.PROTONVPN_SETTINGS);

            expect(await screen.findByText('Proton Duo')).toBeInTheDocument();
        });

        it('hides the Duo banner from a two-year VPN Plus subscriber who also has Lumo Plus', async () => {
            renderSection(nextTo(twoYearVpnPlus, webLumoPlus), APPS.PROTONVPN_SETTINGS);

            expect(await screen.findByRole('button', { name: 'Add Meet Professional' })).toBeInTheDocument();
            expect(screen.queryByText('Proton Duo')).not.toBeInTheDocument();
        });
    });
});
