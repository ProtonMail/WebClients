import type { ReactNode } from 'react';

import { screen } from '@testing-library/react';

import { useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { CYCLE, FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import {
    buildLumoSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { buildPreloadedState } from '../../../testing/buildPreloadedState';
import { renderWithProviders } from '../../../testing/renderWithProviders';
import AccountLockedUpsellModal from './AccountLockedUpsellModal';

vi.mock('./AccountLockedUpsellForm', () => ({
    __esModule: true,
    default: ({ renderPlanSelect }: { renderPlanSelect: () => ReactNode }) => renderPlanSelect(),
}));
vi.mock('../../selectTwo/SelectTwo', () => ({
    __esModule: true,
    default: ({ children }: { children: ReactNode }) => <ul>{children}</ul>,
}));
vi.mock('../../option/Option', () => ({
    __esModule: true,
    default: ({ value }: { value: Plan }) => <li data-testid="plan-option">{value.Name}</li>,
}));
vi.mock('../config/useUpsellConfig', () => ({
    __esModule: true,
    default: () => ({ onUpgrade: vi.fn() }),
}));
vi.mock('@proton/account/paymentStatus/hooks', () => ({
    __esModule: true,
    usePaymentStatus: () => [{ CountryCode: 'CH', VendorStates: {} }, false],
}));
vi.mock('@proton/account/entitlementCatalog/hooks', async () => ({
    ...(await vi.importActual('@proton/account/entitlementCatalog/hooks')),
    useEntitlementCatalogWhen: vi.fn(),
}));

const subscriptionOf = (
    planName: PLANS,
    External = SubscriptionPlatform.Default,
    Cycle: CYCLE = CYCLE.YEARLY
): Subscription => ({
    ...buildLumoSubscription(planName, { External, Cycle, Currency: 'EUR' }),
    ID: `${planName}-${External}`,
});

const renderPlanOptions = (subscriptions: Subscription[], lumoMultiSubscriptions: boolean) => {
    mockUseFlag().mockImplementation((name) => lumoMultiSubscriptions && name === 'LumoMultiSubscriptions');
    const [first, ...others] = subscriptions;

    renderWithProviders(<AccountLockedUpsellModal open onSubscribed={vi.fn()} />, {
        preloadedState: buildPreloadedState({
            user: { Currency: 'EUR' },
            subscription: first
                ? { ...first, SecondarySubscriptions: others }
                : (FREE_SUBSCRIPTION as unknown as Subscription),
        }),
    });

    return screen.queryAllByTestId('plan-option').map((option) => option.textContent);
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useEntitlementCatalogWhen).mockReturnValue({
        entitlementCatalog: multiSubscriptionTestCatalog,
        isLoading: false,
    });
});

describe('AccountLockedUpsellModal plan options', () => {
    const allOptions = [PLANS.MAIL, PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY];

    it.each([true, false])('offers every plan to a free user, LumoMultiSubscriptions %s', (flag) => {
        expect(renderPlanOptions([], flag)).toEqual(allOptions);
    });

    it.each([true, false])('offers every plan to a monthly Mail Plus subscriber, LumoMultiSubscriptions %s', (flag) => {
        expect(
            renderPlanOptions([subscriptionOf(PLANS.MAIL, SubscriptionPlatform.Default, CYCLE.MONTHLY)], flag)
        ).toEqual(allOptions);
    });

    it.each([true, false])(
        'drops Mail Plus for a yearly Mail Plus subscriber, whose checkout refuses the same plan and cycle, LumoMultiSubscriptions %s',
        (flag) => {
            expect(renderPlanOptions([subscriptionOf(PLANS.MAIL)], flag)).toEqual([
                PLANS.BUNDLE,
                PLANS.DUO,
                PLANS.FAMILY,
            ]);
        }
    );

    it.each([true, false])('offers every plan to a VPN + Pass subscriber, LumoMultiSubscriptions %s', (flag) => {
        expect(renderPlanOptions([subscriptionOf(PLANS.VPN_PASS_BUNDLE)], flag)).toEqual(allOptions);
    });

    it.each([
        { store: 'App Store', platform: SubscriptionPlatform.iOS, flag: true },
        { store: 'App Store', platform: SubscriptionPlatform.iOS, flag: false },
        { store: 'Google Play', platform: SubscriptionPlatform.Android, flag: true },
        { store: 'Google Play', platform: SubscriptionPlatform.Android, flag: false },
    ] as const)(
        'offers neither Duo nor Family to a Lumo Plus subscriber from $store, LumoMultiSubscriptions $flag',
        ({ platform, flag }) => {
            expect(renderPlanOptions([subscriptionOf(PLANS.LUMO, platform)], flag)).toEqual([PLANS.MAIL, PLANS.BUNDLE]);
        }
    );

    it.each([
        { flag: true, expected: [PLANS.BUNDLE] },
        { flag: false, expected: [PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY] },
    ] as const)(
        'offers $expected next to yearly web Mail Plus and web Lumo Plus, LumoMultiSubscriptions $flag',
        ({ flag, expected }) => {
            expect(renderPlanOptions([subscriptionOf(PLANS.MAIL), subscriptionOf(PLANS.LUMO)], flag)).toEqual(expected);
        }
    );
});
