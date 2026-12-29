import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import type { Subscription } from '@proton/payments/core/subscription/interface';

import { InAppText, getSubscriptionManagerName } from '../../InAppPurchaseModal';

interface Props {
    subscription: Subscription;
    onClose: () => void;
}

export const ManagedExternallyContent = ({ subscription, onClose }: Props) => {
    const subscriptionManager = getSubscriptionManagerName(subscription.External);

    // translator: subscriptionManager currently can be "Google Play" or "Apple App Store"
    const title = c('Subscription change warning').t`Manage your subscription on ${subscriptionManager}`;

    return (
        <>
            <ModalHeader title={title} />
            <ModalContent>
                <InAppText subscription={subscription} />
            </ModalContent>
            <ModalFooter className="flex justify-end">
                <Button color="norm" onClick={onClose} data-testid="ManagedExternallyContent/onClose">
                    {c('Subscription change warning').t`Got it`}
                </Button>
            </ModalFooter>
        </>
    );
};
