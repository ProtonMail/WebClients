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

const mailConfig = { APP_NAME: APPS.PROTONMAIL } as ProtonConfig;

const subscribedLongAgo = { PeriodStart: subDays(new Date(), 180).getTime() / 1000 };
const webUnlimited = buildSubscription(PLANS.BUNDLE, { ...subscribedLongAgo, ID: 'web-unlimited' });
const iosUnlimited = buildSubscription(PLANS.BUNDLE, {
    ...subscribedLongAgo,
    ID: 'ios-unlimited',
    External: SubscriptionPlatform.iOS,
});
const monthlyUnlimited = buildSubscription(
    { planName: PLANS.BUNDLE, currency: 'EUR', cycle: CYCLE.MONTHLY },
    { ...subscribedLongAgo, ID: 'monthly-unlimited' }
);
const recentUnlimited = buildSubscription(PLANS.BUNDLE, { ID: 'recent-unlimited' });
const scheduledUnlimited = { ...webUnlimited, UpcomingSubscription: webUnlimited };
const webMailPlus = buildSubscription(PLANS.MAIL, { ...subscribedLongAgo, ID: 'web-mail' });
const webLumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'web-lumo' });
const iosLumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'ios-lumo', External: SubscriptionPlatform.iOS });

const isEligibleWith = (subscriptions: Subscription[], lumoMultiSubscriptions: boolean) =>
    getIsEligible({
        user: eligibleUser,
        multiSubscriptionContext: buildMultiSubscriptionContext(subscriptions, lumoMultiSubscriptions),
        protonConfig: mailConfig,
        parentApp: APPS.PROTONMAIL,
    });

describe('unlimited to duo offer eligibility', () => {
    it.each([
        { name: 'yearly web Unlimited', subscriptions: [webUnlimited], flagOff: true, flagOn: true },
        { name: 'iOS Unlimited', subscriptions: [iosUnlimited], flagOff: false, flagOn: false },
        { name: 'monthly Unlimited', subscriptions: [monthlyUnlimited], flagOff: false, flagOn: false },
        { name: 'Unlimited bought today', subscriptions: [recentUnlimited], flagOff: false, flagOn: false },
        {
            name: 'Unlimited with a scheduled change',
            subscriptions: [scheduledUnlimited],
            flagOff: false,
            flagOn: false,
        },
        { name: 'Mail Plus', subscriptions: [webMailPlus], flagOff: false, flagOn: false },
        { name: 'no subscription', subscriptions: [], flagOff: false, flagOn: false },
        {
            name: 'web Lumo Plus listed before web Unlimited',
            subscriptions: [webLumoPlus, webUnlimited],
            flagOff: true,
            flagOn: false,
        },
        {
            name: 'iOS Lumo Plus and web Unlimited',
            subscriptions: [iosLumoPlus, webUnlimited],
            flagOff: false,
            flagOn: false,
        },
        {
            name: 'web Lumo Plus and iOS Unlimited',
            subscriptions: [webLumoPlus, iosUnlimited],
            flagOff: false,
            flagOn: false,
        },
    ] as const)(
        '$name: $flagOff with LumoMultiSubscriptions off, $flagOn with it on',
        ({ subscriptions, flagOff, flagOn }) => {
            expect(isEligibleWith([...subscriptions], false)).toBe(flagOff);
            expect(isEligibleWith([...subscriptions], true)).toBe(flagOn);
        }
    );

    it('is not eligible when the user cannot pay', () => {
        expect(
            getIsEligible({
                user: { ...eligibleUser, canPay: false },
                multiSubscriptionContext: buildMultiSubscriptionContext([webUnlimited], false),
                protonConfig: mailConfig,
                parentApp: APPS.PROTONMAIL,
            })
        ).toBe(false);
    });

    it('is not eligible in Calendar', () => {
        expect(
            getIsEligible({
                user: eligibleUser,
                multiSubscriptionContext: buildMultiSubscriptionContext([webUnlimited], false),
                protonConfig: { APP_NAME: APPS.PROTONCALENDAR } as ProtonConfig,
            })
        ).toBe(false);
    });
});
