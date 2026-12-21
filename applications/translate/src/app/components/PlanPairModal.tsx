import { c } from 'ttag';

import { usePlans } from '@proton/account/plans/hooks';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import type { BillingCycle } from '@proton/lumo-plans/lumoPricing';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { usePreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import type { PLANS } from '@proton/payments/core/constants';
import { CYCLE } from '@proton/payments/core/constants';
import { getPlanByName } from '@proton/payments/core/subscription/plans-map-wrapper';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { LUMO_APP_NAME } from '@proton/shared/lib/constants';

import type { PlanPair } from '../lib/planPairs';
import { PLAN_PAIRS, getPlanPairNote } from '../lib/planPairs';
import { PlanChoiceModal } from './PlanChoiceModal';

interface Props {
    modalProps: ModalStateProps;
    pair: PlanPair;
}

/**
 * Two plans side by side on Lumo's plan cards, and the shared checkout for the one chosen, with the billing cycle
 * shown. A plan that isn't on sale for the account is left out.
 */
export const PlanPairModal = ({ modalProps, pair }: Props) => {
    const [openSubscriptionModal, isOpening] = useSubscriptionModal();
    const [plansResult] = usePlans();
    const { plansMap, plansMapLoading, preferredCurrency } = usePreferredPlansMap(true);

    const getPlan = (name: PLANS) =>
        plansMap[name] ??
        (plansResult?.plans
            ? getPlanByName(plansResult.plans, name, preferredCurrency, CYCLE.YEARLY, true)
            : undefined);

    const openCheckout = (plan: PLANS, cycle: BillingCycle) => {
        modalProps.onClose();
        void openSubscriptionModal({
            step: SUBSCRIPTION_STEPS.CHECKOUT,
            disablePlanSelection: true,
            maximumCycle: CYCLE.YEARLY,
            plan,
            cycle,
        });
    };

    const offers = PLAN_PAIRS[pair].flatMap((name) => {
        const plan = getPlan(name);
        return plan ? [{ name, plan }] : [];
    });

    const title =
        pair === 'api' ? c('Title').t`Choose a plan with the ${LUMO_APP_NAME} API` : c('Title').t`Choose a plan`;
    const unavailable = c('Info').t`No plan can be bought here for this account right now.`;

    return (
        <PlanChoiceModal
            open={modalProps.open}
            onClose={modalProps.onClose}
            onExit={modalProps.onExit}
            title={title}
            messages={!plansMapLoading && !offers.length ? [unavailable] : [getPlanPairNote(pair)]}
            offers={offers}
            currency={preferredCurrency}
            isLoading={plansMapLoading}
            recommended={PLAN_PAIRS[pair][0]}
            onChoose={openCheckout}
            disabled={isOpening}
        />
    );
};
