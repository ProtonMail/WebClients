import { CYCLE, FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
    buildMultiSubscriptionContextFromSubscription,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { PLANS_MAP } from '@proton/payments/testing/data-plans';
import { getUserMock } from '@proton/payments/testing/data-user';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import { type Combination, canBuyPassLifetime, findBlackFridayUpsell, getEligibility } from './eligibility';

const mailPlusMonthly = buildSubscription(PLANS.MAIL, { Cycle: CYCLE.MONTHLY });
const webLumoPlus = buildLumoSubscription(PLANS.LUMO);
const iosLumoPlus = buildLumoSubscription(PLANS.LUMO, { External: SubscriptionPlatform.iOS });
const androidLumoPlus = buildLumoSubscription(PLANS.LUMO, { External: SubscriptionPlatform.Android });
const passFamily = buildSubscription(PLANS.PASS_FAMILY);
const mailEssentials = buildSubscription(PLANS.MAIL_PRO);

const payingUser = getUserMock({ canPay: true });

const getEligibilityFor = (
    multiSubscriptionContext: MultiSubscriptionContext,
    offer: { plan: PLANS; cycle: CYCLE },
    user = payingUser
) =>
    getEligibility({
        user,
        offer: { ...offer, plan: PLANS_MAP[offer.plan]! },
        eligibleBlackFridayConfigs: [],
        multiSubscriptionContext,
    });

describe('canBuyPassLifetime', () => {
    it.each([
        { name: 'no subscription', subscriptions: [], expected: true },
        { name: 'Mail Plus', subscriptions: [mailPlusMonthly], expected: true },
        { name: 'Mail Plus and Lumo Plus', subscriptions: [mailPlusMonthly, webLumoPlus], expected: true },
        { name: 'Pass Family', subscriptions: [passFamily], expected: false },
        { name: 'Mail Essentials', subscriptions: [mailEssentials], expected: false },
        { name: 'Lumo Plus next to Pass Family', subscriptions: [webLumoPlus, passFamily], expected: false },
        { name: 'Lumo Plus next to Mail Essentials', subscriptions: [webLumoPlus, mailEssentials], expected: false },
    ] as const)('returns $expected for $name', ({ subscriptions, expected }) => {
        expect(canBuyPassLifetime(payingUser, [...subscriptions])).toBe(expected);
    });

    it('returns false when the user already has Pass Lifetime', () => {
        const passLifetimeUser = getUserMock({ canPay: true, Flags: { ...payingUser.Flags, 'pass-lifetime': true } });

        expect(canBuyPassLifetime(passLifetimeUser, [])).toBe(false);
    });
});

describe('getEligibility', () => {
    it('refuses users who cannot pay', () => {
        const member = getUserMock({ canPay: false });

        expect(
            getEligibilityFor(buildMultiSubscriptionContext([]), { plan: PLANS.MAIL, cycle: CYCLE.YEARLY }, member)
        ).toEqual({ type: 'sub-user' });
    });

    describe('Pass Lifetime', () => {
        const passLifetimeOffer = { plan: PLANS.PASS_LIFETIME, cycle: CYCLE.YEARLY };

        it('lets a user with Mail Plus and Lumo Plus buy it', () => {
            expect(
                getEligibilityFor(buildMultiSubscriptionContext([mailPlusMonthly, webLumoPlus]), passLifetimeOffer)
            ).toEqual({ type: 'pass-through' });
        });

        it('refuses it when any subscription is Pass Family', () => {
            expect(
                getEligibilityFor(buildMultiSubscriptionContext([webLumoPlus, passFamily]), passLifetimeOffer)
            ).toEqual({ type: 'not-eligible' });
        });
    });
});

describe('findBlackFridayUpsell', () => {
    const passThrough = () => ({ type: 'pass-through' }) as const;

    const vpnMonthlyToYearly: Combination = {
        latest: { plan: [PLANS.FREE, PLANS.VPN2024], cycles: [CYCLE.MONTHLY] },
        target: { plan: [PLANS.VPN2024], cycles: [CYCLE.YEARLY] },
        result: passThrough,
    };
    const mailToUnlimited: Combination = {
        latest: { plan: [PLANS.FREE, PLANS.MAIL], cycles: [CYCLE.MONTHLY, CYCLE.YEARLY] },
        target: { plan: [PLANS.BUNDLE], cycles: [CYCLE.YEARLY] },
        result: passThrough,
    };
    const plusToAnything: Combination = {
        latest: { plan: [PLANS.MAIL, PLANS.PASS, PLANS.LUMO, PLANS.VPN2024], cycles: [CYCLE.MONTHLY, CYCLE.YEARLY] },
        target: true,
        result: passThrough,
    };
    const upsells = [vpnMonthlyToYearly, mailToUnlimited, plusToAnything];

    const findFor = (multiSubscriptionContext: MultiSubscriptionContext, plan: PLANS) =>
        findBlackFridayUpsell(multiSubscriptionContext, { plan: PLANS_MAP[plan]!, cycle: CYCLE.YEARLY }, upsells);

    it('starts a free user from free', () => {
        expect(findFor(buildMultiSubscriptionContextFromSubscription(FREE_SUBSCRIPTION), PLANS.BUNDLE)).toBe(
            mailToUnlimited
        );
    });

    it('starts a single Mail Plus subscription from Mail Plus', () => {
        const mailPlusContext = buildMultiSubscriptionContextFromSubscription(mailPlusMonthly);

        expect(findFor(mailPlusContext, PLANS.PASS)).toBe(plusToAnything);
        expect(findFor(mailPlusContext, PLANS.BUNDLE)).toBe(mailToUnlimited);
    });

    it('starts from the upcoming term of the subscription the offer changes', () => {
        const vpnMonthly = buildSubscription(PLANS.VPN2024, { Cycle: CYCLE.MONTHLY });
        const vpnMonthlyRenewingYearly: Subscription = {
            ...vpnMonthly,
            UpcomingSubscription: buildSubscription(PLANS.VPN2024, { Cycle: CYCLE.YEARLY }),
        };

        expect(findFor(buildMultiSubscriptionContextFromSubscription(vpnMonthly), PLANS.VPN2024)).toBe(
            vpnMonthlyToYearly
        );
        expect(findFor(buildMultiSubscriptionContextFromSubscription(vpnMonthlyRenewingYearly), PLANS.VPN2024)).toBe(
            plusToAnything
        );
    });

    it('starts from Mail Plus when Unlimited replaces it next to Lumo Plus', () => {
        expect(findFor(buildMultiSubscriptionContext([webLumoPlus, mailPlusMonthly]), PLANS.BUNDLE)).toBe(
            mailToUnlimited
        );
    });

    it('starts a plan bought next to Lumo Plus from free', () => {
        expect(findFor(buildMultiSubscriptionContext([webLumoPlus]), PLANS.VPN2024)).toBe(vpnMonthlyToYearly);
        expect(findFor(buildMultiSubscriptionContext([iosLumoPlus]), PLANS.BUNDLE)).toBe(mailToUnlimited);
    });

    it('finds nothing for an offer that replaces neither of two web subscriptions', () => {
        expect(findFor(buildMultiSubscriptionContext([mailPlusMonthly, webLumoPlus]), PLANS.VPN2024)).toBeUndefined();
    });

    it.each([true, false] as const)(
        'finds nothing for a Lumo Plus offer that would change Lumo Plus from Google Play next to Mail Plus (LumoMultiSubscriptions %s)',
        (lumoMultiSubscriptions) => {
            const context = buildMultiSubscriptionContext([mailPlusMonthly, androidLumoPlus], lumoMultiSubscriptions);

            expect(findFor(context, PLANS.LUMO)).toBeUndefined();
        }
    );
});
