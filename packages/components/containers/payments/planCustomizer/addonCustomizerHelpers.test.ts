import { getAddonConfigByType } from '@proton/payments/core/addon/addons';
import {
    ADDON_NAMES,
    ADDON_PREFIXES,
    CYCLE,
    FREE_SUBSCRIPTION,
    PLANS,
    TRIAL_MAX_DEDICATED_IPS,
    TRIAL_MAX_EXTRA_CUSTOM_DOMAINS,
    TRIAL_MAX_SCRIBE_SEATS,
    TRIAL_MAX_USERS,
} from '@proton/payments/core/constants';
import type { PlanIDs } from '@proton/payments/core/interface';
import { noSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { SelectedPlan } from '@proton/payments/core/subscription/selected-plan';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { PLANS_MAP } from '@proton/payments/testing/data-plans';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';

import { computeAddonCustomizerItems, getAddonCustomizerProperties } from './addonCustomizerHelpers';
import { IncreaseBlockedReason } from './helpers';

const onChangeMock = vi.fn();

beforeEach(() => {
    vi.clearAllMocks();
});

// ─── computeAddonCustomizerItems ─────────────────────────────────────────────

describe('computeAddonCustomizerItems', () => {
    const buildNormalizedPlan = (planIDs: PlanIDs) => {
        return SelectedPlan.createNormalized(planIDs, PLANS_MAP, CYCLE.MONTHLY, 'EUR');
    };

    const baseArgs = {
        plansMap: PLANS_MAP,
        cycle: CYCLE.MONTHLY as const,
        loading: false,
        latestSubscription: FREE_SUBSCRIPTION,
        isTrialMode: false,
        onChangePlanIDs: onChangeMock,
        addonFlags: {
            [ADDON_PREFIXES.SCRIBE]: true,
            [ADDON_PREFIXES.LUMO]: true,
        },
        multiSubscriptionContext: noSubscriptionContext,
    };

    it('allowedAddonTypes filters to specified prefixes only', () => {
        const items = computeAddonCustomizerItems({
            ...baseArgs,
            normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.MAIL_PRO]: 1 }),
            addonFlags: { ...baseArgs.addonFlags, [ADDON_PREFIXES.SCRIBE]: true },
            allowedAddonTypes: [ADDON_PREFIXES.MEMBER],
            isSignup: false,
        });

        const addonNames = items.map((i) => i.addonName);
        expect(addonNames).toContain(ADDON_NAMES.MEMBER_MAIL_PRO);
        expect(addonNames).not.toContain(ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO);
    });

    it('allowedAddonTypes undefined shows all enabled addons', () => {
        const items = computeAddonCustomizerItems({
            ...baseArgs,
            normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.MAIL_PRO]: 1 }),
            addonFlags: { ...baseArgs.addonFlags, [ADDON_PREFIXES.SCRIBE]: true },
            isSignup: false,
        });

        const addonNames = items.map((i) => i.addonName);
        expect(addonNames).toContain(ADDON_NAMES.MEMBER_MAIL_PRO);
        expect(addonNames).toContain(ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO);
    });

    it('returns one item per included addon', () => {
        const items = computeAddonCustomizerItems({
            ...baseArgs,
            normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.MAIL_PRO]: 1 }),
            isSignup: false,
        });

        const addonNames = items.map((i) => i.addonName);
        expect(addonNames).toContain(ADDON_NAMES.MEMBER_MAIL_PRO);
        expect(addonNames).toContain(ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO);
    });

    it('excludes scribes when scribeAddonEnabled is false', () => {
        const items = computeAddonCustomizerItems({
            ...baseArgs,
            normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.MAIL_PRO]: 1 }),
            addonFlags: { ...baseArgs.addonFlags, [ADDON_PREFIXES.SCRIBE]: false },
            isSignup: false,
        });

        expect(items.map((i) => i.addonName)).not.toContain(ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO);
    });

    it('excludes lumo when lumoAddonEnabled is false', () => {
        const items = computeAddonCustomizerItems({
            ...baseArgs,
            normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.MAIL_PRO]: 1 }),
            addonFlags: { ...baseArgs.addonFlags, [ADDON_PREFIXES.LUMO]: false },
            isSignup: false,
        });

        expect(items.map((i) => i.addonName)).not.toContain(ADDON_NAMES.LUMO_MAIL_PRO);
    });

    it('includes meet addon when meetAddonEnabled is true', () => {
        const items = computeAddonCustomizerItems({
            ...baseArgs,
            normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.MAIL_PRO]: 1 }),
            addonFlags: { ...baseArgs.addonFlags, [ADDON_PREFIXES.MEET]: true },
            isSignup: false,
        });

        expect(items.map((i) => i.addonName)).toContain(ADDON_NAMES.MEET_MAIL_PRO);
    });

    describe('Meet visibility rules', () => {
        const ruleArgs = { ...baseArgs, addonFlags: {}, isSignup: false };

        it('shows Meet on Proton Unlimited', () => {
            const items = computeAddonCustomizerItems({
                ...ruleArgs,
                normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.BUNDLE]: 1 }),
            });

            expect(items.map((i) => i.addonName)).toContain(ADDON_NAMES.MEET_BUNDLE);
        });

        it('hides Meet when the coupon hides its banner', () => {
            const items = computeAddonCustomizerItems({
                ...ruleArgs,
                normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.BUNDLE]: 1 }),
                couponConfig: { coupons: 'TEST', hideMeetAddonBanner: true },
            });

            expect(items.map((i) => i.addonName)).not.toContain(ADDON_NAMES.MEET_BUNDLE);
        });

        it('keeps Meet when the coupon hides its banner but Meet is already selected', () => {
            const items = computeAddonCustomizerItems({
                ...ruleArgs,
                normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.BUNDLE]: 1, [ADDON_NAMES.MEET_BUNDLE]: 1 }),
                couponConfig: { coupons: 'TEST', hideMeetAddonBanner: true },
            });

            expect(items.map((i) => i.addonName)).toContain(ADDON_NAMES.MEET_BUNDLE);
        });

        it('hides Meet on Drive Plus', () => {
            const items = computeAddonCustomizerItems({
                ...ruleArgs,
                normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.DRIVE]: 1 }),
            });

            expect(items.map((i) => i.addonName)).not.toContain(ADDON_NAMES.MEET_DRIVE);
        });

        it('keeps Meet on Drive Plus when Meet is already selected', () => {
            const items = computeAddonCustomizerItems({
                ...ruleArgs,
                normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.DRIVE]: 1, [ADDON_NAMES.MEET_DRIVE]: 1 }),
            });

            expect(items.map((i) => i.addonName)).toContain(ADDON_NAMES.MEET_DRIVE);
        });
    });

    it('each item has required fields', () => {
        const items = computeAddonCustomizerItems({
            ...baseArgs,
            normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.MAIL_PRO]: 1 }),
            isSignup: false,
        });

        for (const item of items) {
            expect(item).toHaveProperty('addonName');
            expect(item).toHaveProperty('memberCount');
            expect(item).toHaveProperty('sharedAddonCustomizerProps');
            expect(item).toHaveProperty('sharedAddonCustomizerProps.addon');
            expect(item).toHaveProperty('sharedAddonCustomizerProps.max');
        }
    });

    it('excludes DOMAIN_VPN_BUSINESS when domainAddonEnabled is false', () => {
        const items = computeAddonCustomizerItems({
            ...baseArgs,
            normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.VPN_BUSINESS]: 1 }),
            addonFlags: { ...baseArgs.addonFlags, [ADDON_PREFIXES.DOMAIN]: false },
            isSignup: false,
        });

        expect(items.map((i) => i.addonName)).not.toContain(ADDON_NAMES.DOMAIN_VPN_BUSINESS);
    });

    it('includes DOMAIN_VPN_BUSINESS when domainAddonEnabled is true', () => {
        const items = computeAddonCustomizerItems({
            ...baseArgs,
            normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.VPN_BUSINESS]: 1 }),
            addonFlags: { ...baseArgs.addonFlags, [ADDON_PREFIXES.DOMAIN]: true },
            isSignup: false,
        });

        expect(items.map((i) => i.addonName)).toContain(ADDON_NAMES.DOMAIN_VPN_BUSINESS);
    });

    it.each([
        { isSignup: false, shouldIncludeDomainAddon: true },
        { isSignup: true, shouldIncludeDomainAddon: false },
    ])('respects signup visibility for DOMAIN_VPN_BUSINESS', ({ isSignup, shouldIncludeDomainAddon }) => {
        const items = computeAddonCustomizerItems({
            ...baseArgs,
            normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.VPN_BUSINESS]: 1 }),
            latestSubscription: buildSubscription({
                [PLANS.VPN_BUSINESS]: 1,
                [ADDON_NAMES.DOMAIN_VPN_BUSINESS]: 1,
            }),
            isSignup,
        });

        const addonNames = items.map((item) => item.addonName);
        expect(addonNames.includes(ADDON_NAMES.DOMAIN_VPN_BUSINESS)).toBe(shouldIncludeDomainAddon);
    });

    it.each([
        { cycle: CYCLE.YEARLY, shouldIncludeMemberAddon: true },
        { cycle: CYCLE.TWO_YEARS, shouldIncludeMemberAddon: false },
    ])(
        'shows zero-priced addons only for cycles they are priced for (cycle $cycle)',
        ({ cycle, shouldIncludeMemberAddon }) => {
            const items = computeAddonCustomizerItems({
                ...baseArgs,
                cycle,
                normalizedSelectedPlan: buildNormalizedPlan({ [PLANS.PASS_BASIC]: 1 }),
                isSignup: false,
            });

            const addonNames = items.map((item) => item.addonName);
            expect(addonNames.includes(ADDON_NAMES.MEMBER_PASS_BASIC)).toBe(shouldIncludeMemberAddon);
        }
    );
});

// ─── getAddonCustomizerProperties ────────────────────────────────────────────

describe('getAddonCustomizerProperties', () => {
    const buildSelectedPlan = (planIDs: PlanIDs) => {
        return SelectedPlan.createNormalized(planIDs, PLANS_MAP, CYCLE.MONTHLY, 'EUR');
    };

    it('returns current value as memberCount', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 3,
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { memberCount } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: {
                [ADDON_PREFIXES.SCRIBE]: true,
                [ADDON_PREFIXES.LUMO]: true,
            },
        });

        // 1 base member + 3 addon members = 4 total
        expect(memberCount).toBe(4);
    });

    it('caps max at total members for scribe addons', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1, // 2 members total
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: {
                [ADDON_PREFIXES.SCRIBE]: true,
                [ADDON_PREFIXES.LUMO]: true,
            },
        });

        expect(sharedAddonCustomizerProps.max).toBe(2);
    });

    it('limits Pass Basic members to 1-30', () => {
        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_PASS_BASIC,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan: buildSelectedPlan({ [PLANS.PASS_BASIC]: 1 }),
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: {},
        });

        expect(sharedAddonCustomizerProps.min).toBe(1);
        expect(sharedAddonCustomizerProps.max).toBe(30);
    });

    it('adds forbidden-modification decrease block when renewal is disabled and plan matches', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 2,
        };
        const subscription = buildSubscription(planIDs, { Renew: Renew.Disabled });
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: subscription,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: {
                [ADDON_PREFIXES.SCRIBE]: true,
                [ADDON_PREFIXES.LUMO]: true,
            },
        });

        expect(sharedAddonCustomizerProps.decreaseBlockedReasons).toContain('forbidden-modification');
    });

    it('onChange syncs scribes with members when counts match', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1, // 2 members total
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 2, // scribes == members
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: { [ADDON_PREFIXES.SCRIBE]: true },
        });

        // Increase members from 2 → 3
        sharedAddonCustomizerProps.onChange?.(3);

        expect(onChangeMock).toHaveBeenCalledWith({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 2, // 3 total - 1 base
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 3, // synced to new member count
        });
    });

    it('onChange does not sync scribes when counts differ', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 2, // 3 members total
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 1, // scribes < members (no sync)
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: { [ADDON_PREFIXES.SCRIBE]: true },
        });

        sharedAddonCustomizerProps.onChange?.(4);

        expect(onChangeMock).toHaveBeenCalledWith({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 3,
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 1, // unchanged
        });
    });

    it('onChange syncs lumos with members when counts match', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1, // 2 members total
            [ADDON_NAMES.LUMO_MAIL_PRO]: 2, // lumos == members
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: { [ADDON_PREFIXES.LUMO]: true },
        });

        // Increase members from 2 → 3
        sharedAddonCustomizerProps.onChange?.(3);

        expect(onChangeMock).toHaveBeenCalledWith({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 2, // 3 total - 1 base
            [ADDON_NAMES.LUMO_MAIL_PRO]: 3, // synced to new member count
        });
    });

    it('onChange does not sync lumos when counts differ', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 2, // 3 members total
            [ADDON_NAMES.LUMO_MAIL_PRO]: 1, // lumos < members (no sync)
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: { [ADDON_PREFIXES.LUMO]: true },
        });

        sharedAddonCustomizerProps.onChange?.(4);

        expect(onChangeMock).toHaveBeenCalledWith({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 3,
            [ADDON_NAMES.LUMO_MAIL_PRO]: 1, // unchanged
        });
    });

    it('onChange always syncs meet with members when meet is active', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1, // 2 members total
            [ADDON_NAMES.MEET_MAIL_PRO]: 1, // meet active but count != members
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: { [ADDON_PREFIXES.MEET]: true },
        });

        // Increase members from 2 → 3; meet must follow regardless of ratio
        sharedAddonCustomizerProps.onChange?.(3);

        expect(onChangeMock).toHaveBeenCalledWith({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 2, // 3 total - 1 base
            [ADDON_NAMES.MEET_MAIL_PRO]: 3, // always synced when active
        });
    });

    it('onChange does not sync meet when meet addon is absent', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1, // 2 members, no meet
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: { [ADDON_PREFIXES.MEET]: true },
        });

        sharedAddonCustomizerProps.onChange?.(3);

        expect(onChangeMock).toHaveBeenCalledWith({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 2, // no meet key — was never active
        });
    });
});

// ─── trial mode ──────────────────────────────────────────────────────────────

describe('getAddonCustomizerProperties – non-trial mode', () => {
    const buildSelectedPlan = (planIDs: PlanIDs) => {
        return SelectedPlan.createNormalized(planIDs, PLANS_MAP, CYCLE.MONTHLY, 'EUR');
    };

    it('isTrialMode=false does not set trial-limit increase block', () => {
        const selectedPlan = buildSelectedPlan({ [PLANS.MAIL_PRO]: 1 });

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: {},
        });

        expect(sharedAddonCustomizerProps.increaseBlockedReasons).not.toContain(IncreaseBlockedReason.TRIAL_LIMIT);
        expect(sharedAddonCustomizerProps.increaseBlockedReasonText).toBeUndefined();
    });
});

describe('getAddonCustomizerProperties – trial mode', () => {
    const buildSelectedPlan = (planIDs: PlanIDs) => {
        return SelectedPlan.createNormalized(planIDs, PLANS_MAP, CYCLE.MONTHLY, 'EUR');
    };

    it('caps member addon at TRIAL_MAX_USERS', () => {
        const selectedPlan = buildSelectedPlan({ [PLANS.MAIL_PRO]: 1 });

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: true,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: {},
        });

        expect(sharedAddonCustomizerProps.max).toBe(TRIAL_MAX_USERS);
        expect(sharedAddonCustomizerProps.increaseBlockedReasons).toContain(IncreaseBlockedReason.TRIAL_LIMIT);
    });

    it('caps domain addon at TRIAL_MAX_EXTRA_CUSTOM_DOMAINS', () => {
        const selectedPlan = buildSelectedPlan({ [PLANS.BUNDLE_PRO_2024]: 1 });

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: true,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: {},
        });

        expect(sharedAddonCustomizerProps.max).toBe(TRIAL_MAX_EXTRA_CUSTOM_DOMAINS);
        expect(sharedAddonCustomizerProps.increaseBlockedReasons).toContain(IncreaseBlockedReason.TRIAL_LIMIT);
    });

    it('caps IP addon at TRIAL_MAX_DEDICATED_IPS', () => {
        const selectedPlan = buildSelectedPlan({ [PLANS.VPN_BUSINESS]: 1 });

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.IP_VPN_BUSINESS,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: true,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: {},
        });

        expect(sharedAddonCustomizerProps.max).toBe(TRIAL_MAX_DEDICATED_IPS);
        expect(sharedAddonCustomizerProps.increaseBlockedReasons).toContain(IncreaseBlockedReason.TRIAL_LIMIT);
    });

    it('caps scribe addon at TRIAL_MAX_SCRIBE_SEATS', () => {
        // Need enough members so the regular max (= total members) exceeds the trial cap
        const selectedPlan = buildSelectedPlan({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: TRIAL_MAX_SCRIBE_SEATS, // total = TRIAL_MAX_SCRIBE_SEATS + 1
        });

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: true,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: {},
        });

        expect(sharedAddonCustomizerProps.max).toBe(TRIAL_MAX_SCRIBE_SEATS);
        expect(sharedAddonCustomizerProps.increaseBlockedReasons).toContain(IncreaseBlockedReason.TRIAL_LIMIT);
    });

    it('trial max is the effective cap when lower than the uncapped computed max', () => {
        // Members can go well above TRIAL_MAX_USERS without a trial; the trial must win
        const selectedPlan = buildSelectedPlan({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 5, // 6 total — above trial cap
        });

        const { sharedAddonCustomizerProps: nonTrial } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: {},
        });

        const { sharedAddonCustomizerProps: withTrial } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: true,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: {},
        });

        expect(nonTrial.max).toBeGreaterThan(TRIAL_MAX_USERS);
        expect(withTrial.max).toBe(TRIAL_MAX_USERS);
    });
});

// ─── syncWhenEqualAddons (via getAddonCustomizerProperties) ───────────────────

describe('syncWhenEqualAddons', () => {
    const buildSelectedPlan = (planIDs: PlanIDs) => {
        return SelectedPlan.createNormalized(planIDs, PLANS_MAP, CYCLE.MONTHLY, 'EUR');
    };

    it('syncs the first matching when-equal addon and breaks (scribe wins over lumo)', () => {
        // Both scribes and lumos equal members — scribe config comes first in supported order
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1, // 2 members
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 2, // equals members
            [ADDON_NAMES.LUMO_MAIL_PRO]: 2, // equals members
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: { [ADDON_PREFIXES.SCRIBE]: true, [ADDON_PREFIXES.LUMO]: true },
        });

        sharedAddonCustomizerProps.onChange?.(3);

        const result = onChangeMock.mock.calls[0][0];
        // Only ONE of scribe or lumo should be synced, not both
        const scribeSynced = result[ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO] === 3;
        const lumoSynced = result[ADDON_NAMES.LUMO_MAIL_PRO] === 3;
        expect(scribeSynced !== lumoSynced).toBe(true);
    });

    it('does not sync when-equal addon when its flag is disabled', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1, // 2 members
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 2, // equals members
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: { [ADDON_PREFIXES.SCRIBE]: false },
        });

        sharedAddonCustomizerProps.onChange?.(3);

        expect(onChangeMock).toHaveBeenCalledWith({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 2,
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 2, // unchanged — flag disabled
        });
    });
});

// ─── syncAlwaysAddons (via getAddonCustomizerProperties) ─────────────────────

describe('syncAlwaysAddons', () => {
    const buildSelectedPlan = (planIDs: PlanIDs) => {
        return SelectedPlan.createNormalized(planIDs, PLANS_MAP, CYCLE.MONTHLY, 'EUR');
    };

    it('does not sync meet when its quantity is 0', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1, // 2 members
            [ADDON_NAMES.MEET_MAIL_PRO]: 0, // meet present but inactive
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: { [ADDON_PREFIXES.MEET]: true },
        });

        sharedAddonCustomizerProps.onChange?.(3);

        expect(onChangeMock).toHaveBeenCalledWith({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 2,
            [ADDON_NAMES.MEET_MAIL_PRO]: 0, // not synced — was inactive
        });
    });

    it('does not sync meet when its flag is disabled', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1, // 2 members
            [ADDON_NAMES.MEET_MAIL_PRO]: 2, // meet active
        };
        const selectedPlan = buildSelectedPlan(planIDs);

        const { sharedAddonCustomizerProps } = getAddonCustomizerProperties({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: FREE_SUBSCRIPTION,
            isTrialMode: false,
            selectedPlan,
            onChangePlanIDs: onChangeMock,
            scribeToLumo: false,
            addonFlags: { [ADDON_PREFIXES.MEET]: false },
        });

        sharedAddonCustomizerProps.onChange?.(3);

        expect(onChangeMock).toHaveBeenCalledWith({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 2,
            [ADDON_NAMES.MEET_MAIL_PRO]: 2, // unchanged — flag disabled
        });
    });
});

describe('Scribe row with ScribeToLumo', () => {
    const buildSelectedPlan = (planIDs: PlanIDs) => {
        return SelectedPlan.createNormalized(planIDs, PLANS_MAP, CYCLE.MONTHLY, 'EUR');
    };

    const addonFlags = {
        [ADDON_PREFIXES.SCRIBE]: true,
        [ADDON_PREFIXES.LUMO]: true,
    };

    // 3 users, no Scribe seats
    const noScribePlanIDs: PlanIDs = {
        [PLANS.MAIL_PRO]: 1,
        [ADDON_NAMES.MEMBER_MAIL_PRO]: 2,
    };

    // 3 users, 3 Scribe seats
    const heldScribePlanIDs: PlanIDs = {
        [PLANS.MAIL_PRO]: 1,
        [ADDON_NAMES.MEMBER_MAIL_PRO]: 2,
        [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 3,
    };

    const getItemNames = ({
        planIDs,
        latestSubscription,
        isTrialMode = false,
        isSignup = false,
        scribeToLumo,
    }: {
        planIDs: PlanIDs;
        latestSubscription: Parameters<typeof computeAddonCustomizerItems>[0]['latestSubscription'];
        isTrialMode?: boolean;
        isSignup?: boolean;
        scribeToLumo: boolean;
    }) =>
        computeAddonCustomizerItems({
            normalizedSelectedPlan: buildSelectedPlan(planIDs),
            plansMap: PLANS_MAP,
            cycle: CYCLE.MONTHLY,
            loading: false,
            latestSubscription,
            isTrialMode,
            onChangePlanIDs: onChangeMock,
            addonFlags,
            scribeToLumo,
            isSignup,
            multiSubscriptionContext: noSubscriptionContext,
        }).map((item) => item.addonName);

    const getProps = ({
        addonName,
        cartPlanIDs,
        heldPlanIDs,
        isTrialMode = false,
        scribeToLumo,
    }: {
        addonName: ADDON_NAMES;
        cartPlanIDs: PlanIDs;
        heldPlanIDs: PlanIDs;
        isTrialMode?: boolean;
        scribeToLumo: boolean;
    }) =>
        getAddonCustomizerProperties({
            addonName,
            plansMap: PLANS_MAP,
            loading: false,
            latestSubscription: buildSubscription(heldPlanIDs),
            isTrialMode,
            selectedPlan: buildSelectedPlan(cartPlanIDs),
            onChangePlanIDs: onChangeMock,
            scribeToLumo,
            addonFlags,
        }).sharedAddonCustomizerProps;

    it('hides the Scribe row when the subscription holds no Scribe seats', () => {
        const addonNames = getItemNames({
            planIDs: noScribePlanIDs,
            latestSubscription: buildSubscription(noScribePlanIDs),
            scribeToLumo: true,
        });

        expect(addonNames).not.toContain(ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO);
        expect(addonNames).toContain(ADDON_NAMES.LUMO_MAIL_PRO);
    });

    it('keeps the Scribe row with no held Scribe seats when the flag is off', () => {
        const addonNames = getItemNames({
            planIDs: noScribePlanIDs,
            latestSubscription: buildSubscription(noScribePlanIDs),
            scribeToLumo: false,
        });

        expect(addonNames).toContain(ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO);
    });

    it('keeps the Scribe row when the subscription holds Scribe seats and the cart has none', () => {
        const addonNames = getItemNames({
            planIDs: noScribePlanIDs,
            latestSubscription: buildSubscription(heldScribePlanIDs),
            scribeToLumo: true,
        });

        expect(addonNames).toContain(ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO);
    });

    it('hides the Scribe row in signup', () => {
        const addonNames = getItemNames({
            planIDs: { [PLANS.MAIL_PRO]: 1 },
            latestSubscription: FREE_SUBSCRIPTION,
            isSignup: true,
            scribeToLumo: true,
        });

        expect(addonNames).not.toContain(ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO);
    });

    it('caps the Scribe row at the held Scribe seats with the retired reason', () => {
        const props = getProps({
            addonName: ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO,
            // 5 users, so the user count is not the binding cap
            cartPlanIDs: { ...heldScribePlanIDs, [ADDON_NAMES.MEMBER_MAIL_PRO]: 4 },
            heldPlanIDs: heldScribePlanIDs,
            scribeToLumo: true,
        });

        expect(props.max).toBe(3);
        expect(props.increaseBlockedReasons).toEqual([IncreaseBlockedReason.SCRIBE_RETIRED]);
        expect(props.increaseBlockedReasonText).toBe(
            getAddonConfigByType(ADDON_PREFIXES.SCRIBE)?.increaseBlockedReasonText?.()
        );
        expect(props.increaseBlockedReasonText).toBeDefined();
    });

    it('caps the Scribe row at the held Scribe seats after the cart reduces them', () => {
        const props = getProps({
            addonName: ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO,
            cartPlanIDs: {
                ...heldScribePlanIDs,
                [ADDON_NAMES.MEMBER_MAIL_PRO]: 4,
                [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 1,
            },
            heldPlanIDs: heldScribePlanIDs,
            scribeToLumo: true,
        });

        expect(props.max).toBe(3);
    });

    it('caps the Scribe row at the user count when the flag is off', () => {
        const props = getProps({
            addonName: ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO,
            cartPlanIDs: { ...heldScribePlanIDs, [ADDON_NAMES.MEMBER_MAIL_PRO]: 4 },
            heldPlanIDs: heldScribePlanIDs,
            scribeToLumo: false,
        });

        expect(props.max).toBe(5);
        expect(props.increaseBlockedReasons).toEqual([]);
        expect(props.increaseBlockedReasonText).toBeUndefined();
    });

    it('caps the Scribe row at the user count when it is below the held Scribe seats', () => {
        const props = getProps({
            addonName: ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO,
            // 2 users, 2 Scribe seats in the cart
            cartPlanIDs: {
                [PLANS.MAIL_PRO]: 1,
                [ADDON_NAMES.MEMBER_MAIL_PRO]: 1,
                [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 2,
            },
            heldPlanIDs: heldScribePlanIDs,
            scribeToLumo: true,
        });

        expect(props.max).toBe(2);
    });

    it('caps the Scribe row in trial at the lower of the trial cap and the held Scribe seats', () => {
        const trialPlanIDs: PlanIDs = {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 4,
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 2,
        };

        const props = getProps({
            addonName: ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO,
            cartPlanIDs: trialPlanIDs,
            heldPlanIDs: trialPlanIDs,
            isTrialMode: true,
            scribeToLumo: true,
        });

        expect(props.max).toBe(Math.min(TRIAL_MAX_SCRIBE_SEATS, 2));
        expect(props.increaseBlockedReasons).toEqual([IncreaseBlockedReason.SCRIBE_RETIRED]);
    });

    it('hides the Scribe row in trial when the subscription holds no Scribe seats', () => {
        const addonNames = getItemNames({
            planIDs: noScribePlanIDs,
            latestSubscription: buildSubscription(noScribePlanIDs),
            isTrialMode: true,
            scribeToLumo: true,
        });

        expect(addonNames).not.toContain(ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO);
    });

    it('never raises Scribe seats when Lumo seats go up', () => {
        // 10 users, so the pool has room for both and nothing gets trimmed
        const cartPlanIDs: PlanIDs = { ...heldScribePlanIDs, [ADDON_NAMES.MEMBER_MAIL_PRO]: 9 };

        const props = getProps({
            addonName: ADDON_NAMES.LUMO_MAIL_PRO,
            cartPlanIDs,
            heldPlanIDs: heldScribePlanIDs,
            scribeToLumo: true,
        });

        props.onChange?.(4);

        expect(onChangeMock).toHaveBeenCalledWith({ ...cartPlanIDs, [ADDON_NAMES.LUMO_MAIL_PRO]: 4 });
    });

    it('keeps Scribe when users go up and syncs it when users go down', () => {
        const props = getProps({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            cartPlanIDs: heldScribePlanIDs,
            heldPlanIDs: heldScribePlanIDs,
            scribeToLumo: true,
        });

        props.onChange?.(4);
        props.onChange?.(2);

        expect(onChangeMock).toHaveBeenNthCalledWith(1, {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 3,
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 3,
        });
        expect(onChangeMock).toHaveBeenNthCalledWith(2, {
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 2,
        });
    });

    it('raises Scribe with users when the flag is off', () => {
        const props = getProps({
            addonName: ADDON_NAMES.MEMBER_MAIL_PRO,
            cartPlanIDs: heldScribePlanIDs,
            heldPlanIDs: heldScribePlanIDs,
            scribeToLumo: false,
        });

        props.onChange?.(4);

        expect(onChangeMock).toHaveBeenCalledWith({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 3,
            [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: 4,
        });
    });
});
