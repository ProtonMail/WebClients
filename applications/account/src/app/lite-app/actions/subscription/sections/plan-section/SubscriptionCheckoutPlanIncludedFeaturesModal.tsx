import { Modal as ModalTwo } from '@proton/atoms/Modal/Modal';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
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
