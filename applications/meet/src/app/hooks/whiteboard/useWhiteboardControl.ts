import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsWhiteboardOpen, selectIsWhiteboardStarted } from '@proton/meet/store/slices/whiteboardSlice';
import { useFlag } from '@proton/unleash/useFlag';

import { useWhiteboardActions } from './useWhiteboardActions';
import { getWhiteboardDisabledByHostReason, useWhiteboardAvailability } from './useWhiteboardAvailability';
import { loadWhiteboardModule } from './whiteboardSession';

const prefetchWhiteboard = () => {
    loadWhiteboardModule().catch(() => {});
};

export const useWhiteboardControl = () => {
    const isOpen = useMeetSelector(selectIsWhiteboardOpen);
    const isStarted = useMeetSelector(selectIsWhiteboardStarted);
    const isWhiteboardEnabled = useFlag('MeetWhiteboard');
    const { isWhiteboardDisabled: isDisabledByHost } = useWhiteboardAvailability();
    const { openWhiteboard, closeWhiteboard } = useWhiteboardActions();

    const toggle = () => {
        if (isOpen) {
            closeWhiteboard();
        } else {
            void openWhiteboard();
        }
    };

    return {
        isAvailable: isWhiteboardEnabled || isOpen,
        isDisabledByHost,
        disabledReason: isDisabledByHost ? getWhiteboardDisabledByHostReason() : undefined,
        isOpen,
        isStarted,
        toggle,
        prefetch: prefetchWhiteboard,
    };
};
