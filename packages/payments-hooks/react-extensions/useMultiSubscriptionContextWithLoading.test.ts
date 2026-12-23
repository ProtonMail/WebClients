import { renderHook } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { multiSubscriptionTestCatalog } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { useMultiSubscriptionContextWithLoading } from './useMultiSubscriptionContextWithLoading';

vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useAllSubscriptions: vi.fn(),
}));

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementCatalogWhen: vi.fn(),
}));

const mockStores = ({
    subscriptions,
    loadingSubscription = false,
    loadingEntitlementCatalog = false,
}: {
    subscriptions: Subscription[] | undefined;
    loadingSubscription?: boolean;
    loadingEntitlementCatalog?: boolean;
}) => {
    vi.mocked(useAllSubscriptions).mockReturnValue([subscriptions, loadingSubscription]);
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
        mockStores({ subscriptions: [], loadingEntitlementCatalog: true });

        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading());

        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(false);
        expect(result.current[1]).toBe(false);
        expect(result.current[0].subscriptions).toEqual([]);
    });

    it('is loading while the subscription loads', () => {
        mockStores({ subscriptions: undefined, loadingSubscription: true });

        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading());

        expect(result.current[0].subscriptions).toEqual([]);
        expect(result.current[1]).toBe(true);
    });

    it('is loading while the entitlement catalog loads for a user with a subscription', () => {
        const mailPlus = buildSubscription(PLANS.MAIL);
        mockStores({ subscriptions: [mailPlus], loadingEntitlementCatalog: true });

        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading());

        expect(result.current[0].subscriptions).toEqual([mailPlus]);
        expect(result.current[0].lumoMultiSubscriptions).toBe(false);
        expect(result.current[1]).toBe(true);
    });

    it('withholds the catalog until the subscription list is available', () => {
        mockStores({ subscriptions: undefined });

        const { result, rerender } = renderHook(() => useMultiSubscriptionContextWithLoading());

        expect(result.current[0].subscriptions).toEqual([]);
        expect(result.current[1]).toBe(false);
        expect(result.current[0].entitlementCatalog).toBeUndefined();

        mockStores({ subscriptions: [] });
        rerender();

        expect(result.current[0].entitlementCatalog).toBe(multiSubscriptionTestCatalog);
        expect(result.current[1]).toBe(false);
        expect(useEntitlementCatalogWhen).not.toHaveBeenCalledWith(true);
    });

    it('keeps both subscriptions while the catalog loads and when it arrives', () => {
        const subscriptions = [buildSubscription(PLANS.MAIL), buildSubscription(PLANS.LUMO)];
        mockStores({ subscriptions, loadingEntitlementCatalog: true });
        const { result, rerender } = renderHook(() => useMultiSubscriptionContextWithLoading());

        expect(result.current[0].subscriptions).toEqual(subscriptions);
        expect(result.current[1]).toBe(true);

        mockStores({ subscriptions });
        rerender();

        expect(result.current[0].subscriptions).toEqual(subscriptions);
        expect(result.current[0].entitlementCatalog).toBe(multiSubscriptionTestCatalog);
        expect(result.current[1]).toBe(false);
    });

    it('respects a free override even when the store has paid subscriptions', () => {
        mockStores({ subscriptions: [buildSubscription(PLANS.MAIL)], loadingEntitlementCatalog: true });
        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading(FREE_SUBSCRIPTION));

        expect(result.current[0].subscriptions).toEqual([]);
        expect(result.current[1]).toBe(false);
        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(false);
    });

    it('is ready with the catalog once both have loaded', () => {
        const mailPlus = buildSubscription(PLANS.MAIL);
        mockStores({ subscriptions: [mailPlus] });

        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading());

        expect(result.current[0].subscriptions).toEqual([mailPlus]);
        expect(result.current[0].entitlementCatalog).toBe(multiSubscriptionTestCatalog);
        expect(result.current[0].lumoMultiSubscriptions).toBe(true);
        expect(result.current[1]).toBe(false);
    });

    it('waits for the catalog when only the subscription is supplied', () => {
        const mailPlus = buildSubscription(PLANS.MAIL);
        mockStores({ subscriptions: undefined, loadingEntitlementCatalog: true });

        const { result } = renderHook(() => useMultiSubscriptionContextWithLoading(mailPlus));

        expect(result.current[0].subscriptions).toEqual([mailPlus]);
        expect(result.current[1]).toBe(true);
    });

    it('waits for the subscription when only the catalog is supplied', () => {
        mockStores({ subscriptions: undefined, loadingSubscription: true });

        const { result } = renderHook(() =>
            useMultiSubscriptionContextWithLoading(undefined, multiSubscriptionTestCatalog)
        );

        expect(result.current[0].subscriptions).toEqual([]);
        expect(result.current[1]).toBe(true);
        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(false);
    });

    it('does not wait for the stores when the caller passes the subscription and the catalog', () => {
        const mailPlus = buildSubscription(PLANS.MAIL);
        mockStores({ subscriptions: undefined, loadingSubscription: true, loadingEntitlementCatalog: true });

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
