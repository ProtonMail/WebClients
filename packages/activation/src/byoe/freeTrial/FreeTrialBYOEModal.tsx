import type { ModalProps } from '@proton/components/components/modalTwo/Modal';

import FreeTrialBYOEAside from './FreeTrialBYOEAside';
import { FreeTrialImportStep } from './FreeTrialImportStep';
import { FreeTrialModalLayout } from './FreeTrialModalLayout';

interface Props extends Omit<ModalProps, 'onSubmit'> {
    onSubmit: (importEmails: boolean) => void;
    submitDisabled?: boolean;
    isLoading: boolean;
}

/** First step of the BYOE free trial as a modal: the user picks between importing their emails (trial) and connecting only. */
const FreeTrialBYOEModal = ({ onSubmit, submitDisabled, isLoading, ...rest }: Props) => (
    <FreeTrialModalLayout
        {...rest}
        data-testid="EasySwitch:FreeTrialBYOEModal"
        left={<FreeTrialImportStep onSubmit={onSubmit} submitDisabled={submitDisabled} isLoading={isLoading} />}
        right={<FreeTrialBYOEAside />}
    />
);

export default FreeTrialBYOEModal;
