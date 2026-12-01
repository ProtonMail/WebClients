import { c } from 'ttag';

import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { PermissionBlockedError, showPermissionsModal } from '@proton/meet/store/slices/deviceManagementSlice';
import { selectActiveCameraId } from '@proton/meet/store/slices/deviceManagementSlice/selectors';
import { PermissionsModalType } from '@proton/meet/store/slices/deviceManagementSlice/types';
import {
    PermissionPromptStatus,
    selectPermissionPromptStatus,
    setPermissionPromptStatus,
} from '@proton/meet/store/slices/uiStateSlice';
import { getSelectableDevices } from '@proton/meet/utils/deviceUtils';
import { isSafari } from '@proton/shared/lib/helpers/browser';

import { useMediaManagementContext } from '../../contexts/MediaManagementProvider/MediaManagementContext';
import { requestPermissionWithTelemetry } from '../../telemetry/permissions';
import { ConfirmationModal } from '../ConfirmationModal/ConfirmationModal';

export const PermissionRequest = () => {
    const dispatch = useMeetDispatch();
    const permissionPromptStatus = useMeetSelector(selectPermissionPromptStatus);
    const activeCameraId = useMeetSelector(selectActiveCameraId);

    const { toggleVideo, toggleAudio } = useMediaManagementContext();

    const askForPermission = async (deviceType: 'audio' | 'video') => {
        try {
            const permissionType = deviceType === 'video' ? 'camera' : 'microphone';
            const cameraDeviceId = isSafari() ? activeCameraId : undefined;
            const permission = await dispatch(
                requestPermissionWithTelemetry(permissionType, permissionType === 'camera' ? cameraDeviceId : undefined)
            );

            if (permission !== 'granted') {
                return;
            }

            const devices = await navigator.mediaDevices.enumerateDevices();

            const [firstDevice] = getSelectableDevices(devices, deviceType === 'video' ? 'videoinput' : 'audioinput');

            if (firstDevice) {
                if (deviceType === 'audio') {
                    await toggleAudio({ audioDeviceId: firstDevice.deviceId });
                } else {
                    await toggleVideo({ videoDeviceId: firstDevice.deviceId });
                }
                // In Firefox, enumerateDevices() only returns labels when there is an
                // active stream. The synthetic devicechange fired by the permission
                // onchange handler fires before the stream is ready, so the device
                // list ends up empty. Re-dispatching after the toggle ensures that
                // LiveKit's observer re-enumerates while the stream is active.
                navigator.mediaDevices?.dispatchEvent?.(new Event('devicechange'));
            }

            return;
        } catch (error: any) {
            if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
                return;
            }
            if (error instanceof PermissionBlockedError) {
                dispatch(
                    showPermissionsModal({
                        modal:
                            deviceType === 'video'
                                ? PermissionsModalType.PERMISSIONS_BLOCKED_CAMERA_MODAL
                                : PermissionsModalType.PERMISSIONS_BLOCKED_MICROPHONE_MODAL,
                    })
                );
                return;
            }

            throw error;
        } finally {
            dispatch(setPermissionPromptStatus(PermissionPromptStatus.CLOSED));
        }
    };

    if (permissionPromptStatus === PermissionPromptStatus.CLOSED) {
        return null;
    }

    const isCamera = permissionPromptStatus === PermissionPromptStatus.CAMERA;
    // translator: button that closes the modal without the device; "it" is the camera or the microphone, whichever the modal is about, so use a wording that fits both
    const continueWithoutLabel = c('Action').t`Continue without it`;

    const close = () => {
        dispatch(setPermissionPromptStatus(PermissionPromptStatus.CLOSED));
    };

    return (
        <ConfirmationModal
            title={isCamera ? c('Title').t`Use your camera?` : c('Title').t`Use your microphone?`}
            message={
                isCamera
                    ? c('Info').t`Others will see you. You can turn it off anytime.`
                    : c('Info').t`Others will hear you. You can turn it off anytime.`
            }
            primaryText={isCamera ? c('Action').t`Use camera` : c('Action').t`Use microphone`}
            primaryButtonClass="secondary"
            onPrimaryAction={() => askForPermission(isCamera ? 'video' : 'audio')}
            secondaryText={continueWithoutLabel}
            secondaryButtonClass="tertiary"
            onSecondaryAction={close}
            onClose={close}
            showCloseButton={false}
        />
    );
};
