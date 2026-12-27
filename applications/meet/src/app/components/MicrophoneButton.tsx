import type { CSSProperties } from 'react';

import { useLocalParticipant } from '@livekit/components-react';

import { IcMeetMicrophone } from '@proton/icons/icons/IcMeetMicrophone';
import { IcMeetMicrophoneOff } from '@proton/icons/icons/IcMeetMicrophoneOff';
import type { IconSize } from '@proton/icons/types';
import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectIsMicrophoneInitializing,
    selectMicrophonePermission,
    selectMicrophoneUnavailable,
    selectMicrophones,
} from '@proton/meet/store/slices/deviceManagementSlice/selectors';

import { CircleButton } from '../atoms/CircleButton/CircleButton';
import { useMediaManagementContext } from '../contexts/MediaManagementProvider/MediaManagementContext';
import { getMicrophoneButtonAriaLabel } from '../utils/mediaButtonAriaLabels';

interface Props {
    size?: IconSize;
    buttonStyle?: CSSProperties;
    showWarningIndicator?: boolean;
}

export const MicrophoneButton = ({ size, buttonStyle, showWarningIndicator = true }: Props) => {
    const { isMicrophoneEnabled } = useLocalParticipant();
    const { handleMicrophoneToggle } = useMediaManagementContext();
    const microphonePermission = useMeetSelector(selectMicrophonePermission);
    const microphones = useMeetSelector(selectMicrophones);
    const isMicrophoneInitializing = useMeetSelector(selectIsMicrophoneInitializing);
    const microphoneHasWarning = useMeetSelector(selectMicrophoneUnavailable);
    const warningIndicatorVisible = showWarningIndicator && microphoneHasWarning;

    return (
        <CircleButton
            IconComponent={isMicrophoneEnabled ? IcMeetMicrophone : IcMeetMicrophoneOff}
            variant={isMicrophoneEnabled ? 'default' : 'danger'}
            loading={isMicrophoneInitializing}
            onClick={() => {
                void handleMicrophoneToggle();
            }}
            indicatorContent={warningIndicatorVisible ? '!' : undefined}
            indicatorStatus={warningIndicatorVisible ? 'warning' : 'success'}
            ariaLabel={getMicrophoneButtonAriaLabel({
                hasPermission: microphonePermission === 'granted',
                noDeviceDetected: microphones.length === 0,
                isEnabled: isMicrophoneEnabled,
                isLoading: isMicrophoneInitializing,
            })}
            size={size}
            buttonStyle={buttonStyle}
        />
    );
};
