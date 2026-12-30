import { useState } from 'react';

import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import { CYCLE } from '@proton/payments/core/constants';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import type { UPSELL_FEATURE } from '@proton/shared/lib/constants';

import type { BillingCycle } from '../lumoPricing';
import { getTierCardPrice, getYearlySavings } from '../lumoPricing';
import { useLumoPlanOptions } from '../useLumoPlanOptions';
import { useLumoPlanPurchase } from '../useLumoPlanPurchase';
import { PlanTiersModal } from './PlanTiersModal';
import { getTierCardVariant, getTierPurchaseAction, getYearlySwitchAction } from './utils';

interface Props {
    modalProps: ModalStateProps;
    feature?: UPSELL_FEATURE;
    onFirstPurchase: (tier: LumoTierPlan) => void;
}

const getStatus = ({ hasError, isLoading }: { hasError: boolean; isLoading: boolean }) => {
    if (hasError) {
        return 'error';
    }
    return isLoading ? 'loading' : 'ready';
};

/** The plan table opened from the upgrade entry points: the current plan, then every plan on sale. */
const LumoPlanOptionsModal = ({ modalProps, feature, onFirstPurchase }: Props) => {
    const { planTable, currentPlan, recommended } = useLumoPlanOptions();
    const purchase = useLumoPlanPurchase();
    const [selectedCycle, setSelectedCycle] = useState<BillingCycle>();
    const cycle = selectedCycle ?? purchase.cycle;
    const { current, currency } = purchase;
    const purchaseOptions = { feature, onSubscribed: modalProps.onClose, onFirstPurchase };

    const getAction = (tier?: LumoTierPlan, onSale?: LumoTierPlan) => {
        if (onSale) {
            return getTierPurchaseAction(purchase, onSale, cycle, purchaseOptions);
        }
        // A monthly subscriber can switch their own plan to yearly from the yearly prices.
        return tier && cycle === CYCLE.YEARLY ? getYearlySwitchAction(purchase, purchaseOptions) : undefined;
    };

    const cards = planTable.map((planCard) => {
        const tier = planCard === 'free' ? undefined : planCard;
        const plan = tier && purchase.getPlan(tier);
        const onSale = planCard === currentPlan ? undefined : tier;
        return {
            tier,
            title: plan?.Title,
            price: getTierCardPrice({ tier, plan, current, cycle, currency }),
            variant: getTierCardVariant(tier, planCard === currentPlan, recommended),
            selectable: Boolean(onSale && purchase.canBuy(onSale, cycle)),
            yearlySavings: onSale
                ? getYearlySavings(plan?.Pricing[CYCLE.MONTHLY], plan?.Pricing[CYCLE.YEARLY])
                : undefined,
            action: getAction(tier, onSale),
        };
    });

    return (
        <PlanTiersModal
            modalProps={modalProps}
            cards={cards}
            cycle={cycle}
            onCycleChange={setSelectedCycle}
            status={getStatus(purchase)}
            onRetry={purchase.retry}
            actionLoading={purchase.checkoutLoading}
        />
    );
};

export default LumoPlanOptionsModal;
