import { renderHook } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { PLANS } from '@proton/payments/core/constants';
import type { MaybeFreeSubscription } from '@proton/payments/core/subscription/interface';
import { toSubscriptionList } from '@proton/payments/core/subscription/multi-subscription-context';
import { multiSubscriptionTestCatalog } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { useMultiSubscriptionContextWithLoading } from './useMultiSubscriptionContextWithLoading';

vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useAllSubscriptions: vi.fn(),
}));

vi.mock('@proton/account/subscription/hooks', () => ({
    useSubscription: vi.fn(),
}));

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementCatalogWhen: vi.fn(),
}));

const mockStores = ({
    subscription,
    loadingSubscription = false,
    loadingEntitlementCatalog = false,
}: {
    subscription: MaybeFreeSubscription | undefined;
    loadingSubscription?: boolean;
    loadingEntitlementCatalog?: boolean;
}) => {
    vi.mocked(useSubscription).mockReturnValue([subscription, loadingSubscription] as ReturnType<
        typeof useSubscription
    >);
    vi.mocked(useAllSubscriptions).mockReturnValue([
        subscription === undefined ? undefined : toSubscriptionList(subscription),
        loadingSubscription,
    ]);
    vi.mocked(useEntitlementCatalogWhen).mockImplementation((isNeeded) => ({
        entitlementCatalog: loadingEntitlementCatalog ? undefined : multiSubscriptionTestCatalog,
        isLoading: isNeeded && loadingEntitlementCatalog,
    }));
};

describe('useMultiSubscriptionContextWithLoading', () => {
    beforeEach(() => {
        mockUseFlag().mockImplementation((name) => name === 'LumoMultiSubscriptions');
    });

    it('is loading while the subscription loads', () => {
        mockStores({ subscription: undefined, loadingSubscription: true });

        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading());

        expect(result.current[0].subscriptions).toEqual([]);
        expect(result.current[1]).toBe(true);
    });

    it('is loading while the entitlement catalog loads for a user with a subscription', () => {
        const mailPlus = buildSubscription(PLANS.MAIL);
        mockStores({ subscription: mailPlus, loadingEntitlementCatalog: true });

        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading());

        expect(result.current[0].subscriptions.map(({ ID }) => ID)).toEqual([mailPlus.ID]);
        expect(result.current[0].lumoMultiSubscriptions).toBe(false);
        expect(result.current[1]).toBe(true);
    });

    it('does not wait for the entitlement catalog when the user has no subscription', () => {
        mockStores({ subscription: undefined, loadingEntitlementCatalog: true });

        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading());

        expect(result.current[0].subscriptions).toEqual([]);
        expect(result.current[1]).toBe(false);
        expect(useEntitlementCatalogWhen).not.toHaveBeenCalledWith(true);
    });

    it('is ready with the catalog once both have loaded', () => {
        const mailPlus = buildSubscription(PLANS.MAIL);
        mockStores({ subscription: mailPlus });

        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading());

        expect(result.current[0].subscriptions.map(({ ID }) => ID)).toEqual([mailPlus.ID]);
        expect(result.current[0].entitlementCatalog).toBe(multiSubscriptionTestCatalog);
        expect(result.current[0].lumoMultiSubscriptions).toBe(true);
        expect(result.current[1]).toBe(false);
    });

    it('does not wait for the stores when the caller passes the subscription and the catalog', () => {
        const mailPlus = buildSubscription(PLANS.MAIL);
        mockStores({ subscription: undefined, loadingSubscription: true, loadingEntitlementCatalog: true });

        const { result } = renderHook(() =>
            useMultiSubscriptionContextWithLoading(mailPlus, multiSubscriptionTestCatalog)
        );

        expect(result.current[0].subscriptions.map(({ ID }) => ID)).toEqual([mailPlus.ID]);
        expect(result.current[0].lumoMultiSubscriptions).toBe(true);
        expect(result.current[1]).toBe(false);
    });
});
