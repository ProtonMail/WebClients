import type { CSSProperties } from 'react';

import { useLocalParticipant } from '@livekit/components-react';

import useLoading from '@proton/hooks/useLoading';
import { IcMeetCamera } from '@proton/icons/icons/IcMeetCamera';
import { IcMeetCameraOff } from '@proton/icons/icons/IcMeetCameraOff';
import type { IconSize } from '@proton/icons/types';
import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectCameraPermission,
    selectCameras,
    selectIsCameraInitializing,
} from '@proton/meet/store/slices/deviceManagementSlice/selectors';

import { CircleButton } from '../atoms/CircleButton/CircleButton';
import { useMediaManagementContext } from '../contexts/MediaManagementProvider/MediaManagementContext';
import { getCameraButtonAriaLabel } from '../utils/mediaButtonAriaLabels';

interface Props {
    size?: IconSize;
    buttonStyle?: CSSProperties;
    showWarningIndicator?: boolean;
}

export const CameraButton = ({ size, buttonStyle, showWarningIndicator = true }: Props) => {
    const { isCameraEnabled } = useLocalParticipant();
    const { handleCameraToggle } = useMediaManagementContext();
    const [isCameraToggleLoading, withCameraToggleLoading] = useLoading();
    const cameraPermission = useMeetSelector(selectCameraPermission);
    const cameras = useMeetSelector(selectCameras);
    const isCameraInitializing = useMeetSelector(selectIsCameraInitializing);

    const hasCameraPermission = cameraPermission === 'granted';
    const cameraHasWarning = !hasCameraPermission || cameras.length === 0;
    const warningIndicatorVisible = showWarningIndicator && cameraHasWarning;

    return (
        <CircleButton
            IconComponent={isCameraEnabled ? IcMeetCamera : IcMeetCameraOff}
            variant={isCameraEnabled ? 'default' : 'danger'}
            loading={isCameraInitializing || isCameraToggleLoading}
            onClick={() => {
                const result = handleCameraToggle();
                if (result) {
                    void withCameraToggleLoading(result);
                }
            }}
            indicatorContent={warningIndicatorVisible ? '!' : undefined}
            indicatorStatus={warningIndicatorVisible ? 'warning' : 'success'}
            ariaLabel={getCameraButtonAriaLabel({
                hasPermission: hasCameraPermission,
                noDeviceDetected: cameras.length === 0,
                isEnabled: isCameraEnabled,
                isLoading: isCameraInitializing,
            })}
            size={size}
            buttonStyle={buttonStyle}
        />
    );
};
