import { renderHook } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { LUMO_TIER_PLANS } from '@proton/payments/core/subscription/lumo-purchase-rules';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { buildLumoSubscription } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { USER_ROLES } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import type * as LumoPricing from './lumoPricing';
import { getLumoTierPricing } from './lumoPricing';
import { useLumoPlanOptions } from './useLumoPlanOptions';
import { useLumoPlanPurchase } from './useLumoPlanPurchase';

vi.mock('@proton/account/allSubscriptions/hooks', () => ({ useAllSubscriptions: vi.fn() }));
vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/account/plans/hooks', () => ({ useGetPlans: () => vi.fn() }));
vi.mock('@proton/account/paymentStatus/hooks', () => ({ useGetPaymentStatus: () => vi.fn() }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: 'proton-lumo' }) }));
vi.mock('@proton/payments-hooks/subscription/subscriptionModalContext', () => ({ useSubscriptionModal: vi.fn() }));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({ useSelector: () => ({ value: {} }) }));
vi.mock('./LumoPlansContext', () => ({
    useLumoPlansContext: () => ({ lumoTier: 'free', isLoading: false, isNativeMobileApp: false }),
}));
vi.mock('./useLumoPlanOptions', () => ({ useLumoPlanOptions: vi.fn() }));
vi.mock('./lumoPricing', async (importOriginal) => ({
    ...(await importOriginal<typeof LumoPricing>()),
    getLumoTierPricing: vi.fn(),
}));

const buildPlan = (tier: LumoTierPlan) =>
    ({ Name: tier, Currency: 'USD', Pricing: { [CYCLE.MONTHLY]: 1299, [CYCLE.YEARLY]: 11988 } }) as unknown as Plan;

const openCheckoutFor = (subscriptions: Subscription[], tier: LumoTierPlan) => {
    const openSubscriptionModal = vi.fn();
    vi.mocked(useSubscriptionModal).mockReturnValue([openSubscriptionModal, false, true]);
    vi.mocked(useAllSubscriptions).mockReturnValue([subscriptions, false]);
    vi.mocked(useUser).mockReturnValue([{ Role: USER_ROLES.FREE_ROLE, Delinquent: 0 } as UserModel, false]);
    vi.mocked(useLumoPlanOptions).mockReturnValue({
        isEnabled: true,
        isLoading: false,
        upgradeAction: 'plan-cards',
        isWebPurchaseEnabled: true,
        showPlanCards: true,
        currentPlan: 'free',
        planTable: ['free', PLANS.LUMO, PLANS.LUMO_ULTRA],
        settingsCards: [PLANS.LUMO, PLANS.LUMO_ULTRA],
        recommended: PLANS.LUMO,
    });
    vi.mocked(getLumoTierPricing).mockReturnValue({
        currency: 'USD',
        plansByTier: new Map(LUMO_TIER_PLANS.map((plan) => [plan, buildPlan(plan)])),
    });

    const { result } = renderHook(() => useLumoPlanPurchase());
    result.current.openCheckout(tier, CYCLE.YEARLY);
    return openSubscriptionModal.mock.lastCall?.[0];
};

describe('useLumoPlanPurchase checkout', () => {
    it('lets the user change the cycle when buying a tier they do not hold', () => {
        expect(openCheckoutFor([], PLANS.LUMO)).toMatchObject({
            plan: PLANS.LUMO,
            cycle: CYCLE.YEARLY,
            disablePlanSelection: true,
            disableCycleSelector: false,
            maximumCycle: CYCLE.YEARLY,
        });
    });

    it('keeps the cycle locked when a monthly subscriber switches their own tier to yearly', () => {
        const lumoPlusMonthly = buildLumoSubscription(PLANS.LUMO, { Cycle: CYCLE.MONTHLY });

        expect(openCheckoutFor([lumoPlusMonthly], PLANS.LUMO)).toMatchObject({
            plan: PLANS.LUMO,
            cycle: CYCLE.YEARLY,
            disableCycleSelector: true,
        });
    });
});
