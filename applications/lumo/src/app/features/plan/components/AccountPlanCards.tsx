import type { ReactNode } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import { PlanTierCard } from '@proton/lumo-plans/components/PlanTierCard';
import { PlansLoadError } from '@proton/lumo-plans/components/PlansLoadError';
import {
    getLumoPlanDetails,
    getTierCardVariant,
    getTierPurchaseAction,
    getYearlySwitchAction,
} from '@proton/lumo-plans/components/utils';
import { getTierCardPrice } from '@proton/lumo-plans/lumoPricing';
import type { AccountPlanCardsLayout, LumoSubscription } from '@proton/lumo-plans/lumoSubscription';
import { getAccountPlanCardsLayout, isYearlySwitchScheduled } from '@proton/lumo-plans/lumoSubscription';
import { useLumoPlanOptions } from '@proton/lumo-plans/useLumoPlanOptions';
import { useLumoPlanPurchase } from '@proton/lumo-plans/useLumoPlanPurchase';
import { CYCLE } from '@proton/payments/core/constants';
import { subscriptionExpires } from '@proton/payments/core/subscription/helpers';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { LUMO_SHORT_APP_NAME, LUMO_UPSELL_PATHS } from '@proton/shared/lib/constants';
import { formatIntlDate } from '@proton/shared/lib/date/formatIntlDate';
import { dateLocale } from '@proton/shared/lib/i18n';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';

import { LumoIcon } from '../../../components/LumoIcon/LumoIcon';
import { useLumoUpsellModal } from '../../../upsells/providers/LumoUpsellModalProvider';
import { BusinessPlanCard } from './BusinessPlanCard';
import { LumoIncludedPlanCard } from './LumoIncludedPlanCard';

import './AccountPlanCards.scss';

const feature = LUMO_UPSELL_PATHS.SETTINGS_MODAL_PLAN;

const ManageSubscription = ({ size }: { size?: 'small' }) => (
    <ButtonLike
        as={SettingsLink}
        path="/dashboard#your-subscriptions"
        target="_blank"
        rel="noopener noreferrer"
        shape="ghost"
        size={size}
        className="inline-flex items-center gap-2"
    >
        <LumoIcon name="ExternalLink" size={16} aria-hidden="true" />
        {c('collider_2025:Action').t`Manage subscription`}
    </ButtonLike>
);

const getRenewalMessage = (renews: boolean, date: string) => {
    if (renews) {
        // translator: ${date} is the date when the subscription renews.
        return c('collider_2025:Info').t`Renews automatically on ${date}.`;
    }
    // translator: ${date} is the date when the subscription ends.
    return c('collider_2025:Info').t`Ends on ${date}.`;
};

interface SubscriptionSummaryProps {
    /** Current paid tier and subscription record used for the renewal date. */
    current: LumoSubscription;
}

/** The subscriber's plan and what it includes, without its price: managing billing happens in Proton Account. */
const SubscriptionSummary = ({ current }: SubscriptionSummaryProps) => {
    const { subscription, tier } = current;
    const { title, description } = getLumoPlanDetails(tier);
    const renews = subscription.Renew === Renew.Enabled;
    const timestamp = renews ? subscription.PeriodEnd : subscriptionExpires(subscription).expirationDate;
    const date = timestamp
        ? formatIntlDate(new Date(timestamp * 1000), { dateStyle: 'long' }, dateLocale.code)
        : undefined;
    return (
        <LumoIncludedPlanCard
            title={title}
            description={description}
            note={date ? getRenewalMessage(renews, date) : undefined}
            action={<ManageSubscription size="small" />}
            tier={tier}
        />
    );
};

interface PricedPlanCardsProps {
    layout: Exclude<AccountPlanCardsLayout, { type: 'summary' }>;
    /** Shown while the prices load. */
    loading: ReactNode;
}

/** Loads the prices, then shows the layout's plan cards with their purchase or yearly-switch actions. */
const PricedPlanCards = ({ layout, loading }: PricedPlanCardsProps) => {
    const { recommended } = useLumoPlanOptions();
    const purchase = useLumoPlanPurchase();
    const { openUpgrade, openPurchaseWelcome } = useLumoUpsellModal();
    const { current } = purchase;

    if (purchase.hasError) {
        return (
            <div className="flex flex-column items-start gap-3">
                {current && <SubscriptionSummary current={current} />}
                <PlansLoadError onRetry={purchase.retry} className="items-start" />
            </div>
        );
    }
    if (purchase.isLoading) {
        return loading;
    }

    const yearlyScheduled = Boolean(current && isYearlySwitchScheduled(current));
    const purchaseOptions = { feature, onFirstPurchase: openPurchaseWelcome };
    // Upgrade cards are priced the way the subscriber pays now; Free users see monthly prices.
    const settingsCycle = current && current.subscription.Cycle !== CYCLE.MONTHLY ? CYCLE.YEARLY : CYCLE.MONTHLY;

    /** Under the current plan's price: what changes at the next renewal. */
    const currentPlanNote = yearlyScheduled ? c('collider_2025:Label').t`Yearly from your next renewal` : undefined;

    const renderCard = (tier: LumoTierPlan) => {
        const cardCycle = purchase.canBuy(tier, settingsCycle)
            ? settingsCycle
            : (purchase.getUpgradeCycle(tier) ?? settingsCycle);
        const currentPlan = tier === current?.tier ? current : undefined;
        const price = getTierCardPrice({
            tier,
            plan: purchase.canBuy(tier, cardCycle) ? purchase.getPlan(tier) : undefined,
            current,
            cycle: cardCycle,
            currency: purchase.currency,
        });

        return (
            <PlanTierCard
                key={tier}
                tier={tier}
                title={purchase.getPlan(tier)?.Title}
                variant={getTierCardVariant(tier, Boolean(currentPlan), recommended)}
                price={price}
                note={currentPlan ? currentPlanNote : undefined}
                action={
                    currentPlan
                        ? getYearlySwitchAction(purchase, purchaseOptions)
                        : getTierPurchaseAction(purchase, tier, cardCycle, purchaseOptions)
                }
            />
        );
    };

    const getHeading = () => {
        if (layout.showsCurrentPlan) {
            return c('collider_2025:Title').t`Your plan`;
        }
        // Ultra is the top personal plan: the business plans are another kind of plan, not an upgrade.
        if (layout.tiles.length === 0 && layout.showsBusiness) {
            // translator: heading above the card offering Lumo's business plans to subscribers of the top personal plan
            return c('lumo_2026: Title').t`Using ${LUMO_SHORT_APP_NAME} for work?`;
        }
        return c('collider_2025:Title').t`Upgrade your plan`;
    };
    // A single card takes the whole row instead of half of it.
    const isSingleCard = layout.tiles.length + Number(layout.showsBusiness) === 1;
    // Without a current plan card, the subscription card says what the plan includes and how to manage it.
    const summarized = layout.showsCurrentPlan ? undefined : current;

    return (
        <div className="flex flex-column flex-nowrap shrink-0 gap-6 min-w-0">
            {summarized && <SubscriptionSummary current={summarized} />}
            <section className="flex flex-column flex-nowrap shrink-0 gap-2 min-w-0">
                <h2 className="m-0 lumo-title-small">{getHeading()}</h2>
                {layout.tiles.length === 0 && !layout.showsBusiness && (
                    // eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- Announces plan availability.
                    <p className="m-0 lumo-body-medium lumo-color-glyph-mid" role="status">
                        {c('collider_2025:Error').t`Paid plans are currently unavailable.`}
                    </p>
                )}
                <div
                    className={clsx(
                        'lumo-account-plan-cards__grid',
                        isSingleCard && 'lumo-account-plan-cards__grid--single',
                        recommended && layout.tiles.includes(recommended) ? 'mt-3' : undefined
                    )}
                >
                    {layout.tiles.map(renderCard)}
                    {layout.showsBusiness && <BusinessPlanCard wide={isSingleCard} />}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {purchase.upgrades.length > 0 && (
                        <Button shape="solid" color="weak" onClick={() => openUpgrade(feature)}>
                            {c('collider_2025:Action').t`Compare all plans`}
                        </Button>
                    )}
                    {current && !summarized && <ManageSubscription />}
                </div>
            </section>
        </div>
    );
};

interface AccountPlanCardsProps {
    /** The user's Lumo tier subscription, if any. */
    current?: LumoSubscription;
    /** Shown while the plans on sale and their prices load. */
    loading: ReactNode;
}

/** The Settings subscription panel for the Lumo 2026 plans (Figma, Payments page: Account frames). */
export const AccountPlanCards = ({ current, loading }: AccountPlanCardsProps) => {
    const { isLoading, settingsCards } = useLumoPlanOptions();
    if (isLoading) {
        return loading;
    }

    // Decide before loading prices: the summary has nothing to buy.
    const layout = getAccountPlanCardsLayout(current, settingsCards);
    if (layout.type === 'summary') {
        return current ? <SubscriptionSummary current={current} /> : null;
    }

    return <PricedPlanCards layout={layout} loading={loading} />;
};
