import { useEffect } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { RoomEvent } from 'livekit-client';

import { useMeetDispatch } from '@proton/meet/store/hooks';
import { setIsRemoteWhiteboardOpen } from '@proton/meet/store/slices/whiteboardSlice';

import { useMeetContext } from '../../contexts/MeetContext';
import { useStableCallback } from '../useStableCallback';
import { useWhiteboardActions } from './useWhiteboardActions';
import { getRemoteWhiteboardHolders } from './whiteboardHolders';
import { endWhiteboardSession, useWhiteboardSession } from './whiteboardSession';

export const useWhiteboardPresence = () => {
    const room = useRoomContext();
    const dispatch = useMeetDispatch();
    const { republishWhiteboardPresence } = useWhiteboardActions();
    const session = useWhiteboardSession();
    const { isConnectionLost } = useMeetContext();

    const handleRemoteWhiteboardsChange = useStableCallback(() => {
        dispatch(setIsRemoteWhiteboardOpen(getRemoteWhiteboardHolders(room).length > 0));
    });

    // A full rejoin connects the same room again under a new identity, without the attributes of the old one.
    const handleConnected = useStableCallback(() => {
        republishWhiteboardPresence();
        handleRemoteWhiteboardsChange();
    });

    useEffect(() => {
        handleRemoteWhiteboardsChange();
        room.on(RoomEvent.ParticipantAttributesChanged, handleRemoteWhiteboardsChange);
        room.on(RoomEvent.ParticipantConnected, handleRemoteWhiteboardsChange);
        room.on(RoomEvent.ParticipantDisconnected, handleRemoteWhiteboardsChange);
        room.on(RoomEvent.Connected, handleConnected);

        return () => {
            room.off(RoomEvent.ParticipantAttributesChanged, handleRemoteWhiteboardsChange);
            room.off(RoomEvent.ParticipantConnected, handleRemoteWhiteboardsChange);
            room.off(RoomEvent.ParticipantDisconnected, handleRemoteWhiteboardsChange);
            room.off(RoomEvent.Connected, handleConnected);
            endWhiteboardSession();
        };
    }, [room, handleRemoteWhiteboardsChange, handleConnected]);

    useEffect(() => {
        session?.sync.setConnectionLost(isConnectionLost);
    }, [session, isConnectionLost]);
};
