import { subDays } from 'date-fns';

import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { APPS } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import { getIsEligible } from './eligibility';

const eligibleUser = {
    isDelinquent: false,
    canPay: true,
    Flags: { 'pass-lifetime': false },
} as UserModel;

const validMailConfig = {
    APP_NAME: APPS.PROTONMAIL,
} as ProtonConfig;

const validDriveConfig = {
    APP_NAME: APPS.PROTONDRIVE,
} as ProtonConfig;

const eligibleMailSubscription = {
    Cycle: CYCLE.YEARLY,
    Plans: [
        {
            Name: PLANS.MAIL,
        },
    ],
    External: SubscriptionPlatform.Default,
    PeriodStart: subDays(new Date(), 180).getTime() / 1000,
} as Subscription;

const eligibleDriveSubscription = {
    Cycle: CYCLE.YEARLY,
    Plans: [
        {
            Name: PLANS.DRIVE,
        },
    ],
    External: SubscriptionPlatform.Default,
    PeriodStart: subDays(new Date(), 180).getTime() / 1000,
} as Subscription;

describe.each([false, true])('go unlimited offer eligibility, LumoMultiSubscriptions %s', (lumoMultiSubscriptions) => {
    const contextOf = (subscription: Subscription | undefined) =>
        buildMultiSubscriptionContext(subscription ? [subscription] : [], lumoMultiSubscriptions);

    it('should return true, the user met all mail requirements', () => {
        expect(
            getIsEligible({
                user: eligibleUser,
                multiSubscriptionContext: contextOf(eligibleMailSubscription),
                protonConfig: validMailConfig,
                parentApp: APPS.PROTONMAIL,
            })
        ).toBeTruthy();
    });

    it('should return true, the user met all drive requirements', () => {
        expect(
            getIsEligible({
                user: eligibleUser,
                multiSubscriptionContext: contextOf(eligibleDriveSubscription),
                protonConfig: validDriveConfig,
                parentApp: APPS.PROTONDRIVE,
            })
        ).toBeTruthy();
    });

    it('should return false, there is no subscription', () => {
        expect(
            getIsEligible({
                user: eligibleUser,
                multiSubscriptionContext: contextOf(undefined),
                protonConfig: validMailConfig,
                parentApp: APPS.PROTONMAIL,
            })
        ).toBeFalsy();
    });

    it('should return false, the subscription is managed externally (android)', () => {
        expect(
            getIsEligible({
                user: eligibleUser,
                multiSubscriptionContext: contextOf({
                    ...eligibleDriveSubscription,
                    External: SubscriptionPlatform.Android,
                }),
                protonConfig: validMailConfig,
                parentApp: APPS.PROTONMAIL,
            })
        ).toBeFalsy();
    });

    it('should return false, the subscription is managed externally (iOS)', () => {
        expect(
            getIsEligible({
                user: eligibleUser,
                multiSubscriptionContext: contextOf({
                    ...eligibleMailSubscription,
                    External: SubscriptionPlatform.iOS,
                }),
                protonConfig: validMailConfig,
                parentApp: APPS.PROTONMAIL,
            })
        ).toBeFalsy();
    });

    it('should return false, the subscription is not eligible cycle', () => {
        expect(
            getIsEligible({
                user: eligibleUser,
                multiSubscriptionContext: contextOf({ ...eligibleMailSubscription, Cycle: CYCLE.MONTHLY }),
                protonConfig: validMailConfig,
                parentApp: APPS.PROTONMAIL,
            })
        ).toBeFalsy();
    });

    it('should return false, the subscription has a scheduled subscription', () => {
        expect(
            getIsEligible({
                user: eligibleUser,
                multiSubscriptionContext: contextOf({
                    ...eligibleMailSubscription,
                    UpcomingSubscription: eligibleMailSubscription,
                }),
                protonConfig: validMailConfig,
                parentApp: APPS.PROTONMAIL,
            })
        ).toBeFalsy();
    });

    it('should return false, the subscription is 2 days old', () => {
        expect(
            getIsEligible({
                user: eligibleUser,
                multiSubscriptionContext: contextOf({
                    ...eligibleMailSubscription,
                    PeriodStart: subDays(new Date(), 2).getTime() / 1000,
                }),
                protonConfig: validMailConfig,
                parentApp: APPS.PROTONMAIL,
            })
        ).toBeFalsy();
    });

    it('should return false, the user cannot pay', () => {
        expect(
            getIsEligible({
                user: { ...eligibleUser, canPay: false },
                multiSubscriptionContext: contextOf(eligibleMailSubscription),
                protonConfig: validMailConfig,
                parentApp: APPS.PROTONMAIL,
            })
        ).toBeFalsy();
    });

    it('should return false, the user is delinquent', () => {
        expect(
            getIsEligible({
                user: { ...eligibleUser, isDelinquent: true },
                multiSubscriptionContext: contextOf(eligibleMailSubscription),
                protonConfig: validMailConfig,
                parentApp: APPS.PROTONMAIL,
            })
        ).toBeFalsy();
    });

    it('should return false, the user has a pass lifetime', () => {
        expect(
            getIsEligible({
                user: { ...eligibleUser, Flags: { 'pass-lifetime': true } as any },
                multiSubscriptionContext: contextOf(eligibleMailSubscription),
                protonConfig: validMailConfig,
                parentApp: APPS.PROTONMAIL,
            })
        ).toBeFalsy();
    });
});

describe('go unlimited offer eligibility with several subscriptions', () => {
    const subscribedLongAgo = { PeriodStart: subDays(new Date(), 180).getTime() / 1000 };
    const webMailPlus = buildSubscription(PLANS.MAIL, { ...subscribedLongAgo, ID: 'web-mail' });
    const iosMailPlus = buildSubscription(PLANS.MAIL, {
        ...subscribedLongAgo,
        ID: 'ios-mail',
        External: SubscriptionPlatform.iOS,
    });
    const webDrivePlus = buildSubscription(PLANS.DRIVE, { ...subscribedLongAgo, ID: 'web-drive' });
    const monthlyMailPlus = buildSubscription(
        { planName: PLANS.MAIL, currency: 'EUR', cycle: CYCLE.MONTHLY },
        { ...subscribedLongAgo, ID: 'monthly-mail' }
    );
    const webVpnPlus = buildSubscription(PLANS.VPN2024, { ID: 'web-vpn' });
    const webLumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'web-lumo' });
    const iosLumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'ios-lumo', External: SubscriptionPlatform.iOS });

    it.each([
        {
            name: 'web Lumo Plus listed before web Mail Plus',
            subscriptions: [webLumoPlus, webMailPlus],
            flagOff: true,
            flagOn: true,
        },
        {
            name: 'iOS Lumo Plus and web Mail Plus',
            subscriptions: [iosLumoPlus, webMailPlus],
            flagOff: true,
            flagOn: true,
        },
        {
            name: 'web Lumo Plus and web Drive Plus',
            subscriptions: [webLumoPlus, webDrivePlus],
            flagOff: true,
            flagOn: true,
        },
        {
            name: 'web Lumo Plus and iOS Mail Plus',
            subscriptions: [webLumoPlus, iosMailPlus],
            flagOff: false,
            flagOn: false,
        },
        {
            name: 'web Lumo Plus and monthly Mail Plus',
            subscriptions: [webLumoPlus, monthlyMailPlus],
            flagOff: false,
            flagOn: false,
        },
        { name: 'web Lumo Plus only', subscriptions: [webLumoPlus], flagOff: false, flagOn: false },
        {
            name: 'web Mail Plus and web VPN Plus',
            subscriptions: [webMailPlus, webVpnPlus],
            flagOff: true,
            flagOn: false,
        },
    ] as const)(
        '$name: $flagOff with LumoMultiSubscriptions off, $flagOn with it on',
        ({ subscriptions, flagOff, flagOn }) => {
            const isEligibleWith = (lumoMultiSubscriptions: boolean) =>
                getIsEligible({
                    user: eligibleUser,
                    multiSubscriptionContext: buildMultiSubscriptionContext([...subscriptions], lumoMultiSubscriptions),
                    protonConfig: validMailConfig,
                    parentApp: APPS.PROTONMAIL,
                });

            expect(isEligibleWith(false)).toBe(flagOff);
            expect(isEligibleWith(true)).toBe(flagOn);
        }
    );
});
