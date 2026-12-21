import { c } from 'ttag';

import { getLumoFree2026Features, getLumoTierAllFeatures } from '@proton/payments-hooks/features/lumo';
import { CYCLE, PLAN_NAMES, PLANS } from '@proton/payments/core/constants';
import { getCurrencyFormattingConfig } from '@proton/payments/core/currencies';
import type { Currency } from '@proton/payments/core/interface';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { localeCode } from '@proton/shared/lib/i18n';
import { getIntlLocale } from '@proton/shared/lib/i18n/helper';

import type { BillingCycle } from '../lumoPricing';
import { getYearlySwitchSavings } from '../lumoPricing';
import { canSwitchToYearly } from '../lumoSubscription';
import type { LumoPlanPurchase, PurchaseOptions } from '../useLumoPlanPurchase';
import type { PlanTierCardProps } from './PlanTierCard';

const LUMO_TIER_DESCRIPTIONS: Record<LumoTierPlan, () => string> = {
    [PLANS.LUMO_BASIC]: () => c('lumo_2026: Info').t`For everyday chats`,
    [PLANS.LUMO]: () => c('lumo_2026: Info').t`For getting more done`,
    [PLANS.LUMO_ULTRA]: () => c('lumo_2026: Info').t`For coding and building`,
};

export const getLumoPlanDetails = (tier?: LumoTierPlan, title?: string) => {
    if (!tier) {
        return {
            title: title ?? c('collider_2025:Title').t`Free`,
            // translator: Short description of the Free plan. ${LUMO_SHORT_APP_NAME} is the product name.
            description: c('collider_2025:Description').t`Try ${LUMO_SHORT_APP_NAME}`,
            features: getLumoFree2026Features(),
        };
    }

    return {
        title: title ?? PLAN_NAMES[tier],
        description: LUMO_TIER_DESCRIPTIONS[tier](),
        features: getLumoTierAllFeatures(tier),
    };
};

export const formatLumoPrice = (currency: Currency, amount: number) => {
    const { divisor, decimalPoints } = getCurrencyFormattingConfig(currency);
    const value = amount / divisor;
    return new Intl.NumberFormat([getIntlLocale(localeCode), 'en-US'], {
        style: 'currency',
        currency,
        minimumFractionDigits: Number.isInteger(value) ? 0 : decimalPoints,
        maximumFractionDigits: decimalPoints,
    }).format(value);
};

export const getLumoSavingsLabel = (discount: number) => {
    const percentage = new Intl.NumberFormat([getIntlLocale(localeCode), 'en-US'], { style: 'percent' }).format(
        discount / 100
    );
    // translator: Savings badge. ${percentage} is a localized percentage such as 20%.
    return c('collider_2025:Label').t`Save ${percentage}`;
};

/** Purchase buttons name the plan without "Lumo", such as "Upgrade to Plus". Whole messages, so each translates on its own. */
const LUMO_TIER_PURCHASE_LABELS: Record<LumoTierPlan, { get: () => string; upgrade: () => string }> = {
    [PLANS.LUMO_BASIC]: {
        // translator: Basic is the Lumo Basic plan. Do not translate.
        get: () => c('collider_2025:Action').t`Get Basic`,
        // translator: Basic is the Lumo Basic plan. Do not translate.
        upgrade: () => c('collider_2025:Action').t`Upgrade to Basic`,
    },
    [PLANS.LUMO]: {
        // translator: Plus is the Lumo Plus plan. Do not translate.
        get: () => c('collider_2025:Action').t`Get Plus`,
        // translator: Plus is the Lumo Plus plan. Do not translate.
        upgrade: () => c('collider_2025:Action').t`Upgrade to Plus`,
    },
    [PLANS.LUMO_ULTRA]: {
        // translator: Ultra is the Lumo Ultra plan. Do not translate.
        get: () => c('collider_2025:Action').t`Get Ultra`,
        // translator: Ultra is the Lumo Ultra plan. Do not translate.
        upgrade: () => c('collider_2025:Action').t`Upgrade to Ultra`,
    },
};

/** "Upgrade to Plus" for subscribers, "Get Plus" for users without a Lumo plan. */
const getLumoTierPurchaseLabel = (tier: LumoTierPlan, isUpgrade: boolean) => {
    const labels = LUMO_TIER_PURCHASE_LABELS[tier];
    return isUpgrade ? labels.upgrade() : labels.get();
};

/** "Current plan" on the user's plan, "Recommended" on the highlighted plan. */
export const getTierCardVariant = (
    tier: LumoTierPlan | undefined,
    isCurrent: boolean,
    recommended: LumoTierPlan | undefined
): PlanTierCardProps['variant'] => {
    if (isCurrent) {
        return 'current';
    }
    return tier && tier === recommended ? 'recommended' : 'default';
};

/** The "Get" or "Upgrade to" button of a plan on sale, disabled while it can't be bought or a checkout is open. */
export const getTierPurchaseAction = (
    purchase: LumoPlanPurchase,
    tier: LumoTierPlan,
    cycle: BillingCycle,
    options: PurchaseOptions
): NonNullable<PlanTierCardProps['action']> => ({
    label: getLumoTierPurchaseLabel(tier, Boolean(purchase.current)),
    disabled: purchase.checkoutLoading || !purchase.canBuy(tier, cycle),
    onClick: () => purchase.openCheckout(tier, cycle, options),
});

/**
 * "Switch to yearly", with what it saves, on a monthly subscriber's own plan (Figma: Change tier / A4, B1). None when
 * the subscription can't switch, such as one bought in an app store.
 */
export const getYearlySwitchAction = (
    purchase: LumoPlanPurchase,
    options: PurchaseOptions
): PlanTierCardProps['action'] => {
    const { current } = purchase;
    if (!current || !canSwitchToYearly(current) || !purchase.canBuy(current.tier, CYCLE.YEARLY)) {
        return;
    }
    const savings = getYearlySwitchSavings(current, purchase.getPlan(current.tier));
    return {
        ...getTierPurchaseAction(purchase, current.tier, CYCLE.YEARLY, options),
        label: c('collider_2025:Action').t`Switch to yearly`,
        badge: savings ? getLumoSavingsLabel(savings) : undefined,
        primary: true,
    };
};
