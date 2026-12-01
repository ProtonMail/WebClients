import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import { PlanCardFeaturesShort } from '@proton/components/containers/payments/subscription/PlanCardFeatures';
import { getShortPlan } from '@proton/payments-hooks/features/plan';
import { usePayments } from '@proton/payments-hooks/ui/context/paymentsContext';

const SubscriptionCheckoutPlanIncludedFeaturesModal = ({ ...modalProps }: ModalStateProps) => {
    const { plansMap, freePlan, checkoutUi } = usePayments();
    const { planName } = checkoutUi;

    const shortPlan = getShortPlan(planName, plansMap, { freePlan });

    if (!shortPlan) {
        return null;
    }

    return (
        <ModalTwo {...modalProps} size="large" fullscreenOnMobile={true}>
            <ModalTwoHeader title={shortPlan.title} hasClose={true} subline={shortPlan.description} />
            <ModalTwoContent>
                <PlanCardFeaturesShort plan={shortPlan} icon={false} />
            </ModalTwoContent>
        </ModalTwo>
    );
};

export default SubscriptionCheckoutPlanIncludedFeaturesModal;
