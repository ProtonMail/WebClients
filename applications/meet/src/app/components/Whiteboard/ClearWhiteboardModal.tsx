import { c } from 'ttag';

import { isMobile } from '@proton/shared/lib/helpers/browser';
import warningImg from '@proton/styles/assets/img/meet/warning-icon.svg';

import { ConfirmationModal } from '../ConfirmationModal/ConfirmationModal';

interface ClearWhiteboardModalProps {
    onClose: () => void;
    onConfirm: () => void;
}

export const ClearWhiteboardModal = ({ onClose, onConfirm }: ClearWhiteboardModalProps) => {
    const iconSize = isMobile() ? '3rem' : '5rem';
    return (
        <ConfirmationModal
            icon={
                <img
                    src={warningImg}
                    className="w-custom h-custom mb-2"
                    alt=""
                    style={{ '--w-custom': iconSize, '--h-custom': iconSize }}
                />
            }
            title={c('Title').t`Clear whiteboard?`}
            message={c('Info').t`Everything on the whiteboard will be deleted for everyone in the meeting.`}
            primaryText={c('Action').t`Clear whiteboard`}
            primaryButtonClass="danger"
            onPrimaryAction={onConfirm}
            onSecondaryAction={onClose}
            onClose={onClose}
            showCloseButton={false}
        />
    );
};
