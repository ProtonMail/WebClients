import { c, msgid } from 'ttag';

import type { LumoOffer } from '@proton/lumo-plans/lumoOffer';
import type { LumoTier } from '@proton/lumo-plans/lumoTier';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import { createEntitlementResolverForSelection } from '@proton/payments/core/entitlements/resolver';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';

/** The app-counted limits that have a limit popup. */
export type LimitFeature = 'projects' | 'skills' | 'schedules';

/** Features the user's plan doesn't include at all, rather than a number of. */
export type IncludedFeature = 'skill-sets';

/** Everything a limit popup can sell. */
export type UpsellFeature = LimitFeature | IncludedFeature;

export const isIncludedFeature = (feature: UpsellFeature): feature is IncludedFeature => {
    return feature === 'skill-sets';
};

/** The plan change a limit popup sells (Figma feature upsells). */
export type LimitUpsellMove = 'free-plus' | 'basic-plus' | 'plus-ultra';

/** How the user can get more of a limit: buy a plan, ask their organization's admin, or nothing to buy. */
export type LimitUpgradePath = 'checkout' | 'admin' | 'none';

/**
 * Chargebee has no "unlimited" value: plans without a limit are given the largest 32-bit integer
 * (Slim-API `docs/bu/payments/plans/lumo-2026-plans.md`).
 */
const UNLIMITED = 2147483647;

const LIMIT_ENTITLEMENTS: Record<LimitFeature, EntitlementName> = {
    projects: EntitlementName.LumoMaxProjects,
    skills: EntitlementName.LumoMaxSkills,
    schedules: EntitlementName.LumoMaxSchedules,
};

export const getLimitUpgradePath = (offer: LumoOffer): LimitUpgradePath => {
    if (offer.kind === 'checkout') {
        return 'checkout';
    }
    return offer.kind === 'ask-admin' ? 'admin' : 'none';
};

/** Ultra is sold to Plus subscribers, Plus to Basic subscribers and to everyone without a Lumo seat. */
export const getLimitUpsellMove = (tier: LumoTier, plan: LumoTierPlan): LimitUpsellMove => {
    if (plan === PLANS.LUMO_ULTRA) {
        return 'plus-ultra';
    }
    return tier === 'basic' ? 'basic-plus' : 'free-plus';
};

/**
 * What `plan` includes for `feature`, from the entitlement catalog. `undefined` when the catalog isn't loaded or has no
 * such entitlement: the popup then names no number, never the limits from before the Lumo 2026 plans.
 */
export const getPlanLimit = (
    entitlementCatalog: EntitlementCatalog | undefined,
    plan: LumoTierPlan,
    feature: LimitFeature
): number | undefined => {
    if (!entitlementCatalog) {
        return undefined;
    }
    const quantity = createEntitlementResolverForSelection(entitlementCatalog, plan).quantityTotal(
        LIMIT_ENTITLEMENTS[feature]
    );
    return quantity > 0 ? quantity : undefined;
};

const getTitle = (feature: LimitFeature, planName: string) => {
    switch (feature) {
        case 'projects':
            // translator: Title of the project limit upsell. ${planName} is the plan sold, e.g. "Lumo Plus".
            return c('collider_2025:Title').t`Add more Projects with ${planName}`;
        case 'skills':
            // translator: Title of the skill limit upsell. ${planName} is the plan sold, e.g. "Lumo Plus".
            return c('collider_2025:Title').t`Add more Skills with ${planName}`;
        case 'schedules':
            // translator: Title of the scheduled task limit upsell. ${planName} is the plan sold, e.g. "Lumo Plus".
            return c('collider_2025:Title').t`Add more Schedules with ${planName}`;
    }
};

/** The amount the plan sold includes: a number, no limit, or unknown (the entitlement catalog couldn't tell). */
type NextAmount = { kind: 'limit'; limit: number } | { kind: 'unlimited' } | { kind: 'unknown' };

const getNextAmount = (limit: number | undefined): NextAmount => {
    if (limit === undefined) {
        return { kind: 'unknown' };
    }
    return limit >= UNLIMITED ? { kind: 'unlimited' } : { kind: 'limit', limit };
};

/*
 * Each description is built from whole sentences, never from translated fragments, so translators can fit case,
 * agreement and word order. Every sentence has at most one plural number.
 */

/** "Lumo Basic includes up to 5 Projects.": what the user's current plan includes. */
const getCurrentSentence = (feature: LimitFeature, planName: string, limit: number) => {
    switch (feature) {
        case 'projects':
            // translator: First sentence of a limit upsell. ${planName} is the user's plan (Lumo Basic or Lumo Plus); ${limit} is a number.
            return c('collider_2025:Info').ngettext(
                msgid`${planName} includes up to ${limit} Project.`,
                `${planName} includes up to ${limit} Projects.`,
                limit
            );
        case 'skills':
            // translator: First sentence of a limit upsell. ${planName} is the user's plan (Lumo Basic or Lumo Plus); ${limit} is a number.
            return c('collider_2025:Info').ngettext(
                msgid`${planName} includes up to ${limit} Skill.`,
                `${planName} includes up to ${limit} Skills.`,
                limit
            );
        case 'schedules':
            // translator: First sentence of a limit upsell. ${planName} is the user's plan (Lumo Basic or Lumo Plus); ${limit} is a number.
            return c('collider_2025:Info').ngettext(
                msgid`${planName} includes up to ${limit} Schedule.`,
                `${planName} includes up to ${limit} Schedules.`,
                limit
            );
    }
};

/** Free → Plus: "Upgrade to Lumo Plus for up to 10 Schedules, more usage and extended image generation." */
const getFreePlusSentence = (feature: LimitFeature, plus: string, next: NextAmount) => {
    if (next.kind === 'unlimited') {
        if (feature === 'schedules') {
            // translator: Limit upsell. ${plus} is the plan name (Lumo Plus).
            return c('collider_2025:Info')
                .t`Upgrade to ${plus} for maximum Schedules, more usage and extended image generation.`;
        }
        // translator: Limit upsell. ${plus} is the plan name (Lumo Plus). "maximum Skills and Projects": same wording as the plan cards.
        return c('collider_2025:Info')
            .t`Upgrade to ${plus} for maximum Skills and Projects, more usage and extended image generation.`;
    }
    if (next.kind === 'limit') {
        const { limit } = next;
        switch (feature) {
            case 'projects':
                // translator: Limit upsell. ${plus} is the plan name (Lumo Plus); ${limit} is how many projects it includes.
                return c('collider_2025:Info').ngettext(
                    msgid`Upgrade to ${plus} for up to ${limit} Project, more usage and extended image generation.`,
                    `Upgrade to ${plus} for up to ${limit} Projects, more usage and extended image generation.`,
                    limit
                );
            case 'skills':
                // translator: Limit upsell. ${plus} is the plan name (Lumo Plus); ${limit} is how many skills it includes.
                return c('collider_2025:Info').ngettext(
                    msgid`Upgrade to ${plus} for up to ${limit} Skill, more usage and extended image generation.`,
                    `Upgrade to ${plus} for up to ${limit} Skills, more usage and extended image generation.`,
                    limit
                );
            case 'schedules':
                // translator: Limit upsell. ${plus} is the plan name (Lumo Plus); ${limit} is how many scheduled tasks it includes.
                return c('collider_2025:Info').ngettext(
                    msgid`Upgrade to ${plus} for up to ${limit} Schedule, more usage and extended image generation.`,
                    `Upgrade to ${plus} for up to ${limit} Schedules, more usage and extended image generation.`,
                    limit
                );
        }
    }
    switch (feature) {
        case 'projects':
            // translator: Limit upsell, when the number isn't known. ${plus} is the plan name (Lumo Plus).
            return c('collider_2025:Info')
                .t`Upgrade to ${plus} for more Projects, more usage and extended image generation.`;
        case 'skills':
            // translator: Limit upsell, when the number isn't known. ${plus} is the plan name (Lumo Plus).
            return c('collider_2025:Info')
                .t`Upgrade to ${plus} for more Skills, more usage and extended image generation.`;
        case 'schedules':
            // translator: Limit upsell, when the number isn't known. ${plus} is the plan name (Lumo Plus).
            return c('collider_2025:Info')
                .t`Upgrade to ${plus} for more Schedules, more usage and extended image generation.`;
    }
};

/** Basic → Plus: "Upgrade to Lumo Plus for up to 10 Schedules, 2x Basic usage and extended image generation." */
const getBasicPlusSentence = (feature: LimitFeature, plus: string, next: NextAmount) => {
    if (next.kind === 'unlimited') {
        if (feature === 'schedules') {
            // translator: Limit upsell for Lumo Basic users. ${plus} is the plan name (Lumo Plus).
            return c('collider_2025:Info')
                .t`Upgrade to ${plus} for maximum Schedules, 2x Basic usage and extended image generation.`;
        }
        // translator: Limit upsell for Lumo Basic users. ${plus} is the plan name (Lumo Plus). "maximum Skills and Projects": same wording as the plan cards.
        return c('collider_2025:Info')
            .t`Upgrade to ${plus} for maximum Skills and Projects, 2x Basic usage and extended image generation.`;
    }
    if (next.kind === 'limit') {
        const { limit } = next;
        switch (feature) {
            case 'projects':
                // translator: Limit upsell for Lumo Basic users. ${plus} is the plan name (Lumo Plus); ${limit} is how many projects it includes.
                return c('collider_2025:Info').ngettext(
                    msgid`Upgrade to ${plus} for up to ${limit} Project, 2x Basic usage and extended image generation.`,
                    `Upgrade to ${plus} for up to ${limit} Projects, 2x Basic usage and extended image generation.`,
                    limit
                );
            case 'skills':
                // translator: Limit upsell for Lumo Basic users. ${plus} is the plan name (Lumo Plus); ${limit} is how many skills it includes.
                return c('collider_2025:Info').ngettext(
                    msgid`Upgrade to ${plus} for up to ${limit} Skill, 2x Basic usage and extended image generation.`,
                    `Upgrade to ${plus} for up to ${limit} Skills, 2x Basic usage and extended image generation.`,
                    limit
                );
            case 'schedules':
                // translator: Limit upsell for Lumo Basic users. ${plus} is the plan name (Lumo Plus); ${limit} is how many scheduled tasks it includes.
                return c('collider_2025:Info').ngettext(
                    msgid`Upgrade to ${plus} for up to ${limit} Schedule, 2x Basic usage and extended image generation.`,
                    `Upgrade to ${plus} for up to ${limit} Schedules, 2x Basic usage and extended image generation.`,
                    limit
                );
        }
    }
    switch (feature) {
        case 'projects':
            // translator: Limit upsell for Lumo Basic users, when the number isn't known. ${plus} is the plan name (Lumo Plus).
            return c('collider_2025:Info')
                .t`Upgrade to ${plus} for more Projects, 2x Basic usage and extended image generation.`;
        case 'skills':
            // translator: Limit upsell for Lumo Basic users, when the number isn't known. ${plus} is the plan name (Lumo Plus).
            return c('collider_2025:Info')
                .t`Upgrade to ${plus} for more Skills, 2x Basic usage and extended image generation.`;
        case 'schedules':
            // translator: Limit upsell for Lumo Basic users, when the number isn't known. ${plus} is the plan name (Lumo Plus).
            return c('collider_2025:Info')
                .t`Upgrade to ${plus} for more Schedules, 2x Basic usage and extended image generation.`;
    }
};

/** Plus → Ultra: "Upgrade to Lumo Ultra for up to 50 Schedules, 5x Plus usage, maximum image generation and API access." */
const getPlusUltraSentence = (feature: LimitFeature, ultra: string, next: NextAmount) => {
    if (next.kind === 'unlimited') {
        if (feature === 'schedules') {
            // translator: Limit upsell for Lumo Plus users. ${ultra} is the plan name (Lumo Ultra).
            return c('collider_2025:Info')
                .t`Upgrade to ${ultra} for maximum Schedules, 5x Plus usage, maximum image generation and API access.`;
        }
        // translator: Limit upsell for Lumo Plus users. ${ultra} is the plan name (Lumo Ultra). "maximum Skills and Projects": same wording as the plan cards.
        return c('collider_2025:Info')
            .t`Upgrade to ${ultra} for maximum Skills and Projects, 5x Plus usage, maximum image generation and API access.`;
    }
    if (next.kind === 'limit') {
        const { limit } = next;
        switch (feature) {
            case 'projects':
                // translator: Limit upsell for Lumo Plus users. ${ultra} is the plan name (Lumo Ultra); ${limit} is how many projects it includes.
                return c('collider_2025:Info').ngettext(
                    msgid`Upgrade to ${ultra} for up to ${limit} Project, 5x Plus usage, maximum image generation and API access.`,
                    `Upgrade to ${ultra} for up to ${limit} Projects, 5x Plus usage, maximum image generation and API access.`,
                    limit
                );
            case 'skills':
                // translator: Limit upsell for Lumo Plus users. ${ultra} is the plan name (Lumo Ultra); ${limit} is how many skills it includes.
                return c('collider_2025:Info').ngettext(
                    msgid`Upgrade to ${ultra} for up to ${limit} Skill, 5x Plus usage, maximum image generation and API access.`,
                    `Upgrade to ${ultra} for up to ${limit} Skills, 5x Plus usage, maximum image generation and API access.`,
                    limit
                );
            case 'schedules':
                // translator: Limit upsell for Lumo Plus users. ${ultra} is the plan name (Lumo Ultra); ${limit} is how many scheduled tasks it includes.
                return c('collider_2025:Info').ngettext(
                    msgid`Upgrade to ${ultra} for up to ${limit} Schedule, 5x Plus usage, maximum image generation and API access.`,
                    `Upgrade to ${ultra} for up to ${limit} Schedules, 5x Plus usage, maximum image generation and API access.`,
                    limit
                );
        }
    }
    switch (feature) {
        case 'projects':
            // translator: Limit upsell for Lumo Plus users, when the number isn't known. ${ultra} is the plan name (Lumo Ultra).
            return c('collider_2025:Info')
                .t`Upgrade to ${ultra} for more Projects, 5x Plus usage, maximum image generation and API access.`;
        case 'skills':
            // translator: Limit upsell for Lumo Plus users, when the number isn't known. ${ultra} is the plan name (Lumo Ultra).
            return c('collider_2025:Info')
                .t`Upgrade to ${ultra} for more Skills, 5x Plus usage, maximum image generation and API access.`;
        case 'schedules':
            // translator: Limit upsell for Lumo Plus users, when the number isn't known. ${ultra} is the plan name (Lumo Ultra).
            return c('collider_2025:Info')
                .t`Upgrade to ${ultra} for more Schedules, 5x Plus usage, maximum image generation and API access.`;
    }
};

/** First bullet: "Up to 10 Schedules", "Maximum Skills and Projects", or "More Schedules". */
const getLimitRow = (feature: LimitFeature, limit: number | undefined) => {
    if (limit !== undefined && limit >= UNLIMITED) {
        if (feature === 'schedules') {
            // translator: Upsell bullet: the plan has no limit on scheduled tasks.
            return c('collider_2025:Feature').t`Maximum Schedules`;
        }
        // translator: Upsell bullet, same wording as the plan cards.
        return c('collider_2025:Feature').t`Maximum Skills and Projects`;
    }
    if (limit !== undefined) {
        switch (feature) {
            case 'projects':
                // translator: Upsell bullet. ${limit} is how many projects the plan includes.
                return c('collider_2025:Feature').ngettext(
                    msgid`Up to ${limit} Project`,
                    `Up to ${limit} Projects`,
                    limit
                );
            case 'skills':
                // translator: Upsell bullet. ${limit} is how many skills the plan includes.
                return c('collider_2025:Feature').ngettext(msgid`Up to ${limit} Skill`, `Up to ${limit} Skills`, limit);
            case 'schedules':
                // translator: Upsell bullet. ${limit} is how many scheduled tasks the plan includes.
                return c('collider_2025:Feature').ngettext(
                    msgid`Up to ${limit} Schedule`,
                    `Up to ${limit} Schedules`,
                    limit
                );
        }
    }
    switch (feature) {
        case 'projects':
            // translator: Upsell bullet, when the number isn't known.
            return c('collider_2025:Feature').t`More Projects`;
        case 'skills':
            // translator: Upsell bullet, when the number isn't known.
            return c('collider_2025:Feature').t`More Skills`;
        case 'schedules':
            // translator: Upsell bullet, when the number isn't known.
            return c('collider_2025:Feature').t`More Schedules`;
    }
};

interface LimitUpsellCopyInput {
    feature: LimitFeature;
    move: LimitUpsellMove;
    /** The limit of the user's plan, which they reached. */
    currentLimit: number;
    /** The limit of the plan sold; `undefined` when the entitlement catalog couldn't tell. */
    nextLimit: number | undefined;
}

export interface LimitUpsellCopy {
    title: string;
    description: string;
    /** First bullet; the others are the plan's own features (`getLimitUpsellFeatureIds`). */
    limitRow: string;
    /** "Upgrade to Plus" or "Upgrade to Ultra". */
    upgradeAction: string;
}

/** The feature popup for a plan change (Figma `Lumo-Product-UI` node 3433:36465). */
export const getLimitUpsellCopy = ({
    feature,
    move,
    currentLimit,
    nextLimit,
}: LimitUpsellCopyInput): LimitUpsellCopy => {
    const next = getNextAmount(nextLimit);
    const plus = PLAN_NAMES[PLANS.LUMO];
    const ultra = PLAN_NAMES[PLANS.LUMO_ULTRA];
    const basic = PLAN_NAMES[PLANS.LUMO_BASIC];

    if (move === 'plus-ultra') {
        return {
            title: getTitle(feature, ultra),
            description: `${getCurrentSentence(feature, plus, currentLimit)} ${getPlusUltraSentence(feature, ultra, next)}`,
            limitRow: getLimitRow(feature, nextLimit),
            // translator: Ultra is the Lumo Ultra plan. Do not translate.
            upgradeAction: c('collider_2025:Action').t`Upgrade to Ultra`,
        };
    }

    const upgradeToPlus =
        // translator: Plus is the Lumo Plus plan. Do not translate.
        c('collider_2025:Action').t`Upgrade to Plus`;

    if (move === 'basic-plus') {
        return {
            title: getTitle(feature, plus),
            description: `${getCurrentSentence(feature, basic, currentLimit)} ${getBasicPlusSentence(feature, plus, next)}`,
            limitRow: getLimitRow(feature, nextLimit),
            upgradeAction: upgradeToPlus,
        };
    }

    return {
        title: getTitle(feature, plus),
        description: getFreePlusSentence(feature, plus, next),
        limitRow: getLimitRow(feature, nextLimit),
        upgradeAction: upgradeToPlus,
    };
};

/** Skill sets: only Free and Basic lack them, so Plus is sold in practice; Ultra is kept for completeness. */
const getSkillSetsCopy = (move: LimitUpsellMove, upgradeToPlus: string): LimitUpsellCopy => {
    const plus = PLAN_NAMES[PLANS.LUMO];
    const ultra = PLAN_NAMES[PLANS.LUMO_ULTRA];
    const basic = PLAN_NAMES[PLANS.LUMO_BASIC];
    // translator: Upsell bullet. Skill sets bring several related skills together.
    const limitRow = c('collider_2025:Feature').t`Skill sets`;
    const planName = move === 'plus-ultra' ? ultra : plus;
    // translator: Title of the skill set upsell. ${planName} is the plan sold, e.g. "Lumo Plus".
    const title = c('collider_2025:Title').t`Add Skill sets with ${planName}`;

    if (move === 'plus-ultra') {
        return {
            title,
            // translator: Skill set upsell for Lumo Plus users. ${ultra} is the plan name (Lumo Ultra).
            description: c('collider_2025:Info')
                .t`Upgrade to ${ultra} for Skill sets, 5x Plus usage, maximum image generation and API access.`,
            limitRow,
            // translator: Ultra is the Lumo Ultra plan. Do not translate.
            upgradeAction: c('collider_2025:Action').t`Upgrade to Ultra`,
        };
    }

    if (move === 'basic-plus') {
        return {
            title,
            // translator: Skill set upsell for Lumo Basic users. ${basic} is the user's plan (Lumo Basic); ${plus} is the plan sold (Lumo Plus). Skill sets bring several related skills together.
            description: c('collider_2025:Info')
                .t`${basic} doesn't include Skill sets. Upgrade to ${plus} for Skill sets, 2x Basic usage and extended image generation.`,
            limitRow,
            upgradeAction: upgradeToPlus,
        };
    }

    return {
        title,
        // translator: Skill set upsell for users without a Lumo plan. ${plus} is the plan sold (Lumo Plus). Skill sets bring several related skills together.
        description: c('collider_2025:Info')
            .t`Skill sets aren't included in your plan. Upgrade to ${plus} for Skill sets, more usage and extended image generation.`,
        limitRow,
        upgradeAction: upgradeToPlus,
    };
};

/** The popup for a feature the user's plan doesn't include, in the same layout as the limit popups. */
export const getIncludedFeatureUpsellCopy = (feature: IncludedFeature, move: LimitUpsellMove): LimitUpsellCopy => {
    const upgradeToPlus =
        // translator: Plus is the Lumo Plus plan. Do not translate.
        c('collider_2025:Action').t`Upgrade to Plus`;
    switch (feature) {
        case 'skill-sets':
            return getSkillSetsCopy(move, upgradeToPlus);
    }
};

/**
 * The bullets after the limit row, as ids of the plan card features (`@proton/components` `lumo.ts`, owned by
 * Payments), so the popup and the plan cards say the same thing.
 */
export const getLimitUpsellFeatureIds = (move: LimitUpsellMove): string[] => {
    switch (move) {
        case 'free-plus':
            return ['lumo-more-usage', 'lumo-extended-image-generation'];
        case 'basic-plus':
            return ['lumo-twice-basic-usage', 'lumo-extended-image-generation'];
        case 'plus-ultra':
            return ['lumo-five-times-plus-usage', 'lumo-maximum-image-generation', 'lumo-api-access'];
    }
};
