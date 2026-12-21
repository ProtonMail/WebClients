import type { ReactNode } from 'react';
import { useState } from 'react';

import { PlanTierTabs } from '@proton/lumo-plans/components/PlanTierTabs';
import { getLumoSavingsLabel } from '@proton/lumo-plans/components/utils';
import type { BillingCycle } from '@proton/lumo-plans/lumoPricing';
import { getYearlySavings } from '@proton/lumo-plans/lumoPricing';
import type { PLANS } from '@proton/payments/core/constants';
import { CYCLE } from '@proton/payments/core/constants';
import type { Currency } from '@proton/payments/core/interface';

import type { PlanOffer } from './PlanCards';
import { PlanCards } from './PlanCards';
import { PlanCardsSkeleton } from './PlanCardsSkeleton';

export interface PlanChoiceProps {
    offers: readonly PlanOffer[];
    currency: Currency;
    /** Highlights this plan; the yearly savings beside the billing switch are its own. */
    recommended?: PLANS;
    isLoading?: boolean;
    onChoose: (name: PLANS, cycle: BillingCycle) => void;
    onChooseFree?: () => void;
    disabled?: boolean;
    /** Below the plans, such as a way in for those who already have an account. */
    footer?: ReactNode;
}

/**
 * Plans on Lumo's plan cards with Lumo's switch between monthly and yearly billing: yearly first, as in Lumo's plan
 * picker. The plan is bought with the cycle shown.
 */
export const PlanChoice = ({
    offers,
    currency,
    recommended,
    isLoading = false,
    onChoose,
    onChooseFree,
    disabled,
    footer,
}: PlanChoiceProps) => {
    const [cycle, setCycle] = useState<BillingCycle>(CYCLE.YEARLY);
    const highlighted = offers.find(({ name }) => name === recommended)?.plan;
    const savings = getYearlySavings(highlighted?.Pricing[CYCLE.MONTHLY], highlighted?.Pricing[CYCLE.YEARLY]);

    return (
        <div className="w-full text-left">
            {isLoading ? (
                // Signed in, the plans may not be known yet: a pair is always two.
                <PlanCardsSkeleton count={Math.max(offers.length, 2) + (onChooseFree ? 1 : 0)} />
            ) : (
                <PlanTierTabs
                    value={cycle}
                    onChange={setCycle}
                    savingsLabel={savings ? getLumoSavingsLabel(savings) : undefined}
                >
                    <PlanCards
                        offers={offers}
                        cycle={cycle}
                        currency={currency}
                        recommended={recommended}
                        onChoose={onChoose}
                        onChooseFree={onChooseFree}
                        disabled={disabled}
                    />
                </PlanTierTabs>
            )}
            {footer && <div className="mt-6 text-center lumo-body-medium">{footer}</div>}
        </div>
    );
};
