import { c } from 'ttag';

import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import {
    PermissionPromptStatus,
    selectNoDeviceDetected,
    setNoDeviceDetected,
} from '@proton/meet/store/slices/uiStateSlice';

import { ConfirmationModal } from '../ConfirmationModal/ConfirmationModal';

export const NoDeviceDetectedModal = () => {
    const dispatch = useMeetDispatch();
    const noDeviceDetected = useMeetSelector(selectNoDeviceDetected);

    if (noDeviceDetected === PermissionPromptStatus.CLOSED) {
        return null;
    }

    const isCamera = noDeviceDetected === PermissionPromptStatus.CAMERA;
    // translator: button that closes the modal without the device; "it" is the camera or the microphone, whichever the modal is about, so use a wording that fits both
    const continueWithoutLabel = c('Action').t`Continue without it`;

    const close = () => {
        dispatch(setNoDeviceDetected(PermissionPromptStatus.CLOSED));
    };

    return (
        <ConfirmationModal
            title={isCamera ? c('Title').t`No camera detected` : c('Title').t`No microphone detected`}
            message={
                isCamera
                    ? c('Info').t`Connect a camera or check your system settings.`
                    : c('Info').t`Connect a microphone or check your system settings.`
            }
            primaryText={continueWithoutLabel}
            primaryButtonClass="secondary"
            onPrimaryAction={close}
            onClose={close}
            showCloseButton={false}
        />
    );
};
