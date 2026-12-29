import { useModalTwoPromise } from '@proton/atoms/Modal/useModalTwo';
import type { Subscription } from '@proton/payments/core/subscription/interface';

import InAppPurchaseModal from '../InAppPurchaseModal';
import type { SubscriptionCancellationStep, SubscriptionCancellationStepConfig } from './types';

export const useInAppPurchaseStep = ({ canShow }: SubscriptionCancellationStepConfig): SubscriptionCancellationStep => {
    const [inAppPurchaseModal, showInAppPurchaseModal] = useModalTwoPromise<{ subscriptions: Subscription[] }>();

    const modal = inAppPurchaseModal(({ onReject, ...props }) => {
        return <InAppPurchaseModal {...props} onClose={onReject} />;
    });

    const show = async (subscription: Subscription) => {
        if (!(await canShow(subscription))) {
            return;
        }

        await showInAppPurchaseModal({ subscriptions: [subscription] });
    };

    return { modal, show };
};
