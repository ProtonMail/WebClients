import ModalTwo, { type ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';

import { FreeTrialSuccessStep } from './FreeTrialSuccessStep';

import './FreeTrialBYOEModal.scss';

interface Props extends ModalProps {
    /** Shown on the card. Hidden when the activation does not tell it. */
    trialEndDate?: Date;
    onCreateAddress: () => void;
    onGoToInbox: () => void;
}

/** Last step of the free trial as a modal: the trial is active, the user is invited to use the first Plus feature. */
export const FreeTrialSuccessModal = ({ trialEndDate, onCreateAddress, onGoToInbox, ...rest }: Props) => (
    <ModalTwo
        size="medium"
        fullscreenOnMobile
        {...rest}
        className="free-trial-success-modal"
        data-testid="EasySwitch:FreeTrialSuccessModal"
    >
        <ModalTwoHeader />
        <FreeTrialSuccessStep trialEndDate={trialEndDate} onCreateAddress={onCreateAddress} onGoToInbox={onGoToInbox} />
    </ModalTwo>
);
