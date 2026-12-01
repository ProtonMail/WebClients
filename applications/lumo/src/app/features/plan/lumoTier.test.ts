import { ADDON_NAMES, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildLumoSubscription } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import { getLumoTier, getTierUpgrades } from './lumoTier';

const subscriptionWith = (...planNames: string[]): Subscription => {
    return { Plans: planNames.map((Name) => ({ Name, Type: 1, Quantity: 1 })) } as unknown as Subscription;
};

const base = { isGuest: false, hasLumoSeat: false, hasLumoB2B: false, isVisionary: false, subscriptions: [] };

describe('getLumoTier', () => {
    it('tells guests and free users apart', () => {
        expect(getLumoTier({ ...base, isGuest: true })).toBe('guest');
        expect(getLumoTier(base)).toBe('free');
    });

    it('reads Basic and Ultra from any subscription, Lumo being a second subscription', () => {
        const mailPlus = subscriptionWith(PLANS.MAIL);

        expect(
            getLumoTier({ ...base, hasLumoSeat: true, subscriptions: [mailPlus, subscriptionWith(PLANS.LUMO_BASIC)] })
        ).toBe('basic');
        expect(
            getLumoTier({ ...base, hasLumoSeat: true, subscriptions: [mailPlus, subscriptionWith(PLANS.LUMO_ULTRA)] })
        ).toBe('ultra');
    });

    it('counts any other Lumo seat as Plus', () => {
        expect(getLumoTier({ ...base, hasLumoSeat: true, subscriptions: [subscriptionWith(PLANS.LUMO)] })).toBe('plus');
        expect(getLumoTier({ ...base, hasLumoSeat: true })).toBe('plus');
    });

    it('counts a consumer Lumo add-on as Plus, and a business one as business (tagged Pro)', () => {
        const mailPlusWithLumo = buildSubscription({ [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 });
        const mailProWithLumo = buildSubscription({ [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.LUMO_MAIL_PRO]: 1 });

        expect(getLumoTier({ ...base, hasLumoSeat: true, subscriptions: [mailPlusWithLumo] })).toBe('plus');
        expect(getLumoTier({ ...base, hasLumoSeat: true, hasLumoB2B: true, subscriptions: [mailProWithLumo] })).toBe(
            'business'
        );
    });

    it('puts Visionary, then business seats, before the consumer tiers', () => {
        expect(getLumoTier({ ...base, hasLumoSeat: true, isVisionary: true })).toBe('visionary');
        expect(getLumoTier({ ...base, hasLumoSeat: true, hasLumoB2B: true })).toBe('business');
    });
});

describe('getTierUpgrades', () => {
    const ios = { External: SubscriptionPlatform.iOS };
    const webMailPlus = buildSubscription(PLANS.MAIL, { Currency: 'USD' });
    const webMailPlusWithLumoAddon = buildSubscription({ [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 });
    const webBusinessWithLumoAddon = buildSubscription({ [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.LUMO_MAIL_PRO]: 1 });
    const webLumoBasic = buildLumoSubscription(PLANS.LUMO_BASIC);
    const webLumoPlus = buildLumoSubscription(PLANS.LUMO, { Currency: 'USD' });
    const webLumoUltra = buildLumoSubscription(PLANS.LUMO_ULTRA);
    const iosLumoBasic = buildLumoSubscription(PLANS.LUMO_BASIC, ios);
    const webFamily = buildSubscription(PLANS.FAMILY);
    const webVisionary = buildSubscription(PLANS.VISIONARY);

    it('offers every Lumo plan to a user without a subscription', () => {
        expect(getTierUpgrades([])).toEqual([PLANS.LUMO_BASIC, PLANS.LUMO, PLANS.LUMO_ULTRA]);
    });

    it('offers the plans above a web Lumo subscription', () => {
        expect(getTierUpgrades([webLumoBasic])).toEqual([PLANS.LUMO, PLANS.LUMO_ULTRA]);
        expect(getTierUpgrades([webLumoPlus])).toEqual([PLANS.LUMO_ULTRA]);
        expect(getTierUpgrades([webLumoUltra])).toEqual([]);
    });

    it.each([
        ['Mail Plus (offered Lumo Plus by getLumoOffer instead)', [webMailPlus]],
        ['the Lumo add-on on Mail Plus (Ultra would replace Mail Plus)', [webMailPlusWithLumoAddon]],
        ['the Lumo add-on on a business plan', [webBusinessWithLumoAddon]],
        ['Lumo Basic from the App Store', [iosLumoBasic]],
        ['Family', [webFamily]],
        ['Visionary', [webVisionary]],
        ['Mail Plus next to Lumo Plus', [webMailPlus, webLumoPlus]],
    ])('offers no tier with %s', (_, subscriptions) => {
        expect(getTierUpgrades(subscriptions)).toEqual([]);
    });
});
