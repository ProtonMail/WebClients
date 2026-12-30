import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
    buildMultiSubscriptionContextFromSubscription,
} from '../../testing/buildMultiSubscriptionContext';
import { buildSubscription } from '../../testing/buildSubscription';
import { ADDON_NAMES, CYCLE, FREE_SUBSCRIPTION, PLANS } from '../constants';
import type { PlanIDs } from '../interface';
import { getPlanIDs } from './helpers/plan-ids';
import type { Subscription } from './interface';
import { toSubscriptionList } from './multi-subscription-context';
import {
    canModify,
    canPurchasePlan,
    getAvailableSubscriptionActions,
    getCheckoutOptions,
    getChangedSubscription,
    getChangedSubscriptionTerm,
    getPurchaseOutcome,
    getSubscriptionChangedByPlan,
    isCheckoutBlockedByStoreSubscriptions,
    isDangerouslyAllowedSubscriptionEstimation,
    isForbiddenModification,
    isPlanOffered,
    isSubscriptionCheckForbidden,
    isSubscriptionCheckForbiddenWithReason,
} from './purchase-eligibility';

const webMailPlus = buildSubscription(PLANS.MAIL);
const webLumoPlus = buildLumoSubscription(PLANS.LUMO);
const iosLumoPlus = buildLumoSubscription(PLANS.LUMO, { External: SubscriptionPlatform.iOS });

const getOutcome = (subscriptions: Subscription[], planName: PLANS) =>
    getPurchaseOutcome(buildMultiSubscriptionContext(subscriptions), { [planName]: 1 });

describe('getPurchaseOutcome', () => {
    it('creates a new subscription for a user without one', () => {
        expect(getOutcome([], PLANS.MAIL)).toEqual({ type: 'new-subscription' });
    });

    it('creates a new subscription for a plan that can run alongside', () => {
        expect(getOutcome([webMailPlus], PLANS.LUMO)).toEqual({ type: 'new-subscription' });
        expect(getOutcome([webLumoPlus], PLANS.MAIL)).toEqual({ type: 'new-subscription' });
        expect(getOutcome([iosLumoPlus], PLANS.MAIL)).toEqual({ type: 'new-subscription' });
    });

    it('replaces the subscription that grants a product of the new plan', () => {
        expect(getOutcome([webLumoPlus], PLANS.LUMO_ULTRA)).toEqual({ type: 'replaces', subscription: webLumoPlus });
        expect(getOutcome([webMailPlus, webLumoPlus], PLANS.LUMO_ULTRA)).toEqual({
            type: 'replaces',
            subscription: webLumoPlus,
        });
        expect(getOutcome([webMailPlus, webLumoPlus], PLANS.BUNDLE)).toEqual({
            type: 'replaces',
            subscription: webMailPlus,
        });
    });

    it('replaces the only web subscription with a plan of another product', () => {
        expect(getOutcome([webMailPlus], PLANS.PASS)).toEqual({ type: 'replaces', subscription: webMailPlus });
        expect(getOutcome([webMailPlus], PLANS.DUO)).toEqual({ type: 'replaces', subscription: webMailPlus });
    });

    describe('with LumoMultiSubscriptions off', () => {
        const getOutcomeFlagOff = (subscriptions: Subscription[], planName: PLANS) =>
            getPurchaseOutcome(buildMultiSubscriptionContext(subscriptions, false), { [planName]: 1 });

        it('replaces the web subscription next to a mobile one', () => {
            [PLANS.MAIL, PLANS.BUNDLE, PLANS.PASS].forEach((planName) => {
                expect(getOutcomeFlagOff([webMailPlus, iosLumoPlus], planName)).toEqual({
                    type: 'replaces',
                    subscription: webMailPlus,
                });
            });
        });

        it('refuses a purchase next to two web subscriptions', () => {
            expect(getOutcomeFlagOff([webMailPlus, webLumoPlus], PLANS.MAIL)).toEqual({ type: 'refused' });
        });

        it('refuses a purchase when the only subscription is mobile', () => {
            expect(getOutcomeFlagOff([iosLumoPlus], PLANS.MAIL)).toEqual({ type: 'refused' });
        });
    });

    it('refuses a plan of another product next to several subscriptions', () => {
        expect(getOutcome([webMailPlus, webLumoPlus], PLANS.VPN2024)).toEqual({ type: 'refused' });
    });

    it('refuses a plan that is not allowed next to the subscriptions it leaves running', () => {
        expect(getOutcome([webMailPlus, webLumoPlus], PLANS.DUO)).toEqual({ type: 'refused' });
    });

    it('refuses to replace a store subscription', () => {
        expect(getOutcome([iosLumoPlus], PLANS.LUMO_ULTRA)).toEqual({ type: 'refused' });
    });
});

describe('getCheckoutOptions', () => {
    it('reports a store replacement as externally managed while legacy callers see a refusal', () => {
        const context = buildMultiSubscriptionContext([iosLumoPlus]);
        const planIDs = { [PLANS.LUMO_ULTRA]: 1 };
        const options = getCheckoutOptions(context, planIDs);

        expect(options.outcome).toEqual({ type: 'managed-externally' });
        expect(options.subscription).toBeUndefined();
        expect(options.checkCycle(CYCLE.MONTHLY)).toEqual({ forbidden: true, reason: 'offer-not-available' });
        expect(getPurchaseOutcome(context, planIDs)).toEqual({ type: 'refused' });
    });

    it('uses the web replacement for a same-plan checkout preview', () => {
        const context = buildMultiSubscriptionContext([webMailPlus, webLumoPlus]);
        const options = getCheckoutOptions(context, { [PLANS.MAIL]: 1 });

        expect(options.outcome).toEqual({ type: 'replaces', subscription: webMailPlus });
        expect(options.subscription).toBe(webMailPlus);
        expect(options.checkCycle(webMailPlus.Cycle)).toEqual({ forbidden: true, reason: 'already-subscribed' });
    });

    it('allows Mail checkout when there is no web subscription to replace and the flag is off', () => {
        const context = buildMultiSubscriptionContext([iosLumoPlus], false);
        const options = getCheckoutOptions(context, { [PLANS.MAIL]: 1 });

        expect(options.outcome).toEqual({ type: 'refused' });
        expect(options.subscription).toBeUndefined();
        expect(options.checkCycle(CYCLE.MONTHLY)).toEqual({ forbidden: false });
    });
});

describe('getChangedSubscription', () => {
    const getChanged = (subscriptions: Subscription[], planIDs: PlanIDs, lumoMultiSubscriptions = true) =>
        getChangedSubscription(buildMultiSubscriptionContext(subscriptions, lumoMultiSubscriptions), planIDs);

    it('finds the subscription each selection changes when there are two', () => {
        const subscriptions = [webMailPlus, webLumoPlus];

        expect(getChanged(subscriptions, { [PLANS.LUMO]: 1 })).toBe(webLumoPlus);
        expect(getChanged(subscriptions, { [PLANS.LUMO_ULTRA]: 1 })).toBe(webLumoPlus);
        expect(getChanged(subscriptions, { [PLANS.MAIL]: 1 })).toBe(webMailPlus);
        expect(getChanged(subscriptions, { [PLANS.BUNDLE]: 1 })).toBe(webMailPlus);
    });

    it('returns the only web subscription for every selection that replaces it', () => {
        expect(getChanged([webMailPlus], { [PLANS.MAIL]: 1 })).toBe(webMailPlus);
        expect(getChanged([webMailPlus], { [PLANS.PASS]: 1 })).toBe(webMailPlus);
        expect(getChanged([webMailPlus], { [PLANS.LUMO]: 1 }, false)).toBe(webMailPlus);
    });

    it('returns the only web subscription next to a mobile one when the flag is off', () => {
        const subscriptions = [webMailPlus, iosLumoPlus];

        expect(getChanged(subscriptions, { [PLANS.MAIL]: 1 }, false)).toBe(webMailPlus);
        expect(getChanged(subscriptions, { [PLANS.BUNDLE]: 1 }, false)).toBe(webMailPlus);
        expect(getChanged(subscriptions, { [PLANS.DRIVE]: 1 }, false)).toBe(webMailPlus);
        expect(getChanged(subscriptions, { [PLANS.PASS]: 1 }, false)).toBe(webMailPlus);
    });

    it('returns nothing for a user with only mobile subscriptions when the flag is off', () => {
        expect(getChanged([iosLumoPlus], { [PLANS.MAIL]: 1 }, false)).toBeUndefined();
    });

    it('returns nothing for a new subscription next to the existing ones', () => {
        expect(getChanged([], { [PLANS.MAIL]: 1 })).toBeUndefined();
        expect(getChanged([webMailPlus], { [PLANS.LUMO]: 1 })).toBeUndefined();
    });

    it('returns nothing for a refused purchase', () => {
        expect(getChanged([webMailPlus, webLumoPlus], { [PLANS.VPN2024]: 1 })).toBeUndefined();
        expect(getChanged([iosLumoPlus], { [PLANS.LUMO_ULTRA]: 1 })).toBeUndefined();
    });
});

describe('getChangedSubscriptionTerm', () => {
    const upcomingMailPlus = buildSubscription(PLANS.MAIL, { Cycle: CYCLE.MONTHLY });
    const mailPlusWithUpcomingTerm = buildSubscription(PLANS.MAIL, { UpcomingSubscription: upcomingMailPlus });

    it('returns the upcoming term of the changed subscription, or the subscription when it has none', () => {
        const context = buildMultiSubscriptionContext([mailPlusWithUpcomingTerm, webLumoPlus]);

        expect(getChangedSubscriptionTerm(context, { [PLANS.BUNDLE]: 1 })).toBe(upcomingMailPlus);
        expect(getChangedSubscriptionTerm(context, { [PLANS.LUMO]: 1 })).toBe(webLumoPlus);
    });

    it('returns nothing when no subscription changes', () => {
        const context = buildMultiSubscriptionContext([mailPlusWithUpcomingTerm]);

        expect(getChangedSubscriptionTerm(context, { [PLANS.LUMO]: 1 })).toBeUndefined();
    });
});

describe('getSubscriptionChangedByPlan', () => {
    it('finds the subscription that buying the plan alone changes', () => {
        const context = buildMultiSubscriptionContext([webMailPlus, webLumoPlus]);

        expect(getSubscriptionChangedByPlan(context, PLANS.LUMO)).toBe(webLumoPlus);
        expect(getSubscriptionChangedByPlan(context, PLANS.BUNDLE)).toBe(webMailPlus);
        expect(getSubscriptionChangedByPlan(context, PLANS.VPN2024)).toBeUndefined();
        expect(getSubscriptionChangedByPlan(buildMultiSubscriptionContext([webMailPlus]), PLANS.LUMO)).toBeUndefined();
    });
});

describe('canModify', () => {
    it('returns true when subscription is null', () => {
        expect(canModify(buildMultiSubscriptionContextFromSubscription(null as any))).toBe(true);
    });

    it('returns true when subscription is undefined', () => {
        expect(canModify(buildMultiSubscriptionContextFromSubscription(undefined as any))).toBe(true);
    });

    it('returns true for free subscription', () => {
        expect(canModify(buildMultiSubscriptionContextFromSubscription(FREE_SUBSCRIPTION as any))).toBe(true);
    });

    it('returns false for externally managed subscription without Lumo', () => {
        const subscription = buildSubscription(undefined, {
            External: SubscriptionPlatform.Android,
        });
        expect(canModify(buildMultiSubscriptionContextFromSubscription(subscription))).toBe(false);
    });

    it('returns true for non-externally managed subscription', () => {
        const subscription = buildSubscription(undefined, {
            External: SubscriptionPlatform.Default,
        });
        expect(canModify(buildMultiSubscriptionContextFromSubscription(subscription))).toBe(true);
    });

    it('looks at every subscription, whichever comes first', () => {
        const storeMailPlus = buildSubscription(PLANS.MAIL, { External: SubscriptionPlatform.Android });
        const webPassPlus = buildSubscription(PLANS.PASS, { External: SubscriptionPlatform.Default });
        const storeLumoPlus = buildSubscription(PLANS.LUMO, { External: SubscriptionPlatform.iOS });

        expect(canModify(buildMultiSubscriptionContext([storeMailPlus, webPassPlus], false))).toBe(true);
        expect(canModify(buildMultiSubscriptionContext([storeMailPlus, storeLumoPlus], false))).toBe(false);
        expect(canModify(buildMultiSubscriptionContext([storeMailPlus], false))).toBe(false);
    });

    it('returns true for externally managed subscription with Lumo', () => {
        const subscription = buildSubscription(PLANS.LUMO, {
            External: SubscriptionPlatform.Android,
        });

        expect(canModify(buildMultiSubscriptionContextFromSubscription(subscription))).toBe(true);
    });
});

describe('canModify with the Lumo purchase rules', () => {
    const withFlagOn = (subscription?: Subscription) => buildMultiSubscriptionContext(toSubscriptionList(subscription));

    it('lets a store Lumo Ultra subscriber add a subscription only with the flag on', () => {
        const subscription = buildLumoSubscription(PLANS.LUMO_ULTRA, { External: SubscriptionPlatform.iOS });

        expect(canModify(buildMultiSubscriptionContextFromSubscription(subscription))).toBe(false);
        expect(canModify(withFlagOn(subscription))).toBe(true);
    });

    it('locks a user whose two subscriptions are both store-managed', () => {
        const subscription = buildSubscription(PLANS.LUMO, {
            External: SubscriptionPlatform.iOS,
            SecondarySubscriptions: [buildSubscription(PLANS.MAIL, { External: SubscriptionPlatform.Android })],
        });

        expect(canModify(buildMultiSubscriptionContextFromSubscription(subscription))).toBe(false);
        expect(canModify(withFlagOn(subscription))).toBe(false);
    });

    it('keeps a store Mail Plus subscriber locked with the flag on', () => {
        const subscription = buildSubscription(PLANS.MAIL, { External: SubscriptionPlatform.Android });

        expect(canModify(withFlagOn(subscription))).toBe(false);
    });

    it('keeps a store Lumo Ultra subscriber locked while the catalog is missing', () => {
        const subscription = buildLumoSubscription(PLANS.LUMO_ULTRA, { External: SubscriptionPlatform.iOS });

        expect(canModify({ ...withFlagOn(subscription), entitlementCatalog: undefined })).toBe(false);
    });

    it('lets a free user modify with the flag on', () => {
        expect(canModify(withFlagOn())).toBe(true);
    });

    it.each([PLANS.LUMO_BASIC, PLANS.LUMO, PLANS.LUMO_ULTRA])(
        'lets a store %s subscriber add a subscription with the flag off once the catalog is loaded',
        (lumoPlan) => {
            const subscription = buildLumoSubscription(lumoPlan, { External: SubscriptionPlatform.iOS });

            expect(canModify(buildMultiSubscriptionContext([subscription], false))).toBe(true);
        }
    );

    it.each([
        [PLANS.LUMO_BASIC, false],
        [PLANS.LUMO, true],
        [PLANS.LUMO_ULTRA, false],
    ])('without a catalog, with the flag off, recognises only store Lumo Plus: %s gives %s', (lumoPlan, expected) => {
        const subscription = buildLumoSubscription(lumoPlan, { External: SubscriptionPlatform.iOS });

        expect(canModify(buildMultiSubscriptionContextFromSubscription(subscription))).toBe(expected);
    });
});

describe('isCheckoutBlockedByStoreSubscriptions', () => {
    const storeMailPlus = buildSubscription(PLANS.MAIL, { External: SubscriptionPlatform.iOS });
    const withFlagOn = buildMultiSubscriptionContext(toSubscriptionList(storeMailPlus));

    it('does not block a store Mail Plus subscriber from buying a Lumo tier with the flag on', () => {
        expect(isCheckoutBlockedByStoreSubscriptions(withFlagOn, PLANS.LUMO_BASIC)).toBe(false);
        expect(isCheckoutBlockedByStoreSubscriptions(withFlagOn, PLANS.LUMO)).toBe(false);
        expect(isCheckoutBlockedByStoreSubscriptions(withFlagOn, PLANS.LUMO_ULTRA)).toBe(false);
    });

    it('blocks a store Mail Plus subscriber from every other plan', () => {
        expect(isCheckoutBlockedByStoreSubscriptions(withFlagOn, PLANS.MAIL)).toBe(true);
        expect(isCheckoutBlockedByStoreSubscriptions(withFlagOn, PLANS.BUNDLE)).toBe(true);
        expect(isCheckoutBlockedByStoreSubscriptions(withFlagOn, PLANS.DUO)).toBe(true);
        expect(isCheckoutBlockedByStoreSubscriptions(withFlagOn, undefined)).toBe(true);
    });

    it('blocks a store Mail Plus subscriber from Lumo tiers with the flag off', () => {
        expect(
            isCheckoutBlockedByStoreSubscriptions(
                buildMultiSubscriptionContextFromSubscription(storeMailPlus),
                PLANS.LUMO_BASIC
            )
        ).toBe(true);
    });

    it('blocks a user with a store Lumo subscription next to a store Mail Plus from other Lumo tiers', () => {
        const subscription = buildLumoSubscription(PLANS.LUMO_BASIC, {
            External: SubscriptionPlatform.iOS,
            SecondarySubscriptions: [storeMailPlus],
        });

        expect(
            isCheckoutBlockedByStoreSubscriptions(
                buildMultiSubscriptionContext(toSubscriptionList(subscription)),
                PLANS.LUMO_ULTRA
            )
        ).toBe(true);
    });

    it('does not block a web subscriber from any purchase', () => {
        const context = buildMultiSubscriptionContext(toSubscriptionList(buildSubscription(PLANS.MAIL)));

        expect(isCheckoutBlockedByStoreSubscriptions(context, PLANS.BUNDLE)).toBe(false);
        expect(isCheckoutBlockedByStoreSubscriptions(context, undefined)).toBe(false);
    });
});

describe('getAvailableActions', () => {
    it('lets a web subscriber modify', () => {
        const subscription = buildSubscription(undefined, {
            External: SubscriptionPlatform.Default,
        });

        const result = getAvailableSubscriptionActions(buildMultiSubscriptionContextFromSubscription(subscription));

        expect(result).toEqual({
            canModify: true,
            cantModifyReason: undefined,
        });
    });

    it('locks an externally managed subscriber without Lumo', () => {
        const subscription = buildSubscription(undefined, {
            External: SubscriptionPlatform.Android,
        });

        const result = getAvailableSubscriptionActions(buildMultiSubscriptionContextFromSubscription(subscription));

        expect(result).toEqual({
            canModify: false,
            cantModifyReason: 'subscription_managed_externally',
        });
    });

    it('lets an externally managed Lumo subscriber modify', () => {
        const subscription = buildSubscription(PLANS.LUMO, {
            External: SubscriptionPlatform.Android,
        });

        const result = getAvailableSubscriptionActions(buildMultiSubscriptionContextFromSubscription(subscription));

        expect(result).toEqual({
            canModify: true,
            cantModifyReason: undefined,
        });
    });
});

describe('isSubscriptionCheckForbidden', () => {
    it('returns false when subscription is null or undefined', () => {
        const planIDs = { [PLANS.MAIL]: 1 };
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(null), {
                planIDs,
                cycle: CYCLE.MONTHLY,
            })
        ).toBe(false);
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(undefined), {
                planIDs,
                cycle: CYCLE.MONTHLY,
            })
        ).toBe(false);
    });

    it('returns true when selected plan is same as current with no upcoming subscription', () => {
        const subscription = buildSubscription();
        const planIDs = getPlanIDs(subscription);

        // No upcoming subscription scenario
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs,
                cycle: subscription.Cycle,
            })
        ).toBe(true);
    });

    it('returns false when selected plan is same as current but there is a coupon', () => {
        const planIDs = { [PLANS.MAIL]: 1 };
        const cycle = CYCLE.MONTHLY;
        const currency = 'USD';

        expect(
            isSubscriptionCheckForbidden(
                buildMultiSubscriptionContextFromSubscription(
                    buildSubscription({
                        planIDs,
                        cycle,
                        currency,
                    })
                ),
                {
                    planIDs,
                    cycle,
                    coupon: 'TEST_COUPON',
                }
            )
        ).toBe(false);
    });

    it('returns false when selected plan is same as current but there are Codes', () => {
        const planIDs = { [PLANS.MAIL]: 1 };
        const cycle = CYCLE.MONTHLY;
        const currency = 'USD';

        expect(
            isSubscriptionCheckForbidden(
                buildMultiSubscriptionContextFromSubscription(
                    buildSubscription({
                        planIDs,
                        cycle,
                        currency,
                    })
                ),
                {
                    planIDs,
                    cycle,
                    Codes: ['TEST_COUPON'],
                }
            )
        ).toBe(false);
    });

    it('returns true when selected plan matches upcoming subscription even with a coupon', () => {
        const planIDs = { [PLANS.BUNDLE]: 1 };

        const UpcomingSubscription = buildSubscription({
            planName: PLANS.BUNDLE,
            cycle: CYCLE.YEARLY,
            currency: 'USD',
        });
        const subscription = buildSubscription(
            {
                planName: PLANS.BUNDLE,
                cycle: CYCLE.MONTHLY,
                currency: 'USD',
            },
            {
                UpcomingSubscription,
            }
        );

        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs,
                cycle: CYCLE.YEARLY,
                coupon: 'TEST_COUPON',
            })
        ).toBe(true);
    });

    it('returns true when externally managed subscription selects same plan with a coupon', () => {
        const subscription = buildSubscription(PLANS.LUMO, {
            External: SubscriptionPlatform.iOS,
        });

        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: { [PLANS.LUMO]: 1 },
                cycle: CYCLE.MONTHLY,
                coupon: 'TEST_COUPON',
            })
        ).toBe(true);
    });

    it('still returns true when coupon is an empty string (treated as no coupon)', () => {
        const planIDs = { [PLANS.MAIL]: 1 };
        const cycle = CYCLE.MONTHLY;
        const currency = 'USD';

        expect(
            isSubscriptionCheckForbidden(
                buildMultiSubscriptionContextFromSubscription(
                    buildSubscription({
                        planIDs,
                        cycle,
                        currency,
                    })
                ),
                {
                    planIDs,
                    cycle,
                    coupon: '',
                }
            )
        ).toBe(true);
    });

    it('returns false for free subscription', () => {
        const freeSubscription = FREE_SUBSCRIPTION;
        const planIDs = { [PLANS.MAIL]: 1 };

        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(freeSubscription), {
                planIDs,
                cycle: CYCLE.MONTHLY,
            })
        ).toBe(false);
    });

    it('handles variable cycle offer correctly (automatic unpaid scheduled subscription)', () => {
        const UpcomingSubscription = buildSubscription(
            {
                planName: PLANS.BUNDLE,
                cycle: CYCLE.YEARLY,
                currency: 'USD',
            },
            {
                InvoiceID: '',
            }
        );

        const subscription = buildSubscription(
            {
                planName: PLANS.BUNDLE,
                cycle: CYCLE.TWO_YEARS,
                currency: 'USD',
            },
            {
                UpcomingSubscription,
            }
        );

        const currentPlanIds = getPlanIDs(subscription);
        const upcomingPlanIds = getPlanIDs(UpcomingSubscription);

        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: currentPlanIds,
                cycle: CYCLE.TWO_YEARS,
            })
        ).toBe(true);
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: upcomingPlanIds,
                cycle: CYCLE.YEARLY,
            })
        ).toBe(true);
    });

    it('handles scheduled unpaid modification correctly (addon downgrade/downcycling)', () => {
        const Cycle = CYCLE.MONTHLY;

        const UpcomingSubscription = buildSubscription(
            {
                planIDs: {
                    [PLANS.MAIL_PRO]: 1,
                    [ADDON_NAMES.MEMBER_MAIL_PRO]: 2,
                    [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 2,
                },
                cycle: Cycle,
                currency: 'USD',
            },
            {
                InvoiceID: '',
                IsPrepaid: false,
            }
        );

        const subscription = buildSubscription(
            {
                planIDs: {
                    [PLANS.MAIL_PRO]: 1,
                    [ADDON_NAMES.MEMBER_MAIL_PRO]: 2,
                    [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 3,
                },
                cycle: Cycle,
                currency: 'USD',
            },
            {
                UpcomingSubscription,
            }
        );

        const currentPlanIds = getPlanIDs(subscription);
        const upcomingPlanIds = getPlanIDs(UpcomingSubscription);

        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: currentPlanIds,
                cycle: Cycle,
            })
        ).toBe(false);

        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: upcomingPlanIds,
                cycle: Cycle,
            })
        ).toBe(true);
    });

    it('handles prepaid upcoming subscription correctly', () => {
        const UpcomingSubscription = buildSubscription({
            planName: PLANS.BUNDLE,
            cycle: CYCLE.YEARLY,
            currency: 'USD',
        });
        const subscription = buildSubscription(
            {
                planName: PLANS.BUNDLE,
                cycle: CYCLE.MONTHLY,
                currency: 'USD',
            },
            {
                UpcomingSubscription,
            }
        );

        const currentPlanIds = getPlanIDs(subscription);
        const upcomingPlanIds = getPlanIDs(UpcomingSubscription);

        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: currentPlanIds,
                cycle: CYCLE.MONTHLY,
            })
        ).toBe(true);
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: upcomingPlanIds,
                cycle: CYCLE.YEARLY,
            })
        ).toBe(true);
    });

    it('returns false when selected plan is different from both current and upcoming', () => {
        const UpcomingSubscription = buildSubscription({
            planName: PLANS.BUNDLE,
            cycle: CYCLE.YEARLY,
            currency: 'USD',
        });
        const subscription = buildSubscription(
            {
                planName: PLANS.BUNDLE,
                cycle: CYCLE.MONTHLY,
                currency: 'USD',
            },
            {
                UpcomingSubscription,
            }
        );

        const differentPlanIds = { [PLANS.DRIVE]: 1 };

        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: differentPlanIds,
                cycle: CYCLE.MONTHLY,
            })
        ).toBe(false);
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: differentPlanIds,
                cycle: CYCLE.YEARLY,
            })
        ).toBe(false);
    });

    it('should return true when user has externally managed Lumo subscription and selects the same plan', () => {
        const subscribtion = buildSubscription(PLANS.LUMO, {
            External: SubscriptionPlatform.iOS,
        });

        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscribtion), {
                planIDs: { [PLANS.LUMO]: 1 },
                cycle: CYCLE.MONTHLY,
            })
        ).toBe(true);
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscribtion), {
                planIDs: { [PLANS.LUMO]: 1 },
                cycle: CYCLE.YEARLY,
            })
        ).toBe(true);
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscribtion), {
                planIDs: { [PLANS.LUMO]: 1 },
                cycle: CYCLE.TWO_YEARS,
            })
        ).toBe(true);
    });

    it('should return false when user has externally managed Lumo subscription and selects a different plan', () => {
        const subscription = buildSubscription(PLANS.LUMO, {
            External: SubscriptionPlatform.iOS,
        });

        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.MONTHLY,
            })
        ).toBe(false);
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.YEARLY,
            })
        ).toBe(false);
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.TWO_YEARS,
            })
        ).toBe(false);
    });

    it('should work with lumo the usual way if it is managed internally', () => {
        const subscribtion = buildSubscription(
            {
                planName: PLANS.LUMO,
                cycle: CYCLE.MONTHLY,
                currency: 'USD',
            },
            {
                External: SubscriptionPlatform.Default,
            }
        );

        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscribtion), {
                planIDs: { [PLANS.LUMO]: 1 },
                cycle: CYCLE.MONTHLY,
            })
        ).toBe(true);
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscribtion), {
                planIDs: { [PLANS.LUMO]: 1 },
                cycle: CYCLE.YEARLY,
            })
        ).toBe(false);
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscribtion), {
                planIDs: { [PLANS.LUMO]: 1 },
                cycle: CYCLE.TWO_YEARS,
            })
        ).toBe(false);
    });

    it.each([
        {
            case: 'User has only Lumo mobile subscription',
            subscription: buildSubscription(
                {
                    planName: PLANS.LUMO,
                    cycle: CYCLE.MONTHLY,
                    currency: 'USD',
                },
                {
                    External: SubscriptionPlatform.Android,
                }
            ),
        },
        {
            case: 'User has Lumo mobile subscription and a web bundle subscription',
            subscription: buildSubscription(
                {
                    planName: PLANS.BUNDLE,
                    cycle: CYCLE.MONTHLY,
                    currency: 'USD',
                },
                {
                    External: SubscriptionPlatform.Default,
                    SecondarySubscriptions: [
                        buildSubscription(PLANS.LUMO, {
                            External: SubscriptionPlatform.Android,
                        }),
                    ],
                }
            ),
        },
    ])(
        'should return true if user has Lumo mobile subscription adn tries to subscribe to a multi-user personal plan',
        ({ subscription }) => {
            expect(
                isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                    planIDs: { [PLANS.DUO]: 1 },
                    cycle: CYCLE.MONTHLY,
                })
            ).toBe(true);
            expect(
                isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                    planIDs: { [PLANS.FAMILY]: 1 },
                    cycle: CYCLE.MONTHLY,
                })
            ).toBe(true);
            expect(
                isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                    planIDs: { [PLANS.VISIONARY]: 1 },
                    cycle: CYCLE.MONTHLY,
                })
            ).toBe(true);
            expect(
                isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(subscription), {
                    planIDs: { [PLANS.PASS_FAMILY]: 1 },
                    cycle: CYCLE.MONTHLY,
                })
            ).toBe(true);
        }
    );

    it('returns true when planIDs are empty', () => {
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(null), {
                planIDs: {},
                cycle: CYCLE.MONTHLY,
            })
        ).toBe(true);
    });

    it('returns true when FREE plan is selected', () => {
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(null), {
                planIDs: { [PLANS.FREE]: 1 },
                cycle: CYCLE.MONTHLY,
            })
        ).toBe(true);
    });

    it('returns true when all plan quantities are zero', () => {
        expect(
            isSubscriptionCheckForbidden(buildMultiSubscriptionContextFromSubscription(null), {
                planIDs: { [PLANS.MAIL]: 0 },
                cycle: CYCLE.MONTHLY,
            })
        ).toBe(true);
    });
});

describe('isSubscriptionCheckForbiddenWithReason', () => {
    it('should return false amd possibly-invalid-coupon reason when the same plan+cycle is selected and the coupon is present', () => {
        const planIDs = { [PLANS.MAIL]: 1 };
        const cycle = CYCLE.MONTHLY;
        const currency = 'USD';
        const subscription = buildSubscription({ planIDs, cycle, currency });

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs,
                cycle,
                coupon: 'TEST_COUPON',
            })
        ).toEqual({
            forbidden: false,
            reason: 'possibly-invalid-coupon',
        });
    });

    it('should return paid-plan-required when planIDs are empty', () => {
        const subscription = buildSubscription({ planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.MONTHLY, currency: 'USD' });

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: {},
                cycle: CYCLE.MONTHLY,
            })
        ).toEqual({
            forbidden: true,
            reason: 'paid-plan-required',
        });
    });

    it('should return paid-plan-required when all plan quantities are zero', () => {
        const subscription = buildSubscription({ planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.MONTHLY, currency: 'USD' });

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: { [PLANS.MAIL]: 0 },
                cycle: CYCLE.MONTHLY,
            })
        ).toEqual({
            forbidden: true,
            reason: 'paid-plan-required',
        });
    });

    it('should return paid-plan-required when FREE plan is selected', () => {
        const subscription = buildSubscription({ planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.MONTHLY, currency: 'USD' });

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: { [PLANS.FREE]: 1 },
                cycle: CYCLE.MONTHLY,
            })
        ).toEqual({
            forbidden: true,
            reason: 'paid-plan-required',
        });
    });

    it('should return paid-plan-required when planIDs are empty even without a subscription', () => {
        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(null), {
                planIDs: {},
                cycle: CYCLE.MONTHLY,
            })
        ).toEqual({
            forbidden: true,
            reason: 'paid-plan-required',
        });
    });

    it('should return paid-plan-required when planIDs have negative quantities', () => {
        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(null), {
                planIDs: { [PLANS.MAIL]: -1 },
                cycle: CYCLE.MONTHLY,
            })
        ).toEqual({
            forbidden: true,
            reason: 'paid-plan-required',
        });
    });

    it('should not return paid-plan-required when a valid paid plan is selected', () => {
        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(null), {
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.MONTHLY,
            })
        ).toEqual({
            forbidden: false,
        });
    });

    it('should return already-subscribed when the same plan+cycle is selected without a coupon', () => {
        const subscription = buildSubscription();
        const planIDs = getPlanIDs(subscription);

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs,
                cycle: subscription.Cycle,
            })
        ).toEqual({
            forbidden: true,
            reason: 'already-subscribed',
        });
    });

    it('should return already-subscribed when the selected plan matches the upcoming subscription', () => {
        const planIDs = { [PLANS.BUNDLE]: 1 };
        const UpcomingSubscription = buildSubscription({
            planName: PLANS.BUNDLE,
            cycle: CYCLE.YEARLY,
            currency: 'USD',
        });
        const subscription = buildSubscription(
            {
                planName: PLANS.BUNDLE,
                cycle: CYCLE.MONTHLY,
                currency: 'USD',
            },
            {
                UpcomingSubscription,
            }
        );

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs,
                cycle: CYCLE.YEARLY,
            })
        ).toEqual({
            forbidden: true,
            reason: 'already-subscribed',
        });
    });

    it('should return already-subscribed even when a coupon is present and the selected plan matches the upcoming subscription', () => {
        const planIDs = { [PLANS.BUNDLE]: 1 };
        const UpcomingSubscription = buildSubscription({
            planName: PLANS.BUNDLE,
            cycle: CYCLE.YEARLY,
            currency: 'USD',
        });
        const subscription = buildSubscription(
            {
                planName: PLANS.BUNDLE,
                cycle: CYCLE.MONTHLY,
                currency: 'USD',
            },
            {
                UpcomingSubscription,
            }
        );

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs,
                cycle: CYCLE.YEARLY,
                coupon: 'TEST_COUPON',
            })
        ).toEqual({
            forbidden: true,
            reason: 'already-subscribed',
        });
    });

    it('should return already-subscribed when user who has a subscription with coupon selects same plan+cycle with the same coupon', () => {
        const subscription = buildSubscription(
            { planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.MONTHLY, currency: 'USD' },
            { CouponCode: 'TEST_COUPON' }
        );

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.MONTHLY,
                coupon: 'TEST_COUPON',
            })
        ).toEqual({
            forbidden: true,
            reason: 'already-subscribed',
        });
    });

    it('should return possibly-invalid-coupon when user who has a subscription with coupon selects same plan+cycle with a different coupon', () => {
        const subscription = buildSubscription(
            { planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.MONTHLY, currency: 'USD' },
            { CouponCode: 'TEST_COUPON' }
        );

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.MONTHLY,
                Codes: ['TEST_COUPON', 'TEST_COUPON_2'],
            })
        ).toEqual({
            forbidden: false,
            reason: 'possibly-invalid-coupon',
        });
    });

    // The externally-managed check is deliberately ordered before the 'already-subscribed' check, so an externally
    // managed subscription selecting the same plan reports 'already-subscribed-externally' on ANY cycle, including the
    // exact same cycle (which would otherwise be reported as 'already-subscribed').
    it.each([CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS])(
        'should return already-subscribed-externally when an externally managed subscription selects the same plan (cycle %s)',
        (cycle) => {
            const subscription = buildSubscription(
                {
                    planName: PLANS.LUMO,
                    cycle: CYCLE.MONTHLY,
                    currency: 'USD',
                },
                {
                    External: SubscriptionPlatform.iOS,
                }
            );

            expect(
                isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                    planIDs: { [PLANS.LUMO]: 1 },
                    cycle,
                })
            ).toEqual({
                forbidden: true,
                reason: 'already-subscribed-externally',
            });
        }
    );

    it('should return already-subscribed-externally even when a coupon is present (coupon does not rescue external subscriptions)', () => {
        const subscription = buildSubscription(PLANS.LUMO, {
            External: SubscriptionPlatform.iOS,
        });

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: { [PLANS.LUMO]: 1 },
                cycle: CYCLE.MONTHLY,
                coupon: 'TEST_COUPON',
            })
        ).toEqual({
            forbidden: true,
            reason: 'already-subscribed-externally',
        });
    });

    it('should return offer-not-available when the modification is forbidden (Lumo mobile subscription selecting a multi-user personal plan)', () => {
        const subscription = buildSubscription(
            {
                planName: PLANS.LUMO,
                cycle: CYCLE.MONTHLY,
                currency: 'USD',
            },
            {
                External: SubscriptionPlatform.Android,
            }
        );

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: { [PLANS.DUO]: 1 },
                cycle: CYCLE.MONTHLY,
            })
        ).toEqual({
            forbidden: true,
            reason: 'offer-not-available',
        });
    });

    it('should return offer-not-available (not possibly-invalid-coupon) when a forbidden modification is attempted with a coupon', () => {
        const subscription = buildSubscription(
            {
                planName: PLANS.LUMO,
                cycle: CYCLE.MONTHLY,
                currency: 'USD',
            },
            {
                External: SubscriptionPlatform.Android,
            }
        );

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: { [PLANS.DUO]: 1 },
                cycle: CYCLE.MONTHLY,
                coupon: 'TEST_COUPON',
            })
        ).toEqual({
            forbidden: true,
            reason: 'offer-not-available',
        });
    });

    it('should return possibly-invalid-coupon when the same plan+cycle is selected and codes are provided', () => {
        const planIDs = { [PLANS.MAIL]: 1 };
        const cycle = CYCLE.MONTHLY;
        const currency = 'USD';
        const subscription = buildSubscription({ planIDs, cycle, currency });

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs,
                cycle,
                Codes: ['TEST_COUPON'],
            })
        ).toEqual({
            forbidden: false,
            reason: 'possibly-invalid-coupon',
        });
    });

    describe('when the unpaid upcoming subscription renews the same plan and cycle', () => {
        const planIDs = { [PLANS.VPN2024]: 1 };
        const cycle = CYCLE.YEARLY;
        const buildRenewingSubscription = ({ IsPrepaid }: { IsPrepaid: boolean }) =>
            buildSubscription(
                { planIDs, cycle, currency: 'EUR' },
                {
                    CouponCode: 'FIRST_YEAR_COUPON',
                    UpcomingSubscription: buildSubscription({ planIDs, cycle, currency: 'EUR' }, { IsPrepaid }),
                }
            );

        it('should return already-subscribed without a coupon', () => {
            expect(
                isSubscriptionCheckForbiddenWithReason(
                    buildMultiSubscriptionContextFromSubscription(buildRenewingSubscription({ IsPrepaid: false })),
                    { planIDs, cycle }
                )
            ).toEqual({ forbidden: true, reason: 'already-subscribed' });
        });

        it('should return possibly-invalid-coupon with a new coupon', () => {
            expect(
                isSubscriptionCheckForbiddenWithReason(
                    buildMultiSubscriptionContextFromSubscription(buildRenewingSubscription({ IsPrepaid: false })),
                    { planIDs, cycle, coupon: 'NEW_COUPON' }
                )
            ).toEqual({ forbidden: false, reason: 'possibly-invalid-coupon' });
        });

        it('should return already-subscribed with the coupon the subscription already has', () => {
            expect(
                isSubscriptionCheckForbiddenWithReason(
                    buildMultiSubscriptionContextFromSubscription(buildRenewingSubscription({ IsPrepaid: false })),
                    { planIDs, cycle, coupon: 'FIRST_YEAR_COUPON' }
                )
            ).toEqual({ forbidden: true, reason: 'already-subscribed' });
        });

        it('should return already-subscribed with a new coupon when the upcoming subscription is prepaid', () => {
            expect(
                isSubscriptionCheckForbiddenWithReason(
                    buildMultiSubscriptionContextFromSubscription(buildRenewingSubscription({ IsPrepaid: true })),
                    { planIDs, cycle, coupon: 'NEW_COUPON' }
                )
            ).toEqual({ forbidden: true, reason: 'already-subscribed' });
        });
    });

    it('should return already-subscribed with a new coupon when the selection is an unpaid upcoming addon decrease', () => {
        const cycle = CYCLE.MONTHLY;
        const UpcomingSubscription = buildSubscription(
            {
                planIDs: { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 1 },
                cycle,
                currency: 'USD',
            },
            { IsPrepaid: false }
        );
        const subscription = buildSubscription(
            {
                planIDs: { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 2 },
                cycle,
                currency: 'USD',
            },
            { UpcomingSubscription }
        );

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: getPlanIDs(UpcomingSubscription),
                cycle,
                coupon: 'NEW_COUPON',
            })
        ).toEqual({ forbidden: true, reason: 'already-subscribed' });
    });
});

describe('isDangerouslyAllowedSubscriptionEstimation', () => {
    it('should return true when the same plan+cycle is selected and a coupon is present', () => {
        const planIDs = { [PLANS.MAIL]: 1 };
        const cycle = CYCLE.MONTHLY;
        const currency = 'USD';
        const subscription = buildSubscription({ planIDs, cycle, currency });

        expect(
            isDangerouslyAllowedSubscriptionEstimation(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs,
                cycle,
                coupon: 'TEST_COUPON',
            })
        ).toBe(true);
    });

    it('should return false when the same plan+cycle is selected without a coupon', () => {
        const planIDs = { [PLANS.MAIL]: 1 };
        const cycle = CYCLE.MONTHLY;
        const currency = 'USD';
        const subscription = buildSubscription({ planIDs, cycle, currency });

        expect(
            isDangerouslyAllowedSubscriptionEstimation(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs,
                cycle,
            })
        ).toBe(false);
    });

    it('should return false when a different plan is selected even with a coupon', () => {
        const currentPlanIDs = { [PLANS.MAIL]: 1 };
        const newPlanIDs = { [PLANS.DRIVE]: 1 };
        const cycle = CYCLE.MONTHLY;
        const currency = 'USD';
        const subscription = buildSubscription({ planIDs: currentPlanIDs, cycle, currency });

        expect(
            isDangerouslyAllowedSubscriptionEstimation(buildMultiSubscriptionContextFromSubscription(subscription), {
                planIDs: newPlanIDs,
                cycle,
                coupon: 'TEST_COUPON',
            })
        ).toBe(false);
    });

    it('should return false when subscription is null', () => {
        const planIDs = { [PLANS.MAIL]: 1 };
        const cycle = CYCLE.MONTHLY;

        expect(
            isDangerouslyAllowedSubscriptionEstimation(buildMultiSubscriptionContextFromSubscription(null), {
                planIDs,
                cycle,
                coupon: 'TEST_COUPON',
            })
        ).toBe(false);
    });
});

describe('isSubscriptionCheckForbiddenWithReason with several subscriptions', () => {
    const webMailPlus = buildSubscription(
        { planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.YEARLY, currency: 'EUR' },
        { CouponCode: 'MAILCOUPON' }
    );
    const webLumoPlus = buildSubscription(
        { planIDs: { [PLANS.LUMO]: 1 }, cycle: CYCLE.MONTHLY, currency: 'EUR' },
        { CouponCode: 'LUMOCOUPON' }
    );
    const context = buildMultiSubscriptionContext([webMailPlus, webLumoPlus]);

    it('refuses the plan and cycle of the second subscription', () => {
        expect(
            isSubscriptionCheckForbiddenWithReason(context, { planIDs: { [PLANS.LUMO]: 1 }, cycle: CYCLE.MONTHLY })
        ).toEqual({ forbidden: true, reason: 'already-subscribed' });
    });

    it('allows another cycle of the second subscription', () => {
        expect(
            isSubscriptionCheckForbiddenWithReason(context, { planIDs: { [PLANS.LUMO]: 1 }, cycle: CYCLE.YEARLY })
        ).toEqual({ forbidden: false });
    });

    it('allows a plan that no subscription holds', () => {
        expect(
            isSubscriptionCheckForbiddenWithReason(context, { planIDs: { [PLANS.BUNDLE]: 1 }, cycle: CYCLE.YEARLY })
        ).toEqual({ forbidden: false });
    });

    it('refuses the upcoming term of the second subscription', () => {
        const webLumoPlusRenewingYearly: Subscription = {
            ...webLumoPlus,
            UpcomingSubscription: buildSubscription(
                { planIDs: { [PLANS.LUMO]: 1 }, cycle: CYCLE.YEARLY, currency: 'EUR' },
                { IsPrepaid: true }
            ),
        };

        expect(
            isSubscriptionCheckForbiddenWithReason(
                buildMultiSubscriptionContext([webMailPlus, webLumoPlusRenewingYearly]),
                {
                    planIDs: { [PLANS.LUMO]: 1 },
                    cycle: CYCLE.YEARLY,
                }
            )
        ).toEqual({ forbidden: true, reason: 'already-subscribed' });
    });

    it('compares the coupon with the subscription that holds the selected plan', () => {
        const selection = { planIDs: { [PLANS.LUMO]: 1 }, cycle: CYCLE.MONTHLY };

        expect(isSubscriptionCheckForbiddenWithReason(context, { ...selection, coupon: 'LUMOCOUPON' })).toEqual({
            forbidden: true,
            reason: 'already-subscribed',
        });
        expect(isSubscriptionCheckForbiddenWithReason(context, { ...selection, coupon: 'MAILCOUPON' })).toEqual({
            forbidden: false,
            reason: 'possibly-invalid-coupon',
        });
    });

    it('refuses the plan of a store subscription next to a web subscription', () => {
        const storeLumoPlus = buildSubscription(
            { planIDs: { [PLANS.LUMO]: 1 }, cycle: CYCLE.MONTHLY, currency: 'EUR' },
            { External: SubscriptionPlatform.iOS }
        );

        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContext([webMailPlus, storeLumoPlus], false), {
                planIDs: { [PLANS.LUMO]: 1 },
                cycle: CYCLE.YEARLY,
            })
        ).toEqual({ forbidden: true, reason: 'already-subscribed-externally' });
    });
});

describe('isForbiddenModification with the Lumo purchase rules', () => {
    const storeLumoPlus = buildSubscription(PLANS.LUMO, { External: SubscriptionPlatform.iOS });

    it.each([
        [PLANS.DUO, true, true],
        [PLANS.PASS_FAMILY, true, true],
        [PLANS.BUNDLE_PRO_2024, false, true],
        [PLANS.LUMO_ULTRA, false, true],
        [PLANS.MAIL, false, false],
    ])('for a store Lumo Plus subscriber picking %s: flag off %s, flag on %s', (planName, flagOff, flagOn) => {
        const selection = { [planName]: 1 };

        expect(isForbiddenModification(buildMultiSubscriptionContext([storeLumoPlus], false), selection)).toBe(flagOff);
        expect(isForbiddenModification(buildMultiSubscriptionContext([storeLumoPlus]), selection)).toBe(flagOn);
    });

    it.each([PLANS.LUMO_BASIC, PLANS.LUMO_ULTRA])(
        'forbids Duo for a store %s subscriber with the flag off, as for store Lumo Plus',
        (lumoPlan) => {
            const storeLumo = buildLumoSubscription(lumoPlan, { External: SubscriptionPlatform.iOS });
            const context = buildMultiSubscriptionContext([storeLumo], false);

            expect(isForbiddenModification(context, { [PLANS.DUO]: 1 })).toBe(true);
            expect(isForbiddenModification(context, { [PLANS.MAIL]: 1 })).toBe(false);
        }
    );

    it('reports another Lumo tier as not available in the check', () => {
        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContext([storeLumoPlus]), {
                planIDs: { [PLANS.LUMO_ULTRA]: 1 },
                cycle: CYCLE.YEARLY,
            })
        ).toEqual({ forbidden: true, reason: 'offer-not-available' });
    });
});

describe('isForbiddenModification next to several subscriptions', () => {
    const webMailPlus = buildSubscription(PLANS.MAIL);
    const webLumoPlus = buildLumoSubscription(PLANS.LUMO);
    const storeMailPlus = buildSubscription(PLANS.MAIL, { External: SubscriptionPlatform.Android });

    it.each([
        [PLANS.DUO, true],
        [PLANS.FAMILY, true],
        [PLANS.PASS_FAMILY, true],
        [PLANS.BUNDLE_PRO_2024, true],
        [PLANS.VPN_BUSINESS, true],
        [PLANS.BUNDLE, false],
        [PLANS.MAIL, false],
        [PLANS.LUMO_ULTRA, false],
    ])('with web Mail Plus and web Lumo Plus, %s is forbidden: %s', (planName, forbidden) => {
        expect(
            isForbiddenModification(buildMultiSubscriptionContext([webMailPlus, webLumoPlus]), { [planName]: 1 })
        ).toBe(forbidden);
    });

    it('forbids a plan of another product, which the backend refuses next to two subscriptions', () => {
        expect(isForbiddenModification(buildMultiSubscriptionContext([webMailPlus, webLumoPlus]), PLANS.VPN2024)).toBe(
            true
        );
    });

    it('lets the only web subscription move to a multi-user plan', () => {
        expect(isForbiddenModification(buildMultiSubscriptionContext([webMailPlus]), { [PLANS.DUO]: 1 })).toBe(false);
    });

    it('counts a store subscription next to a web one', () => {
        const duo = { [PLANS.DUO]: 1 };

        expect(isForbiddenModification(buildMultiSubscriptionContext([webLumoPlus]), duo)).toBe(false);
        expect(isForbiddenModification(buildMultiSubscriptionContext([storeMailPlus, webLumoPlus]), duo)).toBe(true);
    });

    it('forbids nothing new with the flag off', () => {
        expect(
            isForbiddenModification(buildMultiSubscriptionContext([webMailPlus, webLumoPlus], false), {
                [PLANS.DUO]: 1,
            })
        ).toBe(false);
    });

    it('blocks a forced Duo selection in the check', () => {
        expect(
            isSubscriptionCheckForbiddenWithReason(buildMultiSubscriptionContext([webMailPlus, webLumoPlus]), {
                planIDs: { [PLANS.DUO]: 1 },
                cycle: CYCLE.YEARLY,
            })
        ).toEqual({ forbidden: true, reason: 'offer-not-available' });
    });
});

describe('isPlanOffered', () => {
    const allCycles = [CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY];
    const yearlyMailPlus = buildSubscription({ planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.YEARLY, currency: 'EUR' });

    it('offers every plan to an account without a subscription, even without an allowed cycle', () => {
        expect(isPlanOffered(buildMultiSubscriptionContext([]), { [PLANS.DUO]: 1 }, [])).toBe(true);
    });

    it('offers the current plan while another cycle can still be bought', () => {
        expect(
            isPlanOffered(buildMultiSubscriptionContext([yearlyMailPlus]), { [PLANS.MAIL]: 1 }, [
                CYCLE.YEARLY,
                CYCLE.MONTHLY,
            ])
        ).toBe(true);
    });

    it('does not offer the current plan when its current cycle is the only one', () => {
        expect(
            isPlanOffered(buildMultiSubscriptionContext([yearlyMailPlus]), { [PLANS.MAIL]: 1 }, [CYCLE.YEARLY])
        ).toBe(false);
    });

    it('does not offer the plan a store subscription already holds', () => {
        expect(isPlanOffered(buildMultiSubscriptionContext([iosLumoPlus]), { [PLANS.LUMO]: 1 }, allCycles)).toBe(false);
    });

    it('does not offer a multi-user plan next to two subscriptions', () => {
        expect(
            isPlanOffered(buildMultiSubscriptionContext([webMailPlus, webLumoPlus]), { [PLANS.DUO]: 1 }, allCycles)
        ).toBe(false);
    });

    it('offers a plan of the same product next to two subscriptions', () => {
        expect(
            isPlanOffered(buildMultiSubscriptionContext([webMailPlus, webLumoPlus]), { [PLANS.BUNDLE]: 1 }, allCycles)
        ).toBe(true);
    });
});

describe('canPurchasePlan', () => {
    const cycles = [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS];
    const iosMailPlus = buildSubscription(PLANS.MAIL, { External: SubscriptionPlatform.iOS });
    const webPassPlus = buildSubscription(PLANS.PASS);

    it.each([
        { holder: 'no subscription', subscriptions: [], planName: PLANS.BUNDLE, expected: true },
        { holder: 'web Mail Plus', subscriptions: [webMailPlus], planName: PLANS.BUNDLE, expected: true },
        { holder: 'Mail Plus on iOS', subscriptions: [iosMailPlus], planName: PLANS.BUNDLE, expected: false },
        {
            holder: 'Mail Plus on iOS and Pass Plus on the web',
            subscriptions: [iosMailPlus, webPassPlus],
            planName: PLANS.BUNDLE,
            expected: false,
        },
        {
            holder: 'Mail Plus and Lumo Plus on the web',
            subscriptions: [webMailPlus, webLumoPlus],
            planName: PLANS.BUNDLE,
            expected: true,
        },
        {
            holder: 'Mail Plus and Lumo Plus on the web',
            subscriptions: [webMailPlus, webLumoPlus],
            planName: PLANS.BUNDLE_PRO_2024,
            expected: false,
        },
        { holder: 'Lumo Plus on iOS', subscriptions: [iosLumoPlus], planName: PLANS.BUNDLE, expected: true },
        { holder: 'Lumo Plus on iOS', subscriptions: [iosLumoPlus], planName: PLANS.BUNDLE_PRO_2024, expected: false },
    ] as const)('with $holder, $planName gives $expected', ({ subscriptions, planName, expected }) => {
        expect(canPurchasePlan(buildMultiSubscriptionContext([...subscriptions]), planName, cycles)).toBe(expected);
    });

    it('with the multi-subscription flag off, refuses only when every subscription is managed by a store', () => {
        expect(canPurchasePlan(buildMultiSubscriptionContext([iosMailPlus], false), PLANS.BUNDLE, cycles)).toBe(false);
        expect(
            canPurchasePlan(buildMultiSubscriptionContext([iosMailPlus, webPassPlus], false), PLANS.BUNDLE, cycles)
        ).toBe(true);
    });
});
