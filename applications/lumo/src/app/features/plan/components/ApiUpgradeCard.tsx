import type { ReactNode } from 'react';

import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Card } from '@proton/atoms/Card/Card';
import { Loader } from '@proton/atoms/Loader/Loader';
import { PlansLoadError } from '@proton/lumo-plans/components/PlansLoadError';
import { getTierPurchaseAction } from '@proton/lumo-plans/components/utils';
import { useLumoPlanOptions } from '@proton/lumo-plans/useLumoPlanOptions';
import { useLumoPlanPurchase } from '@proton/lumo-plans/useLumoPlanPurchase';
import { getLumoTierFeatures } from '@proton/payments-hooks/features/lumo';
import { PLAN_NAMES, PLANS } from '@proton/payments/core/constants';
import { LUMO_MONTHLY_API_CREDIT } from '@proton/payments/core/plan/lumo-limits';
import { LUMO_SHORT_APP_NAME, LUMO_UPSELL_PATHS } from '@proton/shared/lib/constants';

import type { IconName } from '../../../components/LumoIcon/LumoIcon';
import { LumoIcon } from '../../../components/LumoIcon/LumoIcon';
import { useLumoUpsellModal } from '../../../upsells/providers/LumoUpsellModalProvider';

interface Props {
    /** Access message for users without an available upgrade. */
    fallback: ReactNode;
}

/** The Lumo plan with API access. */
const tier = PLANS.LUMO_ULTRA;

const feature = LUMO_UPSELL_PATHS.API_KEYS;

/** The plan features the offer repeats after the API ones, with their icons. */
const PLAN_FEATURE_ICONS: Record<string, IconName> = {
    'lumo-code': 'CodeXml',
    'lumo-five-times-plus-usage': 'Zap',
};

/** Loads the price, then offers the plan with API access, or shows `fallback` when it can't be bought in any cycle. */
const PricedApiUpgradeCard = ({ fallback }: Props) => {
    const purchase = useLumoPlanPurchase();
    const { openUpgrade, openPurchaseWelcome } = useLumoUpsellModal();
    if (purchase.hasError) {
        return <PlansLoadError onRetry={purchase.retry} className="items-start" />;
    }
    if (purchase.isLoading) {
        return <Loader />;
    }
    const cycle = purchase.getUpgradeCycle(tier);
    if (!cycle) {
        return fallback;
    }

    const planName = purchase.getPlan(tier)?.Title ?? PLAN_NAMES[tier];
    const { credits } = LUMO_MONTHLY_API_CREDIT[tier];
    // translator: Heading of the API access upgrade offer. ${planName} is the name of the plan with API access.
    const title = c('collider_2025:Title').t`Upgrade to ${planName} for API access`;
    const buyAction = getTierPurchaseAction(purchase, tier, cycle, { feature, onFirstPurchase: openPurchaseWelcome });
    const planFeatures = getLumoTierFeatures(tier).filter(({ id }) => id in PLAN_FEATURE_ICONS);

    return (
        <Card
            as="section"
            background={false}
            className="flex flex-column gap-4 w-full max-w-custom mx-auto my-auto p-6 border lumo-border radius-16 lumo-bg-panel-elevated"
            style={{ '--max-w-custom': '40rem' }}
        >
            <div className="flex items-center gap-3">
                <span className="inline-flex shrink-0 p-2.5 radius-12 lumo-bg-control-fill-mid">
                    <LumoIcon name="CodeXml" size={20} aria-hidden="true" />
                </span>
                <h2 className="m-0 lumo-title-small">{title}</h2>
            </div>
            <p className="m-0 lumo-body-medium lumo-color-glyph-mid">
                {
                    // translator: ${LUMO_SHORT_APP_NAME} is the product name.
                    c('collider_2025:Description')
                        .t`Create API keys and call ${LUMO_SHORT_APP_NAME} from your own code and tools.`
                }
            </p>
            <ul className="unstyled flex flex-column gap-2 m-0 lumo-body-medium">
                <li className="flex items-center gap-2">
                    <LumoIcon name="KeyRound" aria-hidden="true" className="shrink-0 lumo-color-glyph-mid" />
                    {
                        // translator: ${credits} is the number of API credits included in the plan every month, such as 50.
                        c('collider_2025:Description').ngettext(
                            msgid`${credits} API credit a month`,
                            `${credits} API credits a month`,
                            credits
                        )
                    }
                </li>
                <li className="flex items-center gap-2">
                    <LumoIcon name="Wallet" aria-hidden="true" className="shrink-0 lumo-color-glyph-mid" />
                    {c('collider_2025:Description').t`Pay-as-you-go API usage after that`}
                </li>
                {planFeatures.map(({ id, text }) => (
                    <li key={id} className="flex items-center gap-2">
                        <LumoIcon
                            name={PLAN_FEATURE_ICONS[id]}
                            aria-hidden="true"
                            className="shrink-0 lumo-color-glyph-mid"
                        />
                        {text}
                    </li>
                ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2 mt-5">
                <Button
                    color="norm"
                    loading={purchase.checkoutLoading}
                    disabled={buyAction.disabled}
                    onClick={buyAction.onClick}
                >
                    {buyAction.label}
                </Button>
                <Button shape="ghost" onClick={() => openUpgrade(feature)}>
                    {c('collider_2025:Action').t`Compare all plans`}
                </Button>
            </div>
        </Card>
    );
};

/** Sells the plan with API access on the API page, or shows `fallback` when the user can't buy it. */
export const ApiUpgradeCard = ({ fallback }: Props) => {
    // Checked before the card loads prices, so users who can't buy the plan don't wait for them.
    const { isLoading, showPlanCards, planTable, currentPlan } = useLumoPlanOptions();
    if (isLoading) {
        return <Loader />;
    }
    if (!showPlanCards || !planTable.includes(tier) || currentPlan === tier) {
        return fallback;
    }

    return <PricedApiUpgradeCard fallback={fallback} />;
};
