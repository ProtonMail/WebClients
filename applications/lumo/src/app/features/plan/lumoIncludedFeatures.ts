import { c } from 'ttag';

import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import { LUMO_TIER_PLANS } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import type { IconName } from '../../components/LumoIcon/LumoIcon';
import { UNLIMITED_ENTITLEMENT_QUANTITY } from './lumoLimits';

export interface LumoIncludedFeature {
    id: string;
    icon: IconName;
    text: string;
}

/**
 * How a limit compares with the personal Lumo plans (Basic, Plus, Ultra) in the entitlement catalog:
 * - `unlimited`: no limit at all;
 * - `maximum`: as high as the highest of them, or higher;
 * - `more`: lower than that. Every paid quantity is above the free plan's, so it still reads as "more";
 * - `unranked`: no catalog to compare with (not loaded, failed, or no personal plan grants the limit).
 */
type LimitRank = 'unlimited' | 'maximum' | 'more' | 'unranked';

const getHighestPersonalPlanQuantity = (catalog: EntitlementCatalog | undefined, name: EntitlementName) => {
    const quantities = (catalog?.Plans ?? [])
        .filter((plan) => (LUMO_TIER_PLANS as readonly string[]).includes(plan.Name))
        .flatMap((plan) => plan.Entitlements.filter((entry) => entry.Name === name).map((entry) => entry.Quantity));
    return quantities.length > 0 ? Math.max(...quantities) : undefined;
};

const rankLimit = (quantity: number, highest: number | undefined): LimitRank => {
    if (quantity >= UNLIMITED_ENTITLEMENT_QUANTITY) {
        return 'unlimited';
    }
    if (highest === undefined) {
        return 'unranked';
    }
    return quantity >= highest ? 'maximum' : 'more';
};

/** The texts of a limit, by rank. `unlimited` falls back to `maximum` when the limit has no text of its own. */
type LimitTexts = Record<Exclude<LimitRank, 'unlimited'>, () => string> & { unlimited?: () => string };

const RANKED_LIMITS: { id: string; icon: IconName; names: EntitlementName[]; texts: LimitTexts }[] = [
    {
        id: 'usage',
        // Not Zap: that is Ultra's badge.
        icon: 'Gauge',
        names: [EntitlementName.LumoMaxModelDailyMessages],
        texts: {
            maximum: () => c('lumo_2026: feature').t`Maximum usage`,
            more: () => c('lumo_2026: feature').t`More usage`,
            // translator: "Max" is the name of Lumo's most capable model
            unranked: () => c('lumo_2026: feature').t`Daily messages with the Max model`,
        },
    },
    {
        id: 'images',
        icon: 'ImagePlus',
        names: [EntitlementName.LumoWeeklyImages],
        texts: {
            maximum: () => c('lumo_2026: feature').t`Maximum image generation`,
            more: () => c('lumo_2026: feature').t`More image generation`,
            unranked: () => c('lumo_2026: feature').t`Image generation`,
        },
    },
    {
        id: 'skills-projects',
        icon: 'WandSparkles',
        // One line for both: it takes the lower rank of the two.
        names: [EntitlementName.LumoMaxSkills, EntitlementName.LumoMaxProjects],
        texts: {
            unlimited: () => c('lumo_2026: feature').t`Unlimited Skills and Projects`,
            maximum: () => c('lumo_2026: feature').t`Maximum Skills and Projects`,
            more: () => c('lumo_2026: feature').t`More Skills and Projects`,
            unranked: () => c('lumo_2026: feature').t`Skills and Projects`,
        },
    },
    {
        id: 'schedules',
        icon: 'CalendarClock',
        names: [EntitlementName.LumoMaxSchedules],
        texts: {
            maximum: () => c('lumo_2026: feature').t`Maximum scheduled tasks`,
            more: () => c('lumo_2026: feature').t`More scheduled tasks`,
            unranked: () => c('lumo_2026: feature').t`Scheduled tasks`,
        },
    },
    {
        id: 'context',
        icon: 'FileText',
        names: [EntitlementName.LumoMaxContextTokens],
        texts: {
            // translator: the context window is how much text Lumo can take into account at once
            maximum: () => c('lumo_2026: feature').t`Maximum context window`,
            more: () => c('lumo_2026: feature').t`Larger context window`,
            unranked: () => c('lumo_2026: feature').t`Larger context window`,
        },
    },
];

const RANK_ORDER: LimitRank[] = ['unranked', 'more', 'maximum', 'unlimited'];

const lowestRank = (ranks: LimitRank[]) => {
    return ranks.reduce((lowest, rank) => (RANK_ORDER.indexOf(rank) < RANK_ORDER.indexOf(lowest) ? rank : lowest));
};

interface LumoIncludedFeaturesInput {
    /** The member's quantity of an entitlement; 0 when not granted. */
    quantityFor: (name: EntitlementName) => number;
    /** Ranks the limits against the personal Lumo plans. Without it, the limits are listed without a rank. */
    catalog: EntitlementCatalog | undefined;
}

/**
 * What the member's plan includes in Lumo, from their `lumo-*` entitlements, whatever the plan (a Lumo tier,
 * Visionary, a business seat). Limits are never given as numbers: they are ranked against the personal Lumo plans.
 */
export const getLumoIncludedFeatures = ({ quantityFor, catalog }: LumoIncludedFeaturesInput): LumoIncludedFeature[] => {
    const limits = RANKED_LIMITS.flatMap(({ id, icon, names, texts }) => {
        const quantities = names.map(quantityFor);
        if (quantities.some((quantity) => quantity <= 0)) {
            return [];
        }
        const rank = lowestRank(
            quantities.map((quantity, index) =>
                rankLimit(quantity, getHighestPersonalPlanQuantity(catalog, names[index]))
            )
        );
        const getText = rank === 'unlimited' ? (texts.unlimited ?? texts.maximum) : texts[rank];
        return [{ id, icon, text: getText() }];
    });

    const switches: LumoIncludedFeature[] = [];
    if (quantityFor(EntitlementName.LumoCode) > 0) {
        switches.push({ id: 'code', icon: 'Code', text: c('lumo_2026: feature').t`${LUMO_SHORT_APP_NAME} Code` });
    }
    if (quantityFor(EntitlementName.LumoApi) > 0) {
        switches.push({
            id: 'api',
            icon: 'SquareTerminal',
            text:
                quantityFor(EntitlementName.LumoCredits) > 0
                    ? c('lumo_2026: feature').t`API access, with included monthly credits`
                    : c('lumo_2026: feature').t`API access`,
        });
    }

    return [...limits, ...switches];
};
