import { renderHook } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { createMultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import {
    getPurchaseOutcome,
    isCheckoutBlockedByStoreSubscriptions,
    isForbiddenModification,
} from '@proton/payments/core/subscription/purchase-eligibility';
import { multiSubscriptionTestCatalog } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { useMultiSubscriptionContext } from './useMultiSubscriptionContext';

vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useAllSubscriptions: vi.fn(),
}));

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementCatalogWhen: vi.fn(),
}));

const mockStoreSubscriptions = (subscriptions: Subscription[]) => {
    vi.mocked(useAllSubscriptions).mockReturnValue([subscriptions, false]);
};

const mockCatalogInStore = (isInStore: boolean) => {
    vi.mocked(useEntitlementCatalogWhen).mockReturnValue({
        entitlementCatalog: isInStore ? multiSubscriptionTestCatalog : undefined,
        isLoading: false,
    });
};

const plansToCheck = [PLANS.MAIL, PLANS.BUNDLE, PLANS.LUMO, PLANS.LUMO_BASIC, PLANS.DRIVE, PLANS.BUNDLE_PRO_2024];

describe('useMultiSubscriptionContext', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockUseFlag().mockImplementation((name) => name === 'LumoMultiSubscriptions');
    });

    it('does not load the catalog for a free user', () => {
        mockStoreSubscriptions([]);
        mockCatalogInStore(false);

        const { result } = renderHook(() => useMultiSubscriptionContext());

        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(false);
        expect(result.current.subscriptions).toEqual([]);
    });

    it('gives a free user the same purchase answers as with the catalog', () => {
        mockStoreSubscriptions([]);
        mockCatalogInStore(false);
        const withCatalog = createMultiSubscriptionContext({
            lumoMultiSubscriptions: true,
            subscription: FREE_SUBSCRIPTION,
            entitlementCatalog: multiSubscriptionTestCatalog,
        });

        const { result } = renderHook(() => useMultiSubscriptionContext());

        const answers = (context: typeof withCatalog) =>
            plansToCheck.map((plan) => ({
                plan,
                forbidden: isForbiddenModification(context, plan),
                blockedByStore: isCheckoutBlockedByStoreSubscriptions(context, plan),
                outcome: getPurchaseOutcome(context, { [plan]: 1 }).type,
            }));
        expect(answers(result.current)).toEqual(answers(withCatalog));
        expect(answers(result.current)).toContainEqual({
            plan: PLANS.LUMO,
            forbidden: false,
            blockedByStore: false,
            outcome: 'new-subscription',
        });
    });

    it('loads the catalog for a user with a subscription and passes it on', () => {
        const mail = buildSubscription(PLANS.MAIL);
        mockStoreSubscriptions([mail]);
        mockCatalogInStore(true);

        const { result } = renderHook(() => useMultiSubscriptionContext());

        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(true);
        expect(result.current.entitlementCatalog).toBe(multiSubscriptionTestCatalog);
        expect(result.current.lumoMultiSubscriptions).toBe(true);
    });

    it('does not load the catalog when the caller passes one', () => {
        const mail = buildSubscription(PLANS.MAIL);
        mockStoreSubscriptions([mail]);
        mockCatalogInStore(false);

        const { result } = renderHook(() => useMultiSubscriptionContext(mail, multiSubscriptionTestCatalog));

        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(false);
        expect(result.current.entitlementCatalog).toBe(multiSubscriptionTestCatalog);
    });
});
