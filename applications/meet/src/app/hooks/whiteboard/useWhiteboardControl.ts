import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsWhiteboardOpen, selectIsWhiteboardStarted } from '@proton/meet/store/slices/whiteboardSlice';
import { useFlag } from '@proton/unleash/useFlag';

import { useWhiteboardActions } from './useWhiteboardActions';
import { loadWhiteboardModule } from './whiteboardSession';

const prefetchWhiteboard = () => {
    loadWhiteboardModule().catch(() => {});
};

export const useWhiteboardControl = () => {
    const isOpen = useMeetSelector(selectIsWhiteboardOpen);
    const isStarted = useMeetSelector(selectIsWhiteboardStarted);
    const isWhiteboardEnabled = useFlag('MeetWhiteboard');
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
        isOpen,
        isStarted,
        toggle,
        prefetch: prefetchWhiteboard,
    };
};
