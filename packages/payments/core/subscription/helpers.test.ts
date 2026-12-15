import { USER_ROLES } from '@proton/shared/lib/constants';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import { buildUser } from '@proton/shared/testing/buildUser';

import { buildEntitlementCatalog } from '../../testing/buildEntitlementCatalog';
import { buildSubscription } from '../../testing/buildSubscription';
import { usersWhoCannotReadSubscriptions } from '../../testing/usersWhoCannotReadSubscriptions';
import { ADDON_NAMES, COUPON_CODES, CYCLE, FREE_SUBSCRIPTION, PLANS, PLAN_NAMES } from '../constants';
import { EntitlementName } from '../entitlements/entitlement-names';
import type { PlanIDs } from '../interface';
import { FREE_PLAN } from './freePlans';
import {
    canStartSelfServeTrial,
    getAutoCoupon,
    getCodes,
    getAppliedOffer,
    getFallbackCoupon,
    getSoonestEndingSubscription,
    getSubscriptionPlanTitle,
    getSubscriptionPlanTitles,
    hasPassLaunchOffer,
    isAddonDowngrade,
    isModifyingPaidSubscriptionSelection,
    isSubscriptionSelectionEqual,
    isSubscriptionUnchanged,
    isUpcomingSubscriptionUnpaid,
} from './helpers';
import { isManagedExternally } from './helpers/external-management';
import { getPlanIDs } from './helpers/plan-ids';
import type { Subscription, SubscriptionEstimation } from './interface';

describe('getSubscriptionPlanTitle', () => {
    it('should return plan title and name for a paid user with subscription', () => {
        const subscription = buildSubscription({
            planName: PLANS.MAIL,
            cycle: CYCLE.MONTHLY,
            currency: 'USD',
        });

        const result = getSubscriptionPlanTitle(
            buildUser({
                isPaid: true,
                isFree: false,
                hasPassLifetime: false,
            }),
            subscription
        );

        expect(result).toEqual({
            planTitle: PLAN_NAMES[PLANS.MAIL],
            planName: PLANS.MAIL,
        });
    });

    it('should return Pass Lifetime plan for user with lifetime pass', () => {
        const userWithLifetimePass = buildUser({
            hasPassLifetime: true,
            isPaid: false,
        });

        const result = getSubscriptionPlanTitle(userWithLifetimePass, FREE_SUBSCRIPTION);

        expect(result).toEqual({
            planTitle: PLAN_NAMES[PLANS.PASS_LIFETIME],
            planName: PLANS.PASS_LIFETIME,
        });
    });

    it('should return free plan for free user', () => {
        const freeUser = buildUser({
            isPaid: false,
            isFree: true,
        });

        const result = getSubscriptionPlanTitle(freeUser, FREE_SUBSCRIPTION);

        expect(result).toEqual({
            planTitle: FREE_PLAN.Title,
            planName: FREE_PLAN.Name,
        });
    });

    it('should return "Lifetime" title for subscription with lifetime coupon', () => {
        const subscription = buildSubscription(
            {
                planName: PLANS.MAIL,
                cycle: CYCLE.MONTHLY,
                currency: 'USD',
            },
            {
                CouponCode: COUPON_CODES.LIFETIME,
            }
        );

        const result = getSubscriptionPlanTitle(
            buildUser({
                isPaid: true,
                isFree: false,
                hasPassLifetime: false,
            }),
            subscription
        );

        expect(result).toEqual({
            planTitle: 'Lifetime',
            planName: PLANS.MAIL,
        });
    });

    it('should handle undefined subscription for paid user', () => {
        const result = getSubscriptionPlanTitle(
            buildUser({
                isPaid: true,
                isFree: false,
                hasPassLifetime: false,
            }),
            undefined
        );

        expect(result).toEqual({
            planTitle: FREE_PLAN.Title,
            planName: FREE_PLAN.Name,
        });
    });
});

describe('getSubscriptionPlanTitles', () => {
    const paidUser = buildUser({ isPaid: true, isFree: false, hasPassLifetime: false });

    it('returns the plan title of a single subscription', () => {
        const mailPlus = buildSubscription(PLANS.MAIL);

        expect(getSubscriptionPlanTitles(paidUser, [mailPlus])).toEqual([PLAN_NAMES[PLANS.MAIL]]);
    });

    it('returns the plan title of every subscription, oldest subscription first', () => {
        const mailPlus = buildSubscription(PLANS.MAIL, { ID: 'mail', CreateTime: 1000 });
        const lumoPlus = buildSubscription(PLANS.LUMO, { ID: 'lumo', CreateTime: 2000 });

        expect(getSubscriptionPlanTitles(paidUser, [lumoPlus, mailPlus])).toEqual([
            PLAN_NAMES[PLANS.MAIL],
            PLAN_NAMES[PLANS.LUMO],
        ]);
    });

    it('orders subscriptions created at the same time by ID', () => {
        const mailPlus = buildSubscription(PLANS.MAIL, { ID: 'a', CreateTime: 1000 });
        const lumoPlus = buildSubscription(PLANS.LUMO, { ID: 'b', CreateTime: 1000 });

        expect(getSubscriptionPlanTitles(paidUser, [lumoPlus, mailPlus])).toEqual([
            PLAN_NAMES[PLANS.MAIL],
            PLAN_NAMES[PLANS.LUMO],
        ]);
    });

    it('lists a title once when several subscriptions share it', () => {
        const mailPlus = buildSubscription(PLANS.MAIL, { ID: 'a' });
        const lifetimeMail = buildSubscription(PLANS.MAIL, { ID: 'b', CouponCode: COUPON_CODES.LIFETIME });
        const lifetimePass = buildSubscription(PLANS.PASS, { ID: 'c', CouponCode: COUPON_CODES.LIFETIME });

        expect(getSubscriptionPlanTitles(paidUser, [mailPlus, lifetimeMail, lifetimePass])).toEqual([
            PLAN_NAMES[PLANS.MAIL],
            'Lifetime',
        ]);
    });

    it('returns the free plan title for a free user without subscriptions', () => {
        const freeUser = buildUser({ isPaid: false, isFree: true });

        expect(getSubscriptionPlanTitles(freeUser, [])).toEqual([FREE_PLAN.Title]);
    });

    it('returns Pass Lifetime for a Pass Lifetime user without subscriptions', () => {
        const passLifetimeUser = buildUser({ isPaid: false, isFree: true, hasPassLifetime: true });

        expect(getSubscriptionPlanTitles(passLifetimeUser, [])).toEqual([PLAN_NAMES[PLANS.PASS_LIFETIME]]);
    });

    it.each(usersWhoCannotReadSubscriptions)('returns no title for $case on a paid organization', ({ user }) => {
        const userWhoCannotReadSubscriptions = buildUser({
            Role: user.Role,
            isMember: user.Role === USER_ROLES.MEMBER_ROLE,
            isAdmin: user.Role === USER_ROLES.ADMIN_ROLE,
            isPaid: true,
            isFree: false,
        });

        expect(getSubscriptionPlanTitles(userWhoCannotReadSubscriptions, [])).toEqual([]);
    });

    it('returns no title for a member who also holds Pass Lifetime', () => {
        const member = buildUser({ isMember: true, isPaid: false, isFree: true, hasPassLifetime: true });

        expect(getSubscriptionPlanTitles(member, [])).toEqual([]);
    });
});

describe('isSubscriptionUnchanged', () => {
    it('returns true when subscription and planIDs are deeply equal', () => {
        const subscription = buildSubscription();
        const planIDs: PlanIDs = getPlanIDs(subscription); // Assuming getPlanIDs is a function that extracts plan IDs from a subscription

        const result = isSubscriptionUnchanged(subscription, planIDs);
        expect(result).toBe(true);
    });

    it('returns false when subscription and planIDs are not deeply equal', () => {
        const subscription = buildSubscription();
        const planIDs: PlanIDs = {
            mail2022: 1,
        };

        const result = isSubscriptionUnchanged(subscription, planIDs);
        expect(result).toBe(false);
    });

    it('returns true when both subscription and planIDs are empty', () => {
        const result = isSubscriptionUnchanged(null, {});
        expect(result).toBe(true);
    });

    it('returns false when subscription is null and planIDs is not null', () => {
        const planIDs: PlanIDs = {
            bundle2022: 1,
        };

        const result = isSubscriptionUnchanged(null, planIDs);
        expect(result).toBe(false);
    });

    it('returns false when subscription is not null and planIDs is null', () => {
        const subscription = buildSubscription();

        const result = isSubscriptionUnchanged(subscription, null as any);
        expect(result).toBe(false);
    });

    it('should return true when cycle is the same as in the subscription', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.MONTHLY;

        const planIDs: PlanIDs = getPlanIDs(subscription);

        const result = isSubscriptionUnchanged(subscription, planIDs, CYCLE.MONTHLY);
        expect(result).toBe(true);
    });

    it('should return false when cycle is different from the subscription', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.MONTHLY;

        const planIDs: PlanIDs = getPlanIDs(subscription);

        const result = isSubscriptionUnchanged(subscription, planIDs, CYCLE.YEARLY);
        expect(result).toBe(false);
    });

    it('should return false if there is no upcoming subscription', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.MONTHLY;

        const planIDs: PlanIDs = getPlanIDs(subscription);

        const currentSubscriptionUnchanged = isSubscriptionUnchanged(subscription, planIDs, CYCLE.MONTHLY);
        expect(currentSubscriptionUnchanged).toBe(true);

        const upcomingSubscriptionUnchangedYearly = isSubscriptionUnchanged(subscription, planIDs, CYCLE.YEARLY);
        expect(upcomingSubscriptionUnchangedYearly).toBe(false);

        const upcomingSubscriptionUnchangedTwoYears = isSubscriptionUnchanged(subscription, planIDs, CYCLE.TWO_YEARS);
        expect(upcomingSubscriptionUnchangedTwoYears).toBe(false);
    });
});

describe('isSubscriptionSelectionEqual', () => {
    it('returns true when planIDs and cycle match', () => {
        const selection = { planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.YEARLY };

        expect(isSubscriptionSelectionEqual(selection, { ...selection })).toBe(true);
    });

    it('returns false when cycle differs', () => {
        const planIDs = { [PLANS.MAIL]: 1 };

        expect(isSubscriptionSelectionEqual({ planIDs, cycle: CYCLE.MONTHLY }, { planIDs, cycle: CYCLE.YEARLY })).toBe(
            false
        );
    });

    it('returns false when planIDs differ', () => {
        expect(
            isSubscriptionSelectionEqual(
                { planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.YEARLY },
                { planIDs: { [PLANS.DRIVE]: 1 }, cycle: CYCLE.YEARLY }
            )
        ).toBe(false);
    });

    it('returns false when addon quantity differs', () => {
        expect(
            isSubscriptionSelectionEqual(
                { planIDs: { [PLANS.MAIL]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 2 }, cycle: CYCLE.YEARLY },
                { planIDs: { [PLANS.MAIL]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 3 }, cycle: CYCLE.YEARLY }
            )
        ).toBe(false);
    });
});

describe('isModifyingPaidSubscriptionSelection', () => {
    it('returns false without a subscription', () => {
        expect(isModifyingPaidSubscriptionSelection(undefined, { [PLANS.MAIL]: 1 }, CYCLE.YEARLY)).toBe(false);
    });

    it('returns false when the paid selection matches the current subscription', () => {
        const subscription = buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' });
        const planIDs = getPlanIDs(subscription);

        expect(isModifyingPaidSubscriptionSelection(subscription, planIDs, subscription.Cycle)).toBe(false);
    });

    it('returns true when a paid subscriber changes plan or cycle', () => {
        const subscription = buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' });

        expect(isModifyingPaidSubscriptionSelection(subscription, { [PLANS.DRIVE]: 1 }, CYCLE.YEARLY)).toBe(true);
    });
});

describe('isManagedExternally', () => {
    it('returns false when subscription is null', () => {
        expect(isManagedExternally(null)).toBe(false);
    });

    it('returns false when subscription is undefined', () => {
        expect(isManagedExternally(undefined)).toBe(false);
    });

    it('returns false for free subscription', () => {
        const freeSubscription = FREE_SUBSCRIPTION;
        expect(isManagedExternally(freeSubscription)).toBe(false);
    });

    it('returns true when subscription is managed by Android', () => {
        const subscription = buildSubscription(undefined, {
            External: SubscriptionPlatform.Android,
        });
        expect(isManagedExternally(subscription)).toBe(true);
    });

    it('returns true when subscription is managed by iOS', () => {
        const subscription = buildSubscription(undefined, {
            External: SubscriptionPlatform.iOS,
        });
        expect(isManagedExternally(subscription)).toBe(true);
    });

    it('returns false when subscription is not externally managed', () => {
        const subscription = buildSubscription(undefined, {
            External: SubscriptionPlatform.Default,
        });
        expect(isManagedExternally(subscription)).toBe(false);
    });
});

describe('isUpcomingSubscriptionUnpaid', () => {
    it('should return false when there is no upcoming subscription', () => {
        const subscription = buildSubscription({
            planIDs: { [PLANS.MAIL]: 1 },
            cycle: CYCLE.YEARLY,
            currency: 'EUR',
        });
        expect(subscription.UpcomingSubscription).toBeUndefined();
        expect(isUpcomingSubscriptionUnpaid(subscription)).toBe(false);
    });

    it('should return false when the upcoming subscription is prepaid', () => {
        const UpcomingSubscription = buildSubscription(
            {
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.TWO_YEARS,
                currency: 'EUR',
            },
            {
                IsPrepaid: true,
            }
        );

        const subscription: Subscription = {
            ...buildSubscription({
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.YEARLY,
                currency: 'EUR',
            }),
            UpcomingSubscription,
        };

        expect(isUpcomingSubscriptionUnpaid(subscription)).toBe(false);
    });

    it('should return true when the upcoming subscription is not prepaid', () => {
        const UpcomingSubscription = buildSubscription(
            {
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.MONTHLY,
                currency: 'EUR',
            },
            {
                IsPrepaid: false,
            }
        );

        const subscription: Subscription = {
            ...buildSubscription({
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.YEARLY,
                currency: 'EUR',
            }),
            UpcomingSubscription,
        };

        expect(isUpcomingSubscriptionUnpaid(subscription)).toBe(true);
    });

    it('should rely on IsPrepaid, not on a cycle downgrade heuristic', () => {
        const UpcomingSubscription = buildSubscription(
            {
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.MONTHLY,
                currency: 'EUR',
            },
            {
                IsPrepaid: true,
            }
        );

        const subscription: Subscription = {
            ...buildSubscription({
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.YEARLY,
                currency: 'EUR',
            }),
            UpcomingSubscription,
        };

        expect(isUpcomingSubscriptionUnpaid(subscription)).toBe(false);
    });

    it('should rely on IsPrepaid, not on an addon-downgrade heuristic', () => {
        const UpcomingSubscription = buildSubscription(
            {
                planIDs: { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 1 },
                cycle: CYCLE.YEARLY,
                currency: 'EUR',
            },
            {
                IsPrepaid: false,
            }
        );

        const subscription: Subscription = {
            ...buildSubscription({
                planIDs: { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 3 },
                cycle: CYCLE.YEARLY,
                currency: 'EUR',
            }),
            UpcomingSubscription,
        };

        expect(isUpcomingSubscriptionUnpaid(subscription)).toBe(true);
    });
});

describe('getAutoCoupon', () => {
    const currency = 'EUR';

    describe('auto-assigns coupon when none provided', () => {
        it('assigns VPNINTRO449349 for VPN2024 on yearly cycle', () => {
            expect(getAutoCoupon({ planIDs: { [PLANS.VPN2024]: 1 }, cycle: CYCLE.YEARLY, currency })).toBe(
                COUPON_CODES.VPNINTRO449349
            );
        });

        it('assigns VPNINTRO449349 for VPN2024 on two-years cycle', () => {
            expect(getAutoCoupon({ planIDs: { [PLANS.VPN2024]: 1 }, cycle: CYCLE.TWO_YEARS, currency })).toBe(
                COUPON_CODES.VPNINTRO449349
            );
        });

        it('assigns VPNPASSINTRO2026 for VPN_PASS_BUNDLE on yearly cycle', () => {
            expect(getAutoCoupon({ planIDs: { [PLANS.VPN_PASS_BUNDLE]: 1 }, cycle: CYCLE.YEARLY, currency })).toBe(
                COUPON_CODES.VPNPASSINTRO2026
            );
        });

        it('assigns VPNPASSINTRO2026 for VPN_PASS_BUNDLE on two-years cycle', () => {
            expect(getAutoCoupon({ planIDs: { [PLANS.VPN_PASS_BUNDLE]: 1 }, cycle: CYCLE.TWO_YEARS, currency })).toBe(
                COUPON_CODES.VPNPASSINTRO2026
            );
        });

        it('returns undefined for VPN2024 on monthly cycle', () => {
            expect(getAutoCoupon({ planIDs: { [PLANS.VPN2024]: 1 }, cycle: CYCLE.MONTHLY, currency })).toBeUndefined();
        });

        it('returns undefined for VPN_PASS_BUNDLE on monthly cycle', () => {
            expect(
                getAutoCoupon({ planIDs: { [PLANS.VPN_PASS_BUNDLE]: 1 }, cycle: CYCLE.MONTHLY, currency })
            ).toBeUndefined();
        });

        it('returns undefined for non-VPN plan', () => {
            expect(getAutoCoupon({ planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.YEARLY, currency })).toBeUndefined();
        });
    });

    describe('preserves valid existing coupon', () => {
        it('keeps VPN_INTRO_2025 when plan is VPN2024', () => {
            expect(
                getAutoCoupon({
                    planIDs: { [PLANS.VPN2024]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency,
                    coupon: COUPON_CODES.VPN_INTRO_2025,
                })
            ).toBe(COUPON_CODES.VPN_INTRO_2025);
        });

        it('keeps VPNPASSINTRO2026 when plan is VPN_PASS_BUNDLE', () => {
            expect(
                getAutoCoupon({
                    planIDs: { [PLANS.VPN_PASS_BUNDLE]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency,
                    coupon: COUPON_CODES.VPNPASSINTRO2026,
                })
            ).toBe(COUPON_CODES.VPNPASSINTRO2026);
        });

        it('keeps an arbitrary coupon for a non-VPN plan', () => {
            expect(
                getAutoCoupon({ planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.YEARLY, currency, coupon: 'SUMMERSALE' })
            ).toBe('SUMMERSALE');
        });
    });

    describe('overrides stale coupon when plan has changed', () => {
        it('replaces VPNPASSINTRO2026 with VPNINTRO449349 when switching to VPN2024', () => {
            expect(
                getAutoCoupon({
                    planIDs: { [PLANS.VPN2024]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency,
                    coupon: COUPON_CODES.VPNPASSINTRO2026,
                })
            ).toBe(COUPON_CODES.VPNINTRO449349);
        });

        it('replaces VPN_INTRO_2025 with VPNPASSINTRO2026 when switching to VPN_PASS_BUNDLE', () => {
            expect(
                getAutoCoupon({
                    planIDs: { [PLANS.VPN_PASS_BUNDLE]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency,
                    coupon: COUPON_CODES.VPN_INTRO_2025,
                })
            ).toBe(COUPON_CODES.VPNPASSINTRO2026);
        });

        it('replaces VPNINTRO449349 with VPNPASSINTRO2026 when switching to VPN_PASS_BUNDLE', () => {
            expect(
                getAutoCoupon({
                    planIDs: { [PLANS.VPN_PASS_BUNDLE]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency,
                    coupon: COUPON_CODES.VPNINTRO449349,
                })
            ).toBe(COUPON_CODES.VPNPASSINTRO2026);
        });
    });

    describe('trial guard', () => {
        it('skips auto-coupon and returns existing coupon during trial', () => {
            expect(
                getAutoCoupon({
                    planIDs: { [PLANS.VPN2024]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency,
                    coupon: 'TRIALCOUPON',
                    trial: true,
                })
            ).toBe('TRIALCOUPON');
        });

        it('returns undefined when trial is true and no coupon provided', () => {
            expect(
                getAutoCoupon({ planIDs: { [PLANS.VPN2024]: 1 }, cycle: CYCLE.YEARLY, currency, trial: true })
            ).toBeUndefined();
        });
    });
});

describe('getFallbackCoupon', () => {
    const refusedCheck = (
        requestData: Partial<SubscriptionEstimation['requestData']> = {},
        response: Partial<Pick<SubscriptionEstimation, 'Coupon' | 'Gift' | 'OfferName'>> = {}
    ): Pick<SubscriptionEstimation, 'Coupon' | 'Gift' | 'OfferName' | 'requestData'> => ({
        Coupon: null,
        ...response,
        requestData: {
            Plans: { [PLANS.VPN2024]: 1 },
            Cycle: CYCLE.YEARLY,
            Currency: 'PLN',
            Codes: [COUPON_CODES.VPN_INTRO_2025],
            ...requestData,
        },
    });

    it('falls back to VPNINTRO449349 when the coupon of a VPN Plus 12 months check is refused', () => {
        expect(getFallbackCoupon(refusedCheck())).toBe(COUPON_CODES.VPNINTRO449349);
    });

    it('falls back to VPNINTRO449349 when the coupon of a VPN Plus 24 months check is refused', () => {
        expect(getFallbackCoupon(refusedCheck({ Cycle: CYCLE.TWO_YEARS }))).toBe(COUPON_CODES.VPNINTRO449349);
    });

    it('falls back to VPNPASSINTRO2026 when the coupon of a VPN + Pass 12 months check is refused', () => {
        expect(getFallbackCoupon(refusedCheck({ Plans: { [PLANS.VPN_PASS_BUNDLE]: 1 } }))).toBe(
            COUPON_CODES.VPNPASSINTRO2026
        );
    });

    it('falls back when an unknown code is refused', () => {
        expect(getFallbackCoupon(refusedCheck({ Codes: ['NOSUCHCOUPON'] }))).toBe(COUPON_CODES.VPNINTRO449349);
    });

    it('keeps the result when the requested coupon applied', () => {
        expect(
            getFallbackCoupon(
                refusedCheck(
                    {},
                    {
                        Coupon: {
                            Code: COUPON_CODES.VPN_INTRO_2025,
                            Description: 'Intro',
                            MaximumRedemptionsPerUser: 1,
                        },
                    }
                )
            )
        ).toBeUndefined();
    });

    it('has no fallback for a monthly VPN Plus check, which has no default coupon', () => {
        expect(getFallbackCoupon(refusedCheck({ Cycle: CYCLE.MONTHLY }))).toBeUndefined();
    });

    it('has no fallback for a plan without a default coupon', () => {
        expect(getFallbackCoupon(refusedCheck({ Plans: { [PLANS.MAIL]: 1 } }))).toBeUndefined();
    });

    it('has no fallback for a trial check', () => {
        expect(getFallbackCoupon(refusedCheck({ IsTrial: true }))).toBeUndefined();
    });

    it('has no fallback when an offer applied', () => {
        expect(getFallbackCoupon(refusedCheck({ Offer: 'SUMMITDEAL' }, { OfferName: 'SUMMITDEAL' }))).toBeUndefined();
    });

    it('has no fallback when a gift code applied', () => {
        expect(getFallbackCoupon(refusedCheck({}, { Gift: 500 }))).toBeUndefined();
    });

    it('has no fallback when no code was requested', () => {
        expect(getFallbackCoupon(refusedCheck({ Codes: [] }))).toBeUndefined();
    });

    it('falls back to the default alone when a refused coupon was sent before it, as the backend then applies neither', () => {
        expect(
            getFallbackCoupon(refusedCheck({ Codes: [COUPON_CODES.VPN_INTRO_2025, COUPON_CODES.VPNINTRO449349] }))
        ).toBe(COUPON_CODES.VPNINTRO449349);
    });

    it('has no fallback when the default coupon itself was refused, so it never checks it twice', () => {
        expect(getFallbackCoupon(refusedCheck({ Codes: [COUPON_CODES.VPNINTRO449349] }))).toBeUndefined();
    });
});

describe('isAddonDowngrade', () => {
    const withMembers = (quantity: number) =>
        buildSubscription({ [PLANS.BUNDLE_PRO_2024]: 1, [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: quantity });

    it('detects a lower addon quantity on the upcoming term', () => {
        expect(isAddonDowngrade(withMembers(3), withMembers(1))).toBe(true);
    });

    it('detects an addon dropped entirely from the upcoming term', () => {
        expect(isAddonDowngrade(withMembers(1), buildSubscription(PLANS.BUNDLE_PRO_2024))).toBe(true);
    });

    it('is false for an unchanged or increased addon quantity', () => {
        expect(isAddonDowngrade(withMembers(2), withMembers(2))).toBe(false);
        expect(isAddonDowngrade(withMembers(2), withMembers(5))).toBe(false);
    });
});

describe('hasPassLaunchOffer', () => {
    const buildPassSubscription = (offer: string, cycle: CYCLE) => {
        const subscription = buildSubscription(PLANS.PASS, { Cycle: cycle });
        return { ...subscription, Plans: [{ ...subscription.Plans[0], Offer: offer }] };
    };

    it('is true for a yearly Pass Plus subscription with the launch offer', () => {
        expect(hasPassLaunchOffer(buildPassSubscription('passlaunch', CYCLE.YEARLY))).toBe(true);
    });

    it('is false for a monthly Pass Plus subscription with the launch offer', () => {
        expect(hasPassLaunchOffer(buildPassSubscription('passlaunch', CYCLE.MONTHLY))).toBe(false);
    });

    it('is false for a yearly Pass Plus subscription without the launch offer', () => {
        expect(hasPassLaunchOffer(buildPassSubscription('default', CYCLE.YEARLY))).toBe(false);
    });

    it('is false for another plan', () => {
        expect(hasPassLaunchOffer(buildSubscription(PLANS.VPN2024, { Cycle: CYCLE.YEARLY }))).toBe(false);
    });

    it('is false for a free subscription', () => {
        expect(hasPassLaunchOffer(FREE_SUBSCRIPTION)).toBe(false);
    });
});

describe('getSoonestEndingSubscription', () => {
    const mailEndingLater = buildSubscription(PLANS.MAIL, { ID: 'mail-later', PeriodEnd: 1800000000 });
    const driveEndingSooner = buildSubscription(PLANS.DRIVE, { ID: 'drive-sooner', PeriodEnd: 1700000000 });
    const passEndingSoonest = buildSubscription(PLANS.PASS, { ID: 'pass-soonest', PeriodEnd: 1600000000 });
    const isNotPass = (subscription: Subscription) => subscription.ID !== 'pass-soonest';

    it.each([
        { name: 'no subscriptions', subscriptions: [], expectedID: undefined },
        { name: 'no candidate', subscriptions: [passEndingSoonest], expectedID: undefined },
        { name: 'one candidate', subscriptions: [mailEndingLater], expectedID: 'mail-later' },
        {
            name: 'two candidates, soonest last',
            subscriptions: [mailEndingLater, driveEndingSooner],
            expectedID: 'drive-sooner',
        },
        {
            name: 'two candidates, soonest first',
            subscriptions: [driveEndingSooner, mailEndingLater],
            expectedID: 'drive-sooner',
        },
        {
            name: 'a non-candidate that ends sooner',
            subscriptions: [passEndingSoonest, mailEndingLater],
            expectedID: 'mail-later',
        },
    ] as const)('returns $expectedID for $name', ({ subscriptions, expectedID }) => {
        expect(getSoonestEndingSubscription([...subscriptions], isNotPass)?.ID).toBe(expectedID);
    });

    it('returns the subscription object itself', () => {
        expect(getSoonestEndingSubscription([mailEndingLater, driveEndingSooner], isNotPass)).toBe(driveEndingSooner);
    });
});

describe('getCodes', () => {
    it('returns gift then coupon', () => {
        expect(getCodes({ gift: 'GIFT', coupon: 'COUPON' })).toEqual(['GIFT', 'COUPON']);
    });

    it('drops empty and missing values', () => {
        expect(getCodes({ gift: '', coupon: 'COUPON' })).toEqual(['COUPON']);
        expect(getCodes({ gift: 'GIFT' })).toEqual(['GIFT']);
        expect(getCodes({})).toEqual([]);
    });
});

describe('getAppliedOffer', () => {
    it('returns the requested offer when the check applied it', () => {
        expect(getAppliedOffer({ OfferName: 'SPRING', requestData: { Offer: 'SPRING' } } as any)).toBe('SPRING');
    });

    it.each([null, undefined, ''])('returns no offer when the check returned OfferName %p', (OfferName) => {
        expect(getAppliedOffer({ OfferName, requestData: { Offer: 'SPRING' } } as any)).toBeUndefined();
    });

    it('returns no offer when there is no check result', () => {
        expect(getAppliedOffer(undefined)).toBeUndefined();
    });
});

describe('canStartSelfServeTrial', () => {
    const entitlementCatalog = buildEntitlementCatalog(
        {
            [PLANS.BUNDLE_PRO_2024]: [EntitlementName.Business],
            [PLANS.BUNDLE_BIZ_2025]: [EntitlementName.Business, EntitlementName.LumoCredits],
            [PLANS.LUMO_BUSINESS]: [EntitlementName.Business, EntitlementName.LumoCredits],
        },
        {
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: [],
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: [EntitlementName.LumoCredits],
        }
    );

    it.each([
        ['Workspace Standard with members', { [PLANS.BUNDLE_PRO_2024]: 1, [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 4 }],
        ['Workspace Standard with 0 Lumo seats', { [PLANS.BUNDLE_PRO_2024]: 1, [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 0 }],
    ])('allows the trial on %s', (_, planIDs) => {
        expect(canStartSelfServeTrial(entitlementCatalog, planIDs)).toBe(true);
    });

    it.each([
        ['Lumo Pro', { [PLANS.LUMO_BUSINESS]: 1 }],
        ['Workspace Premium', { [PLANS.BUNDLE_BIZ_2025]: 1 }],
        ['Workspace Standard with 1 Lumo seat', { [PLANS.BUNDLE_PRO_2024]: 1, [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 1 }],
    ])('refuses the trial on %s, which grants Lumo credits', (_, planIDs) => {
        expect(canStartSelfServeTrial(entitlementCatalog, planIDs)).toBe(false);
    });

    it('allows the trial when the catalog is not loaded', () => {
        expect(canStartSelfServeTrial(undefined, { [PLANS.LUMO_BUSINESS]: 1 })).toBe(true);
    });
});
