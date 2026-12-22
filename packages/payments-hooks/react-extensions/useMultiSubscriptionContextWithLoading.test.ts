import { renderHook } from '@testing-library/react';

import { useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import type { MaybeFreeSubscription } from '@proton/payments/core/subscription/interface';
import { multiSubscriptionTestCatalog } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { useMultiSubscriptionContextWithLoading } from './useMultiSubscriptionContextWithLoading';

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
    vi.mocked(useEntitlementCatalogWhen).mockImplementation((isNeeded) => ({
        entitlementCatalog: loadingEntitlementCatalog ? undefined : multiSubscriptionTestCatalog,
        isLoading: isNeeded && loadingEntitlementCatalog,
    }));
};

describe('useMultiSubscriptionContextWithLoading', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockUseFlag().mockImplementation((name) => name === 'LumoMultiSubscriptions');
    });

    it('does not load the catalog for a free user', () => {
        mockStores({ subscription: FREE_SUBSCRIPTION, loadingEntitlementCatalog: true });

        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading());

        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(false);
        expect(result.current[1]).toBe(false);
        expect(result.current[0].subscriptions).toEqual([]);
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

        expect(result.current[0].subscriptions).toEqual([mailPlus]);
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

        expect(result.current[0].subscriptions).toEqual([mailPlus]);
        expect(result.current[0].entitlementCatalog).toBe(multiSubscriptionTestCatalog);
        expect(result.current[0].lumoMultiSubscriptions).toBe(true);
        expect(result.current[1]).toBe(false);
    });

    it('waits for the catalog when only the subscription is supplied', () => {
        const mailPlus = buildSubscription(PLANS.MAIL);
        mockStores({ subscription: undefined, loadingEntitlementCatalog: true });

        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading(mailPlus));

        expect(result.current[0].subscriptions).toEqual([mailPlus]);
        expect(result.current[1]).toBe(true);
    });

    it('waits for the subscription when only the catalog is supplied', () => {
        mockStores({ subscription: undefined, loadingSubscription: true });

        const { result } = renderHook(() =>
            useMultiSubscriptionContextWithLoading(undefined, multiSubscriptionTestCatalog)
        );

        expect(result.current[0].subscriptions).toEqual([]);
        expect(result.current[1]).toBe(true);
        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(false);
    });

    it('does not wait for the stores when the caller passes the subscription and the catalog', () => {
        const mailPlus = buildSubscription(PLANS.MAIL);
        mockStores({ subscription: undefined, loadingSubscription: true, loadingEntitlementCatalog: true });

        const { result } = renderHook(() =>
            useMultiSubscriptionContextWithLoading(mailPlus, multiSubscriptionTestCatalog)
        );

        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(false);
        expect(result.current[0].subscriptions).toEqual([mailPlus]);
        expect(result.current[0].entitlementCatalog).toBe(multiSubscriptionTestCatalog);
        expect(result.current[0].lumoMultiSubscriptions).toBe(true);
        expect(result.current[1]).toBe(false);
    });
});
