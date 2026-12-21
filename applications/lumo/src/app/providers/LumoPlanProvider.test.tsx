import type { ReactNode } from 'react';

import { renderHook } from '@testing-library/react';

import { useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import { ADDON_NAMES, FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import {
    buildLumoSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { USER_ROLES } from '@proton/shared/lib/constants';
import type { User } from '@proton/shared/lib/interfaces/User';
import { formatUser } from '@proton/shared/lib/user/helpers';
import { useFlag } from '@proton/unleash/useFlag';

import { LumoPlanProvider, useLumoPlan } from './LumoPlanProvider';

vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: vi.fn() }));
vi.mock('@proton/account/subscription/hooks', () => ({ useSubscription: vi.fn() }));
vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: vi.fn() }));
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({ useEntitlementCatalogWhen: vi.fn() }));
vi.mock('./IsGuestProvider', () => ({ useIsGuest: () => false }));
vi.mock('../util/userAgent', () => ({ isNativeMobileApp: () => false }));

interface Account {
    subscriptions: Subscription[];
    hasSeat?: boolean;
    multiSubscriptions?: boolean;
    catalog?: { entitlementCatalog: EntitlementCatalog | undefined; isLoading: boolean };
}

const loadedCatalog = { entitlementCatalog: multiSubscriptionTestCatalog, isLoading: false };

const renderPlan = ({
    subscriptions,
    hasSeat = false,
    multiSubscriptions = true,
    catalog = loadedCatalog,
}: Account) => {
    const user = formatUser({
        Role: subscriptions.length > 0 ? USER_ROLES.ADMIN_ROLE : USER_ROLES.FREE_ROLE,
        Subscribed: Number(subscriptions.length > 0),
        NumLumo: Number(hasSeat),
        Delinquent: 0,
        Flags: {},
    } as unknown as User);
    const [primary, ...secondary] = subscriptions;
    const subscription = primary
        ? { ...primary, SecondarySubscriptions: secondary }
        : (FREE_SUBSCRIPTION as unknown as Subscription);

    vi.mocked(useUser).mockReturnValue([user, false]);
    vi.mocked(useSubscription).mockReturnValue([subscription, false]);
    vi.mocked(useOrganization).mockReturnValue([undefined, false]);
    vi.mocked(useFlag).mockImplementation((flag) => {
        return flag === 'LumoPlans2026' || (flag === 'LumoMultiSubscriptions' && multiSubscriptions);
    });
    vi.mocked(useEntitlementCatalogWhen).mockReturnValue(catalog);

    const wrapper = ({ children }: { children: ReactNode }) => {
        return <LumoPlanProvider>{children}</LumoPlanProvider>;
    };
    return renderHook(() => useLumoPlan(), { wrapper }).result.current;
};

const webMailPlus = buildSubscription(PLANS.MAIL);
const webUnlimited = buildSubscription(PLANS.BUNDLE);
const webUnlimitedWithLumoAddon = buildSubscription({ [PLANS.BUNDLE]: 1, [ADDON_NAMES.LUMO_BUNDLE]: 1 });
const webLumoBasic = buildLumoSubscription(PLANS.LUMO_BASIC);
const webLumoPlus = buildLumoSubscription(PLANS.LUMO);

describe('LumoPlanProvider with LumoMultiSubscriptions on', () => {
    it('sells every Lumo plan next to Unlimited, offering Lumo Plus', () => {
        const plan = renderPlan({ subscriptions: [webUnlimited] });

        expect(plan.buyableLumoPlans).toEqual([PLANS.LUMO_BASIC, PLANS.LUMO, PLANS.LUMO_ULTRA]);
        expect(plan.offer).toEqual({ kind: 'checkout', plan: PLANS.LUMO });
    });

    it('offers the next plan to a Lumo subscriber next to Mail Plus', () => {
        const basic = renderPlan({ subscriptions: [webMailPlus, webLumoBasic], hasSeat: true });
        const plus = renderPlan({ subscriptions: [webMailPlus, webLumoPlus], hasSeat: true });

        expect(basic.lumoTier).toBe('basic');
        expect(basic.offer).toEqual({ kind: 'checkout', plan: PLANS.LUMO });
        expect(plus.lumoTier).toBe('plus');
        expect(plus.offer).toEqual({ kind: 'checkout', plan: PLANS.LUMO_ULTRA });
    });

    it('offers nothing to a Lumo add-on holder', () => {
        const plan = renderPlan({ subscriptions: [webUnlimitedWithLumoAddon], hasSeat: true });

        expect(plan.buyableLumoPlans).toEqual([]);
        expect(plan.offer).toEqual({ kind: 'none' });
    });

    it('waits for the entitlement catalog before answering', () => {
        const plan = renderPlan({
            subscriptions: [webMailPlus, webLumoPlus],
            hasSeat: true,
            catalog: { entitlementCatalog: undefined, isLoading: true },
        });

        expect(plan.offer).toBeUndefined();
        expect(plan.buyableLumoPlans).toBeUndefined();
    });

    it('loads the catalog only for subscribers', () => {
        renderPlan({ subscriptions: [] });
        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(false);

        renderPlan({ subscriptions: [webMailPlus] });
        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(true);
    });

    it('keeps the single-subscription rules when the catalog fails to load', () => {
        const plan = renderPlan({
            subscriptions: [webMailPlus, webLumoPlus],
            hasSeat: true,
            catalog: { entitlementCatalog: undefined, isLoading: false },
        });

        expect(plan.offer).toEqual({ kind: 'none' });
    });
});

describe('LumoPlanProvider with LumoMultiSubscriptions off', () => {
    it('offers Lumo Plus next to Unlimited, without the other plans', () => {
        const plan = renderPlan({ subscriptions: [webUnlimited], multiSubscriptions: false });

        expect(plan.buyableLumoPlans).toEqual([]);
        expect(plan.offer).toEqual({ kind: 'checkout', plan: PLANS.LUMO });
        expect(useEntitlementCatalogWhen).toHaveBeenLastCalledWith(false);
    });

    it('offers nothing to a Lumo subscriber next to Mail Plus', () => {
        const plan = renderPlan({
            subscriptions: [webMailPlus, webLumoPlus],
            hasSeat: true,
            multiSubscriptions: false,
        });

        expect(plan.offer).toEqual({ kind: 'none' });
    });
});

describe('LumoPlanProvider for Visionary', () => {
    it('finds Visionary when it is not the primary subscription', () => {
        const plan = renderPlan({ subscriptions: [webMailPlus, buildSubscription(PLANS.VISIONARY)], hasSeat: true });

        expect(plan.isVisionary).toBe(true);
        expect(plan.lumoTier).toBe('visionary');
    });
});
