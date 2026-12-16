import { useEffect } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { RoomEvent } from 'livekit-client';

import { useNotifications } from '@proton/app-context/useNotifications';
import { useMeetDispatch, useMeetStore } from '@proton/meet/store/hooks';
import { selectIsLocalParticipantAdminOrHost } from '@proton/meet/store/slices/participants/participantsSlice';
import {
    closeWhiteboard,
    dismissWhiteboardStartedNotice,
    selectIsWhiteboardStarted,
} from '@proton/meet/store/slices/whiteboardSlice';
import { useFlag } from '@proton/unleash/useFlag';

import { useStableCallback } from '../useStableCallback';
import { getWhiteboardDisabledByHostReason, isWhiteboardDisabledInMetadata } from './useWhiteboardAvailability';

export const useCloseWhiteboardWhenDisabled = () => {
    const room = useRoomContext();
    const store = useMeetStore();
    const dispatch = useMeetDispatch();
    const { createNotification } = useNotifications();
    const isWhiteboardEnabled = useFlag('MeetWhiteboard');

    const handleWhiteboardDisabled = useStableCallback(() => {
        const state = store.getState();
        dispatch(closeWhiteboard());
        dispatch(dismissWhiteboardStartedNotice());

        if (isWhiteboardEnabled && selectIsWhiteboardStarted(state) && !selectIsLocalParticipantAdminOrHost(state)) {
            createNotification({ type: 'info', showCloseButton: false, text: getWhiteboardDisabledByHostReason() });
        }
    });

    useEffect(() => {
        let wasDisabled = isWhiteboardDisabledInMetadata(room.metadata);

        const handleMetadataChanged = (metadata: string | undefined) => {
            const isDisabled = isWhiteboardDisabledInMetadata(metadata);
            if (isDisabled && !wasDisabled) {
                handleWhiteboardDisabled();
            }
            wasDisabled = isDisabled;
        };
        // A full rejoin applies the new room metadata while connecting, when livekit-client drops RoomMetadataChanged.
        const handleConnected = () => handleMetadataChanged(room.metadata);

        room.on(RoomEvent.RoomMetadataChanged, handleMetadataChanged);
        room.on(RoomEvent.Connected, handleConnected);
        return () => {
            room.off(RoomEvent.RoomMetadataChanged, handleMetadataChanged);
            room.off(RoomEvent.Connected, handleConnected);
        };
    }, [room, handleWhiteboardDisabled]);
};
