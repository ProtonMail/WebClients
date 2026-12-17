import { renderHook } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalog, useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import { PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import {
    buildLumoSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { APPS } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { useCanOfferPlanForMissingApp } from './useCanOfferPlanForMissingApp';

vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useAllSubscriptions: vi.fn(),
}));

vi.mock('@proton/account/subscription/hooks', () => ({
    useSubscription: vi.fn(),
}));

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementCatalog: vi.fn(),
    useEntitlementCatalogWhen: vi.fn(),
}));

vi.mock('@proton/account/user/hooks', () => ({
    useUser: vi.fn(),
}));

const mockAccount = ({ isFree, subscriptions }: { isFree: boolean; subscriptions: Subscription[] }) => {
    const [first, ...others] = subscriptions;
    vi.mocked(useUser).mockReturnValue([{ isFree } as UserModel, false]);
    vi.mocked(useSubscription).mockReturnValue([
        first ? { ...first, SecondarySubscriptions: others } : undefined,
        false,
    ] as ReturnType<typeof useSubscription>);
    vi.mocked(useAllSubscriptions).mockReturnValue([subscriptions, false]);
};

describe('useCanOfferPlanForMissingApp', () => {
    beforeEach(() => {
        vi.mocked(useEntitlementCatalog).mockReturnValue([multiSubscriptionTestCatalog, false]);
        vi.mocked(useEntitlementCatalogWhen).mockReturnValue({
            entitlementCatalog: multiSubscriptionTestCatalog,
            isLoading: false,
        });
        mockUseFlag().mockImplementation((name) => name === 'LumoMultiSubscriptions');
    });

    it('offers Mail Plus to a free user on Mail', () => {
        mockAccount({ isFree: true, subscriptions: [] });

        const { result } = renderHook(() => useCanOfferPlanForMissingApp(APPS.PROTONMAIL, PLANS.MAIL));

        expect(result.current).toEqual([true, false]);
    });

    it('offers Mail Plus to a web Lumo Plus subscriber on Mail, next to Lumo Plus', () => {
        mockAccount({ isFree: false, subscriptions: [buildLumoSubscription(PLANS.LUMO)] });

        const { result } = renderHook(() => useCanOfferPlanForMissingApp(APPS.PROTONMAIL, PLANS.MAIL));

        expect(result.current).toEqual([true, false]);
    });

    it('does not offer Mail Plus to a Pass Plus subscriber on Mail, because it would replace Pass Plus', () => {
        mockAccount({ isFree: false, subscriptions: [buildSubscription(PLANS.PASS)] });

        const { result } = renderHook(() => useCanOfferPlanForMissingApp(APPS.PROTONMAIL, PLANS.MAIL));

        expect(result.current).toEqual([false, false]);
    });

    it('does not offer Mail Plus to a Mail Plus subscriber on Mail', () => {
        mockAccount({ isFree: false, subscriptions: [buildSubscription(PLANS.MAIL)] });

        const { result } = renderHook(() => useCanOfferPlanForMissingApp(APPS.PROTONMAIL, PLANS.MAIL));

        expect(result.current).toEqual([false, false]);
    });

    it('does not offer Drive Plus next to Mail Plus and Lumo Plus, which the purchase rules refuse', () => {
        mockAccount({
            isFree: false,
            subscriptions: [
                buildSubscription(PLANS.MAIL, { ID: 'mail' }),
                buildLumoSubscription(PLANS.LUMO, { ID: 'lumo' }),
            ],
        });

        const { result } = renderHook(() => useCanOfferPlanForMissingApp(APPS.PROTONDRIVE, PLANS.DRIVE));

        expect(result.current).toEqual([false, false]);
    });

    it('offers nothing to a paid member who cannot read the subscriptions', () => {
        mockAccount({ isFree: false, subscriptions: [] });

        const { result } = renderHook(() => useCanOfferPlanForMissingApp(APPS.PROTONDRIVE, PLANS.DRIVE));

        expect(result.current).toEqual([false, false]);
    });

    it('reports loading while the subscriptions load', () => {
        mockAccount({ isFree: true, subscriptions: [] });
        vi.mocked(useAllSubscriptions).mockReturnValue([undefined, true]);

        const { result } = renderHook(() => useCanOfferPlanForMissingApp(APPS.PROTONMAIL, PLANS.MAIL));

        expect(result.current).toEqual([true, true]);
    });
});
