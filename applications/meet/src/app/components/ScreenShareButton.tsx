import type { CSSProperties } from 'react';

import { supportsScreenSharing } from '@livekit/components-core';
import { c } from 'ttag';

import { IcMeetScreenShare } from '@proton/icons/icons/IcMeetScreenShare';
import type { IconSize } from '@proton/icons/types';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsLocalScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';

import { CircleButton } from '../atoms/CircleButton/CircleButton';
import { useMeetContext } from '../contexts/MeetContext';

interface Props {
    size?: IconSize;
    buttonStyle?: CSSProperties;
}

export const ScreenShareButton = ({ size, buttonStyle }: Props) => {
    const { stopScreenShare, startScreenShare } = useMeetContext();
    const isSharing = useMeetSelector(selectIsLocalScreenShare);

    const handleClick = () => {
        if (isSharing) {
            stopScreenShare();
        } else {
            void startScreenShare();
        }
    };

    if (!supportsScreenSharing()) {
        return null;
    }

    return (
        <CircleButton
            IconComponent={IcMeetScreenShare}
            onClick={handleClick}
            variant={isSharing ? 'active' : 'default'}
            ariaLabel={c('Alt').t`Toggle screen share`}
            ariaPressed={isSharing}
            tooltipTitle={isSharing ? c('Info').t`Stop sharing your screen` : c('Info').t`Share screen`}
            size={size}
            buttonStyle={buttonStyle}
        />
    );
};
