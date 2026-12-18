import { c } from 'ttag';

import { isMobile } from '@proton/shared/lib/helpers/browser';
import warningImg from '@proton/styles/assets/img/meet/warning-icon.svg';

import { ConfirmationModal } from '../ConfirmationModal/ConfirmationModal';

export type WhiteboardDeletion = 'lastInMeeting' | 'lastWithWhiteboard';

interface LeaveMeetingWarningModalProps {
    onClose: () => void;
    onConfirm: () => void;
    isHostOrAdmin: boolean;
    whiteboardDeletion: WhiteboardDeletion | null;
}

const getWhiteboardDeletionMessage = (whiteboardDeletion: WhiteboardDeletion) =>
    whiteboardDeletion === 'lastInMeeting'
        ? c('Info').t`You’re the last one in the meeting. When you leave, the whiteboard will be deleted.`
        : c('Info').t`You’re the last one with the whiteboard. When you leave, it will be deleted.`;

export const LeaveMeetingWarningModal = ({
    onClose,
    onConfirm,
    isHostOrAdmin,
    whiteboardDeletion,
}: LeaveMeetingWarningModalProps) => {
    // We only show a subtitle message if the local participant is host or admin
    const hostOrAdminMessage = isHostOrAdmin ? c('Info').t`You will leave the meeting. Others will continue.` : null;

    return (
        <ConfirmationModal
            icon={
                <img
                    src={warningImg}
                    className="w-custom h-custom mb-2"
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
                whiteboardDeletion
                    ? c('Title').t`Leave and delete the whiteboard?`
                    : c('Info').t`Are you sure you want to leave?`
            }
            message={whiteboardDeletion ? getWhiteboardDeletionMessage(whiteboardDeletion) : hostOrAdminMessage}
            primaryText={c('Action').t`Leave meeting`}
            primaryButtonClass="danger"
            onPrimaryAction={onConfirm}
            secondaryText={c('Action').t`Stay in meeting`}
            secondaryButtonClass={whiteboardDeletion ? 'tertiary' : 'secondary'}
            onSecondaryAction={onClose}
            onClose={onClose}
            showCloseButton={false}
        />
    );
};
