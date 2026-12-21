import type { ReactNode } from 'react';

import { c, msgid } from 'ttag';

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
    MAIL_SHORT_APP_NAME,
    TRANSLATE_APP_NAME,
    VPN_SHORT_APP_NAME,
} from '@proton/shared/lib/constants';
import { getPremiumPasswordManagerText } from '@proton/shared/lib/helpers/checkout';
import humanSize from '@proton/shared/lib/helpers/humanSize';
import { getPremium } from '@proton/shared/lib/helpers/premium';
import { getPlanOrAppNameText } from '@proton/shared/lib/i18n/ttag';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import { TIER_LIMITS } from '../lib/tiers';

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

const getTranslateFeature = (): Feature => ({
    id: 'translate-paid',
    // translator: ${TRANSLATE_APP_NAME} is "Proton Translate"
    text: c('Info').t`All paid ${TRANSLATE_APP_NAME} features`,
});

/** What a free account may translate, from the limits the interface applies. */
const getFreeFeatures = (): Feature[] => {
    const { maxTextLength, monthlyTranslations, monthlyImages, monthlyDocuments } = TIER_LIMITS.registered;
    const characters = maxTextLength.toLocaleString();
    const features: Feature[] = [
        // translator: ${characters} is a number, such as 5,000
        { id: 'length', text: c('Info').t`Up to ${characters} characters per translation` },
    ];
    if (monthlyTranslations) {
        features.push({
            id: 'translations',
            text: c('Info').ngettext(
                msgid`${monthlyTranslations} translation a month`,
                `${monthlyTranslations} translations a month`,
                monthlyTranslations
            ),
        });
    }
    if (monthlyImages) {
        features.push({
            id: 'images',
            text: c('Info').ngettext(
                msgid`${monthlyImages} image a month`,
                `${monthlyImages} images a month`,
                monthlyImages
            ),
        });
    }
    if (monthlyDocuments) {
        features.push({
            id: 'documents',
            text: c('Info').ngettext(
                msgid`${monthlyDocuments} document a month`,
                `${monthlyDocuments} documents a month`,
                monthlyDocuments
            ),
        });
    }
    if (TIER_LIMITS.registered.canUseVoice) {
        features.push({ id: 'voice', text: c('Info').t`Voice input` });
    }
    return features;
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
        getTranslateFeature(),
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
 * offered, plainly, so the paid plans lead. Each paid plan says first that it unlocks Translate's paid features, then
 * lists its own.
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
                        features={[getTranslateFeature(), ...getLumoTierAllFeatures(name)]}
                        variant={variant}
                        price={price}
                        action={action}
                    />
                );
            }
            const details =
                name === PLANS.LUMO_BUSINESS
                    ? { features: [getTranslateFeature(), ...getLumoProfessional2026Features()] }
                    : getBundleDetails(plan);
            return (
                <PlanTierCard key={name} title={title} {...details} variant={variant} price={price} action={action} />
            );
        })}
        {onChooseFree && (
            <PlanTierCard
                // translator: Short description of a free Proton account, on its plan card
                description={c('Info').t`Get started for free`}
                features={getFreeFeatures()}
                variant="default"
                price={{ amount: 0, cycle, currency }}
                action={{ label: c('Action').t`Start for free`, onClick: onChooseFree, disabled }}
            />
        )}
    </div>
);
