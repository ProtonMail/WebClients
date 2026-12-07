import { useEffect } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { RoomEvent } from 'livekit-client';
import { c } from 'ttag';

import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { useMeetDispatch, useMeetStore } from '@proton/meet/store/hooks';
import { selectParticipantName } from '@proton/meet/store/slices/participants/participantsSlice';
import { remoteWhiteboardHoldersChanged, selectWhiteboardStartedBy } from '@proton/meet/store/slices/whiteboardSlice';

import { useMeetContext } from '../../contexts/MeetContext';
import { useStableCallback } from '../useStableCallback';
import { useWhiteboardActions } from './useWhiteboardActions';
import { getRemoteWhiteboardHolders } from './whiteboardHolders';
import { endWhiteboardSession, useWhiteboardSession } from './whiteboardSession';

export const useWhiteboardPresence = () => {
    const room = useRoomContext();
    const store = useMeetStore();
    const dispatch = useMeetDispatch();
    const announce = useAnnounce();
    const { republishWhiteboardPresence } = useWhiteboardActions();
    const session = useWhiteboardSession();
    const { isConnectionLost } = useMeetContext();

    const evaluateRemoteHolders = useStableCallback((isInitial: boolean) => {
        const previousStarter = selectWhiteboardStartedBy(store.getState());
        dispatch(remoteWhiteboardHoldersChanged({ holderIdentities: getRemoteWhiteboardHolders(room), isInitial }));

        const starter = selectWhiteboardStartedBy(store.getState());
        if (!starter || starter === previousStarter) {
            return;
        }
        const participantName = selectParticipantName(store.getState(), starter);
        announce(
            participantName
                ? // translator: screen reader announcement when another participant starts the meeting's whiteboard, ${participantName} is their display name, e.g. "Marina Norbert started the whiteboard"
                  c('Info').t`${participantName} started the whiteboard`
                : c('Info').t`A participant started the whiteboard`,
            { dedupeKey: 'whiteboard-started' }
        );
    });

    const handleRemoteWhiteboardsChange = useStableCallback(() => evaluateRemoteHolders(false));

    // A full rejoin connects the same room again under a new identity, without the attributes of the old one.
    // LiveKit fills in the participants already in the room before it emits Connected, without events for them.
    const handleConnected = useStableCallback(() => {
        republishWhiteboardPresence();
        evaluateRemoteHolders(true);
    });

    useEffect(() => {
        evaluateRemoteHolders(true);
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
    }, [room, evaluateRemoteHolders, handleRemoteWhiteboardsChange, handleConnected]);

    useEffect(() => {
        session?.sync.setConnectionLost(isConnectionLost);
    }, [session, isConnectionLost]);
};
