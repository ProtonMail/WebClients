import { useRef } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import Modal from '@proton/components/components/modalTwo/Modal';
import ModalContent from '@proton/components/components/modalTwo/ModalContent';
import ModalFooter from '@proton/components/components/modalTwo/ModalFooter';
import { ModalHeaderCloseButton } from '@proton/components/components/modalTwo/ModalHeader';

import { EasySwitchModalTitle } from '../../Modals/EasySwitchStepModal/EasySwitchModalTitle';
import { TransferDestinationErrorIllustration } from '../../Modals/OAuth/Drive/illustrations/TransferDestinationErrorIllustration';

interface Props extends Omit<ModalProps, 'children'> {
    onConfirm: () => void;
}

/** Confirms canceling a Drive import from the Easy Switch settings. A plain modal and not a Prompt, so Enter doesn't cancel the import. */
export const DriveCancelImportModal = ({ onConfirm, ...modalProps }: Props) => {
    // The modal stays on screen during its exit animation: confirm once, even if the button is clicked again
    const confirmedRef = useRef(false);
    const handleConfirm = () => {
        if (confirmedRef.current) {
            return;
        }
        confirmedRef.current = true;
        onConfirm();
    };

    return (
        <Modal size="small" className="relative" {...modalProps} data-testid="DriveCancelImportModal">
            <ModalHeaderCloseButton
                buttonProps={{
                    className: 'absolute top-0 right-0 mt-2 mr-2 z-1',
                }}
            />
            <TransferDestinationErrorIllustration />
            {/* The title sits outside ModalContent, the dialog's description, so it is not read twice */}
            <div className="modal-two-content mt-0 flex flex-column flex-nowrap min-h-0">
                <EasySwitchModalTitle className="text-rg">{c('Title').t`Cancel this import?`}</EasySwitchModalTitle>
                <ModalContent unstyled>
                    <p className="color-weak m-0">{c('Info')
                        .t`This stops the import and deletes everything imported so far. You can start a new import at any time.`}</p>
                </ModalContent>
            </div>
            <ModalFooter>
                <div className="flex flex-nowrap justify-end gap-2 w-full">
                    <Button shape="ghost" color="norm" onClick={modalProps.onClose}>
                        {c('Action').t`Keep importing`}
                    </Button>
                    <Button color="norm" onClick={handleConfirm}>
                        {c('Action').t`Cancel import`}
                    </Button>
                </div>
            </ModalFooter>
        </Modal>
    );
};
