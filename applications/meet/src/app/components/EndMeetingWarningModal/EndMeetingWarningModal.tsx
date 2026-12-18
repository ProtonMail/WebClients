import { c } from 'ttag';

import { isMobile } from '@proton/shared/lib/helpers/browser';
import warningImg from '@proton/styles/assets/img/meet/warning-icon.svg';

import { ConfirmationModal } from '../ConfirmationModal/ConfirmationModal';

interface EndMeetingWarningModalProps {
    onClose: () => void;
    onConfirm: () => void;
    loading?: boolean;
    deletesWhiteboard: boolean;
}

export const EndMeetingWarningModal = ({
    onClose,
    onConfirm,
    loading,
    deletesWhiteboard,
}: EndMeetingWarningModalProps) => {
    return (
        <ConfirmationModal
            icon={
                <img
                    className="w-custom h-custom"
                    src={warningImg}
                    alt=""
                    style={
                        isMobile()
                            ? {
                                  '--w-custom': '3rem',
                                  '--h-custom': '3rem',
                              }
                            : {
                                  '--w-custom': '5rem',
                                  '--h-custom': '5rem',
                              }
                    }
                />
            }
            title={
                deletesWhiteboard ? c('Title').t`End meeting for everyone?` : c('Info').t`End the meeting for everyone?`
            }
            message={
                deletesWhiteboard
                    ? c('Info').t`The meeting will end for all participants, and the whiteboard will be deleted.`
                    : c('Info').t`This will end the meeting for all participants.`
            }
            primaryText={c('Action').t`End meeting`}
            primaryButtonClass="danger"
            primaryLoading={loading}
            onPrimaryAction={onConfirm}
            secondaryText={c('Action').t`Cancel`}
            secondaryButtonClass="tertiary"
            onSecondaryAction={onClose}
            onClose={onClose}
            showCloseButton={false}
        />
    );
};
