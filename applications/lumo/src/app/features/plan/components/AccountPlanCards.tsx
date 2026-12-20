import type { ReactNode } from 'react';

import { clsx } from 'clsx';
import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import { Card } from '@proton/atoms/Card/Card';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import type { PlanTierCardProps } from '@proton/lumo-plans/components/PlanTierCard';
import { PlanTierCard } from '@proton/lumo-plans/components/PlanTierCard';
import { PlansLoadError } from '@proton/lumo-plans/components/PlansLoadError';
import {
    formatLumoPrice,
    getLumoPlanDetails,
    getLumoSavingsLabel,
    getTierCardVariant,
    getTierPurchaseAction,
} from '@proton/lumo-plans/components/utils';
import { getTierCardPrice, getYearlySwitchSavings } from '@proton/lumo-plans/lumoPricing';
import type { AccountPlanCardsLayout, LumoSubscription } from '@proton/lumo-plans/lumoSubscription';
import {
    canSwitchToYearly,
    getAccountPlanCardsLayout,
    isYearlySwitchScheduled,
} from '@proton/lumo-plans/lumoSubscription';
import { useLumoPlanOptions } from '@proton/lumo-plans/useLumoPlanOptions';
import { useLumoPlanPurchase } from '@proton/lumo-plans/useLumoPlanPurchase';
import { CYCLE } from '@proton/payments/core/constants';
import { subscriptionExpires } from '@proton/payments/core/subscription/helpers';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { LUMO_UPSELL_PATHS } from '@proton/shared/lib/constants';
import { formatIntlDate } from '@proton/shared/lib/date/formatIntlDate';
import { dateLocale } from '@proton/shared/lib/i18n';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';

import { LumoIcon } from '../../../components/LumoIcon/LumoIcon';
import { useLumoUpsellModal } from '../../../upsells/providers/LumoUpsellModalProvider';
import { BusinessPlanCard } from './BusinessPlanCard';

import './AccountPlanCards.scss';

const feature = LUMO_UPSELL_PATHS.SETTINGS_MODAL_PLAN;

interface ManageSubscriptionProps {
    /** Uses an outline for a standalone management action. Defaults to a ghost button. */
    outlined?: boolean;
}

const ManageSubscription = ({ outlined = false }: ManageSubscriptionProps) => (
    <ButtonLike
        as={SettingsLink}
        path="/dashboard#your-subscriptions"
        target="_blank"
        rel="noopener noreferrer"
        shape={outlined ? 'outline' : 'ghost'}
        className="inline-flex items-center gap-2"
    >
        <LumoIcon name="ExternalLink" size={16} aria-hidden="true" />
        {c('collider_2025:Action').t`Manage subscription`}
    </ButtonLike>
);

interface SubscriptionCardProps {
    /** Display name of the active subscription or the plan that includes Lumo. */
    title: string;
    /** Billing cadence and price or store, or a short description of who manages the plan. */
    summary: string;
    /** Renewal details or instructions for managing the subscription. */
    description?: string;
    /** Shows the link to manage the subscription in Proton Account. */
    canManage?: boolean;
}

const SubscriptionCard = ({ title, summary, description, canManage }: SubscriptionCardProps) => (
    <section className="flex flex-column flex-nowrap shrink-0 gap-2">
        <h2 className="m-0 lumo-title-small">{c('collider_2025:Title').t`Subscription`}</h2>
        <Card
            background={false}
            padded={false}
            className="flex flex-column flex-nowrap items-start gap-2 p-5 lumo-border-mid radius-16 lumo-bg-panel"
        >
            <h3 className="m-0 lumo-title-medium lumo-color-glyph-brand-text">{title}</h3>
            <p className="m-0 lumo-body-medium">{summary}</p>
            {description && <p className="m-0 lumo-body-medium lumo-color-glyph-mid">{description}</p>}
            {canManage && <ManageSubscription outlined />}
        </Card>
    </section>
);

const getRenewalMessage = (renews: boolean, date: string) => {
    if (renews) {
        // translator: ${date} is the date when the subscription renews.
        return c('collider_2025:Info').t`Renews automatically on ${date}.`;
    }
    // translator: ${date} is the date when the subscription ends.
    return c('collider_2025:Info').t`Ends on ${date}.`;
};

const getCadenceLabel = (cycle: number) => {
    if (cycle === CYCLE.MONTHLY) {
        return c('collider_2025:Label').t`Monthly`;
    }
    if (cycle === CYCLE.YEARLY) {
        return c('collider_2025:Label').t`Yearly`;
    }
    // translator: Billing cadence. ${cycle} is the number of months between charges, for example 24.
    return c('collider_2025:Label').ngettext(msgid`Every ${cycle} month`, `Every ${cycle} months`, cycle);
};

interface SubscriptionSummaryProps {
    /** Current paid tier and subscription record used for billing and renewal details. */
    current: LumoSubscription;
}

const SubscriptionSummary = ({ current }: SubscriptionSummaryProps) => {
    const { subscription, tier } = current;
    const { title } = getLumoPlanDetails(tier);
    const cadence = getCadenceLabel(subscription.Cycle);
    const price = formatLumoPrice(subscription.Currency, subscription.Amount);
    const renews = subscription.Renew === Renew.Enabled;
    const timestamp = renews ? subscription.PeriodEnd : subscriptionExpires(subscription).expirationDate;
    const date = timestamp
        ? formatIntlDate(new Date(timestamp * 1000), { dateStyle: 'long' }, dateLocale.code)
        : undefined;
    // translator: ${cadence} is the billing frequency and ${price} is the price with its currency.
    const billingSummary = c('collider_2025:Info').t`${cadence} · ${price}`;
    return (
        <SubscriptionCard
            title={title}
            summary={billingSummary}
            description={date ? getRenewalMessage(renews, date) : undefined}
            canManage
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
    const canSwitchYearly = Boolean(
        current && canSwitchToYearly(current) && purchase.canBuy(current.tier, CYCLE.YEARLY)
    );
    const purchaseOptions = { feature, onFirstPurchase: openPurchaseWelcome };
    // Upgrade cards are priced the way the subscriber pays now; Free users see monthly prices.
    const settingsCycle = current && current.subscription.Cycle !== CYCLE.MONTHLY ? CYCLE.YEARLY : CYCLE.MONTHLY;

    /** Under the current plan's price: what changes at the next renewal. */
    const currentPlanNote = yearlyScheduled ? c('collider_2025:Label').t`Yearly from your next renewal` : undefined;

    /** "Switch to yearly" with what it saves (Figma: Change tier / A4, B1). */
    const getYearlySwitchAction = (currentPlan: LumoSubscription): PlanTierCardProps['action'] => {
        if (!canSwitchYearly) {
            return;
        }
        const savings = getYearlySwitchSavings(currentPlan, purchase.getPlan(currentPlan.tier));
        return {
            ...getTierPurchaseAction(purchase, currentPlan.tier, CYCLE.YEARLY, purchaseOptions),
            label: c('collider_2025:Action').t`Switch to yearly`,
            badge: savings ? getLumoSavingsLabel(savings) : undefined,
            primary: true,
        };
    };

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
                        ? getYearlySwitchAction(currentPlan)
                        : getTierPurchaseAction(purchase, tier, cardCycle, purchaseOptions)
                }
            />
        );
    };

    return (
        <section className="flex flex-column flex-nowrap shrink-0 gap-2 min-w-0">
            <h2 className="m-0 lumo-title-small">
                {layout.showsCurrentPlan
                    ? c('collider_2025:Title').t`Your plan`
                    : c('collider_2025:Title').t`Upgrade your plan`}
            </h2>
            {layout.tiles.length === 0 && !layout.showsBusiness && (
                // eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- Announces plan availability.
                <p className="m-0 lumo-body-medium lumo-color-glyph-mid" role="status">
                    {c('collider_2025:Error').t`Paid plans are currently unavailable.`}
                </p>
            )}
            <div
                className={clsx(
                    'lumo-account-plan-cards__grid',
                    recommended && layout.tiles.includes(recommended) ? 'mt-3' : undefined
                )}
            >
                {layout.tiles.map(renderCard)}
                {layout.showsBusiness && <BusinessPlanCard />}
            </div>
            <div className="flex flex-wrap items-center gap-2">
                {purchase.upgrades.length > 0 && (
                    <Button shape="solid" color="weak" onClick={() => openUpgrade(feature)}>
                        {c('collider_2025:Action').t`Compare all plans`}
                    </Button>
                )}
                {current && <ManageSubscription />}
            </div>
        </section>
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
