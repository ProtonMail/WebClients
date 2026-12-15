import ReachedLimitForwardingModal from '@proton/byoe/src/components/ReachedLimitForwardingModal/ReachedLimitForwardingModal';
import UpsellForwardingModal from '@proton/byoe/src/components/UpsellForwardingModal/UpsellForwardingModal';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';

import type { BYOEAddressLimit } from '../helpers/byoeAddresses';

interface Props {
    limit: BYOEAddressLimit;
    hasAccessToBYOE: boolean;
    modalProps: ModalStateProps;
}

/** What the user sees when they reached the limit of BYOE addresses of their plan: an upsell, or the limit itself. */
export const BYOEAddressLimitModal = ({ limit, hasAccessToBYOE, modalProps }: Props) => {
    if (limit === 'free-limit') {
        return <UpsellForwardingModal hasAccessToBYOE={hasAccessToBYOE} modalProps={modalProps} />;
    }

    return <ReachedLimitForwardingModal {...modalProps} />;
};
