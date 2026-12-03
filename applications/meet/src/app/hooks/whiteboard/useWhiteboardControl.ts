import { c } from 'ttag';

import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsWhiteboardShown } from '@proton/meet/store/slices/layoutSlice';
import { selectIsRemoteWhiteboardOpen, selectIsWhiteboardOpen } from '@proton/meet/store/slices/whiteboardSlice';
import { useFlag } from '@proton/unleash/useFlag';

import { useWhiteboardActions } from './useWhiteboardActions';
import { loadWhiteboardModule, useWhiteboardSession } from './whiteboardSession';

const prefetchWhiteboard = () => {
    loadWhiteboardModule().catch(() => {});
};

export const useWhiteboardControl = () => {
    const isRemoteWhiteboardOpen = useMeetSelector(selectIsRemoteWhiteboardOpen);
    const isOpen = useMeetSelector(selectIsWhiteboardOpen);
    const isShown = useMeetSelector(selectIsWhiteboardShown);
    const isLocalBoardKept = useWhiteboardSession() !== null;
    const isWhiteboardEnabled = useFlag('MeetWhiteboard');
    const { openWhiteboard, closeWhiteboard, showWhiteboard } = useWhiteboardActions();

    const getControl = () => {
        if (isShown) {
            return { label: c('Action').t`Close whiteboard`, onSelect: closeWhiteboard };
        }
        if (isOpen) {
            return { label: c('Action').t`Show whiteboard`, onSelect: showWhiteboard };
        }
        const isBoardStarted = isRemoteWhiteboardOpen || isLocalBoardKept;
        return {
            label: isBoardStarted ? c('Action').t`Open whiteboard` : c('Action').t`Start whiteboard`,
            onSelect: () => {
                void openWhiteboard();
            },
        };
    };

    return {
        isAvailable: isWhiteboardEnabled || isOpen,
        isShown,
        prefetch: prefetchWhiteboard,
        ...getControl(),
    };
};
