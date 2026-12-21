import type { ReactNode } from 'react';

import { c } from 'ttag';

import { PlanTierCard } from '@proton/lumo-plans/components/PlanTierCard';
import type { BillingCycle, TierCardPrice } from '@proton/lumo-plans/lumoPricing';
import { getYearlySavings } from '@proton/lumo-plans/lumoPricing';
import { getLumoProfessional2026Features, getLumoTierAllFeatures } from '@proton/payments-hooks/features/lumo';
import { CYCLE, PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import type { Currency } from '@proton/payments/core/interface';
import { isLumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import {
    BRAND_NAME,
    CALENDAR_SHORT_APP_NAME,
    DRIVE_SHORT_APP_NAME,
    LUMO_APP_NAME,
    MAIL_SHORT_APP_NAME,
    VPN_SHORT_APP_NAME,
} from '@proton/shared/lib/constants';
import { getPremiumPasswordManagerText } from '@proton/shared/lib/helpers/checkout';
import humanSize from '@proton/shared/lib/helpers/humanSize';
import { getPremium } from '@proton/shared/lib/helpers/premium';
import { getPlanOrAppNameText } from '@proton/shared/lib/i18n/ttag';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import { PLAN_PAIRS } from '../lib/planPairs';
import type { TranslateTier } from '../lib/tiers';

import './PlanCards.scss';

type Feature = { id: string; text: ReactNode };

export interface PlanOffer {
    name: PLANS;
    /** The plan as sold, with its prices. Absent while loading or when it couldn't be loaded: the card has no price. */
    plan?: Plan;
}

interface Props {
    offers: readonly PlanOffer[];
    /** The billing cycle the prices are shown for, and the plan is bought with. */
    cycle: BillingCycle;
    /** For the free account, and the plans whose prices couldn't be loaded. */
    currency: Currency;
    /** Highlights this plan, and fills its button. */
    recommended?: PLANS;
    onChoose: (name: PLANS, cycle: BillingCycle) => void;
    /** Shows the free account last, with this action. */
    onChooseFree?: () => void;
    /** Disables the actions, such as while a checkout opens. */
    disabled?: boolean;
}

/** The tier a plan gives: a plan with the Lumo API, any other paid plan. */
const getPlanTier = (name: PLANS): TranslateTier => (PLAN_PAIRS.api.includes(name) ? 'api' : 'paid');

/**
 * What a tier may translate, said generally rather than with its limits, in the same order on every card so they
 * compare. A plan with the Lumo API has no monthly allowance: its credits pay.
 */
const getTranslateFeatures = (tier: TranslateTier): Feature[] => {
    const voice = { id: 'voice', text: c('Info').t`Voice input` };
    if (tier === 'registered') {
        return [{ id: 'translate', text: c('Info').t`Translate text, images and documents` }, voice];
    }
    const careful = { id: 'careful', text: c('Info').t`Careful translations` };
    if (tier === 'api') {
        return [
            { id: 'length', text: c('Info').t`The longest texts` },
            // translator: ${LUMO_APP_NAME} is "Lumo"
            { id: 'usage', text: c('Info').t`Translations paid with ${LUMO_APP_NAME} API credits` },
            voice,
            careful,
        ];
    }
    return [
        { id: 'length', text: c('Info').t`Longer texts and more translations` },
        { id: 'usage', text: c('Info').t`More images and documents` },
        voice,
        careful,
    ];
};

const getStorageFeature = (bytes: number): Feature => {
    const storage = humanSize({ bytes, fraction: 0 });
    // translator: ${storage} is a size, such as 500 GB
    return { id: 'storage', text: c('Info').t`${storage} storage` };
};

/** Proton Unlimited isn't a Lumo plan: its own description and the services it includes. */
const getBundleDetails = (plan: Plan | undefined) => ({
    // translator: ${BRAND_NAME} is "Proton"
    description: c('Info').t`All premium ${BRAND_NAME} apps`,
    features: [
        ...getTranslateFeatures('paid'),
        ...(plan?.MaxSpace ? [getStorageFeature(plan.MaxSpace)] : []),
        { id: 'mail', text: getPremium(MAIL_SHORT_APP_NAME, CALENDAR_SHORT_APP_NAME) },
        { id: 'drive', text: getPremium(DRIVE_SHORT_APP_NAME) },
        { id: 'vpn', text: getPremium(VPN_SHORT_APP_NAME) },
        { id: 'pass', text: getPremiumPasswordManagerText() },
    ],
});

/** A plan's price for `cycle`; yearly, with what it saves over paying monthly. */
const getPlanPrice = (plan: Plan | undefined, cycle: BillingCycle, currency: Currency): TierCardPrice => {
    const monthlyAmount = plan?.Pricing[CYCLE.MONTHLY];
    const percent = cycle === CYCLE.YEARLY ? getYearlySavings(monthlyAmount, plan?.Pricing[CYCLE.YEARLY]) : undefined;
    return {
        amount: plan?.Pricing[cycle],
        cycle,
        currency: plan?.Currency ?? currency,
        savings: percent && monthlyAmount !== undefined ? { percent, monthlyAmount } : undefined,
    };
};

/**
 * Plans side by side, on Lumo's plan cards: the paid plans, the recommended one highlighted, then the free account when
 * offered, plainly, so the paid plans lead. Each card lists what it may translate first, the same rows
 * on each so they compare, then the plan's own features.
 */
export const PlanCards = ({
    offers,
    cycle,
    currency,
    recommended,
    onChoose,
    onChooseFree,
    disabled = false,
}: Props) => (
    <div className="translate-plan-cards">
        {offers.map(({ name, plan }) => {
            const title = plan?.Title || PLAN_NAMES[name];
            const action = {
                label: getPlanOrAppNameText(title),
                onClick: () => onChoose(name, cycle),
                disabled,
            };
            const price = getPlanPrice(plan, cycle, currency);
            const variant = name === recommended ? 'recommended' : 'default';
            if (isLumoTierPlan(name)) {
                return (
                    <PlanTierCard
                        key={name}
                        tier={name}
                        title={title}
                        features={[...getTranslateFeatures(getPlanTier(name)), ...getLumoTierAllFeatures(name)]}
                        variant={variant}
                        price={price}
                        action={action}
                    />
                );
            }
            const details =
                name === PLANS.LUMO_BUSINESS
                    ? { features: [...getTranslateFeatures('api'), ...getLumoProfessional2026Features()] }
                    : getBundleDetails(plan);
            return (
                <PlanTierCard key={name} title={title} {...details} variant={variant} price={price} action={action} />
            );
        })}
        {onChooseFree && (
            <PlanTierCard
                // translator: Short description of a free Proton account, on its plan card
                description={c('Info').t`Get started for free`}
                features={getTranslateFeatures('registered')}
                variant="default"
                price={{ amount: 0, cycle, currency }}
                action={{ label: c('Action').t`Start for free`, onClick: onChooseFree, disabled }}
            />
        )}
    </div>
);
