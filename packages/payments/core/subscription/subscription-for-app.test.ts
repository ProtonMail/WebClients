import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';

import { buildEntitlementCatalog } from '../../testing/buildEntitlementCatalog';
import { buildSubscription } from '../../testing/buildSubscription';
import { ADDON_NAMES, PLANS } from '../constants';
import { EntitlementName } from '../entitlements/entitlement-names';
import type { PlanIDs } from '../interface';
import type { Subscription } from './interface';
import {
    appsByProductFlag,
    getProductFlagForApp,
    getSettingsApp,
    getSubscriptionForApp,
    getSubscriptionWithAppProduct,
    getSubscriptionsCoveringApp,
    isMissingAppProduct,
} from './subscription-for-app';

const catalogWithProdProductFlags = buildEntitlementCatalog(
    {
        [PLANS.MAIL]: [EntitlementName.FlagsInbox],
        [PLANS.MAIL_PRO]: [EntitlementName.FlagsInbox, EntitlementName.Business],
        [PLANS.VPN2024]: [EntitlementName.FlagsVpn],
        [PLANS.DRIVE]: [EntitlementName.FlagsDrive],
        [PLANS.LUMO]: [EntitlementName.FlagsLumo],
        [PLANS.BUNDLE]: [
            EntitlementName.FlagsInbox,
            EntitlementName.FlagsDrive,
            EntitlementName.FlagsPass,
            EntitlementName.FlagsVpn,
            EntitlementName.FlagsWallet,
        ],
    },
    {
        [ADDON_NAMES.LUMO_MAIL]: [EntitlementName.FlagsLumo],
    }
);

const subscriptionsFor = (...planIDs: (PLANS | PlanIDs)[]): Subscription[] =>
    planIDs.map((plan) => buildSubscription(plan));

const pickSubscription = (subscriptions: Subscription[], appName: APP_NAMES) =>
    getSubscriptionForApp(subscriptions, catalogWithProdProductFlags, appName);

describe('getSubscriptionForApp', () => {
    it.each([APPS.PROTONMAIL, APPS.PROTONDRIVE, APPS.PROTONACCOUNT] as const)(
        'returns the only subscription in %s, whether it covers the app or not',
        (appName) => {
            const subscriptions = subscriptionsFor(PLANS.VPN2024);

            expect(pickSubscription(subscriptions, appName)).toBe(subscriptions[0]);
        }
    );

    it('returns the subscription that covers the app when it is not the first one', () => {
        const [vpn, mail] = subscriptionsFor(PLANS.VPN2024, PLANS.MAIL);

        expect(pickSubscription([vpn, mail], APPS.PROTONMAIL)).toBe(mail);
        expect(pickSubscription([vpn, mail], APPS.PROTONCALENDAR)).toBe(mail);
        expect(pickSubscription([vpn, mail], APPS.PROTONVPN_SETTINGS)).toBe(vpn);
    });

    it('prefers the subscription whose plan covers more products', () => {
        const [mail, bundle] = subscriptionsFor(PLANS.MAIL, PLANS.BUNDLE);

        expect(pickSubscription([mail, bundle], APPS.PROTONMAIL)).toBe(bundle);
    });

    it('keeps list order when two candidates cover as many products', () => {
        const [mail, mailPro] = subscriptionsFor(PLANS.MAIL, PLANS.MAIL_PRO);

        expect(pickSubscription([mail, mailPro], APPS.PROTONMAIL)).toBe(mail);
        expect(pickSubscription([mailPro, mail], APPS.PROTONMAIL)).toBe(mailPro);
    });

    it('returns the first subscription when none covers the app', () => {
        const [mail, vpn] = subscriptionsFor(PLANS.MAIL, PLANS.VPN2024);

        expect(pickSubscription([mail, vpn], APPS.PROTONDRIVE)).toBe(mail);
    });

    it('returns the first subscription in apps without a product', () => {
        const [vpn, bundle] = subscriptionsFor(PLANS.VPN2024, PLANS.BUNDLE);

        expect(pickSubscription([vpn, bundle], APPS.PROTONACCOUNT)).toBe(vpn);
    });

    it('counts a product granted by an addon', () => {
        const [vpn, mailWithLumo] = subscriptionsFor(PLANS.VPN2024, { [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 });

        expect(pickSubscription([vpn, mailWithLumo], APPS.PROTONLUMO)).toBe(mailWithLumo);
    });

    it('returns the first subscription while the catalog is not loaded', () => {
        const [vpn, mail] = subscriptionsFor(PLANS.VPN2024, PLANS.MAIL);

        expect(getSubscriptionForApp([vpn, mail], undefined, APPS.PROTONMAIL)).toBe(vpn);
    });

    it('returns undefined without subscriptions', () => {
        expect(pickSubscription([], APPS.PROTONMAIL)).toBeUndefined();
    });
});

describe('getSubscriptionWithAppProduct', () => {
    const pickSubscriptionWithProduct = (subscriptions: Subscription[], appName: APP_NAMES) =>
        getSubscriptionWithAppProduct(subscriptions, catalogWithProdProductFlags, appName);

    it('returns the subscription that covers the app when it is not the first one', () => {
        const [vpn, mail] = subscriptionsFor(PLANS.VPN2024, PLANS.MAIL);

        expect(pickSubscriptionWithProduct([vpn, mail], APPS.PROTONMAIL)).toBe(mail);
    });

    it('prefers the subscription whose plan covers more products', () => {
        const [mail, bundle] = subscriptionsFor(PLANS.MAIL, PLANS.BUNDLE);

        expect(pickSubscriptionWithProduct([mail, bundle], APPS.PROTONMAIL)).toBe(bundle);
    });

    it.each([
        [APPS.PROTONDRIVE, [PLANS.MAIL, PLANS.VPN2024]],
        [APPS.PROTONMAIL, [PLANS.VPN2024]],
        [APPS.PROTONACCOUNT, [PLANS.VPN2024, PLANS.BUNDLE]],
        [APPS.PROTONMAIL, []],
    ] as const)('returns undefined in %s with %j, where no subscription covers the app', (appName, plans) => {
        expect(pickSubscriptionWithProduct(subscriptionsFor(...plans), appName)).toBeUndefined();
    });

    it('returns undefined while the catalog is not loaded', () => {
        const subscriptions = subscriptionsFor(PLANS.MAIL);

        expect(getSubscriptionWithAppProduct(subscriptions, undefined, APPS.PROTONMAIL)).toBeUndefined();
    });
});

describe('getProductFlagForApp', () => {
    it.each([
        [APPS.PROTONMAIL, EntitlementName.FlagsInbox],
        [APPS.PROTONCALENDAR, EntitlementName.FlagsInbox],
        [APPS.PROTONDRIVE, EntitlementName.FlagsDrive],
        [APPS.PROTONDOCS, EntitlementName.FlagsDrive],
        [APPS.PROTONSHEETS, EntitlementName.FlagsDrive],
        [APPS.PROTONPASS, EntitlementName.FlagsPass],
        [APPS.PROTONVPN_SETTINGS, EntitlementName.FlagsVpn],
        [APPS.PROTONLUMO, EntitlementName.FlagsLumo],
        [APPS.PROTONMEET, EntitlementName.FlagsMeet],
        [APPS.PROTONWALLET, EntitlementName.FlagsWallet],
        [APPS.PROTONACCOUNT, undefined],
        [APPS.PROTONCONTACTS, undefined],
    ] as const)('maps %s to %s', (appName, productFlag) => {
        expect(getProductFlagForApp(appName)).toBe(productFlag);
    });

    it('maps every app to at most one product', () => {
        const mappedApps = Object.values(appsByProductFlag).flat();

        expect(new Set(mappedApps).size).toBe(mappedApps.length);
    });
});

describe('isMissingAppProduct', () => {
    it.each([
        [APPS.PROTONMAIL, [], true, true],
        [APPS.PROTONMAIL, [PLANS.LUMO], false, true],
        [APPS.PROTONMAIL, [PLANS.MAIL], false, false],
        [APPS.PROTONMAIL, [PLANS.VPN2024, PLANS.BUNDLE], false, false],
        [APPS.PROTONVPN_SETTINGS, [PLANS.MAIL, PLANS.DRIVE], false, true],
        [APPS.PROTONLUMO, [{ [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 }], false, false],
        [APPS.PROTONMAIL, [], false, false],
        [APPS.PROTONACCOUNT, [PLANS.LUMO], false, false],
        [APPS.PROTONACCOUNT, [], true, true],
    ] as const)('in %s with %j and isFree %s gives %s', (app, plans, isFree, missing) => {
        const subscriptions = subscriptionsFor(...plans);

        expect(
            isMissingAppProduct({ app, subscriptions, entitlementCatalog: catalogWithProdProductFlags, isFree })
        ).toBe(missing);
    });

    it('falls back to isFree while the catalog is not loaded', () => {
        const subscriptions = subscriptionsFor(PLANS.LUMO);

        expect(
            isMissingAppProduct({ app: APPS.PROTONMAIL, subscriptions, entitlementCatalog: undefined, isFree: false })
        ).toBe(false);
    });
});

describe('getSubscriptionsCoveringApp', () => {
    const subscriptionsWithPlanIds = (...plans: PLANS[]) => plans.map((plan) => buildSubscription(plan, { ID: plan }));

    const coveringIds = (subscriptions: Subscription[], appName: APP_NAMES) =>
        getSubscriptionsCoveringApp(subscriptions, catalogWithProdProductFlags, appName).map(({ ID }) => ID);

    it('keeps only the subscriptions granting the product flag of the app', () => {
        const subscriptions = subscriptionsWithPlanIds(PLANS.MAIL, PLANS.LUMO, PLANS.DRIVE, PLANS.BUNDLE);

        expect(coveringIds(subscriptions, APPS.PROTONMAIL)).toEqual([PLANS.MAIL, PLANS.BUNDLE]);
        expect(coveringIds(subscriptions, APPS.PROTONCALENDAR)).toEqual([PLANS.MAIL, PLANS.BUNDLE]);
        expect(coveringIds(subscriptions, APPS.PROTONDRIVE)).toEqual([PLANS.DRIVE, PLANS.BUNDLE]);
    });

    it('returns no subscription for an app without a product flag', () => {
        expect(coveringIds(subscriptionsWithPlanIds(PLANS.MAIL, PLANS.BUNDLE), APPS.PROTONACCOUNT)).toEqual([]);
    });
});

describe('getSettingsApp', () => {
    it.each([
        ['/mail/dashboard', APPS.PROTONMAIL],
        ['/u/1/drive/storage', APPS.PROTONDRIVE],
        ['/pass/dashboard', APPS.PROTONPASS],
        ['/vpn/dashboard', APPS.PROTONVPN_SETTINGS],
        ['/lumo/dashboard', APPS.PROTONLUMO],
        ['/dashboard', APPS.PROTONACCOUNT],
        ['/u/0/recovery', APPS.PROTONACCOUNT],
    ] as const)('reads %s in the account app as %s', (pathname, expected) => {
        expect(getSettingsApp(APPS.PROTONACCOUNT, pathname)).toBe(expected);
    });

    it.each([APPS.PROTONMAIL, APPS.PROTONLUMO, APPS.PROTONVPN_SETTINGS] as const)(
        'keeps %s whatever the pathname',
        (appName) => {
            expect(getSettingsApp(appName, '/drive/dashboard')).toBe(appName);
        }
    );
});
