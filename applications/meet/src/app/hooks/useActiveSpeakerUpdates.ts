import { useEffect } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { type Participant, RoomEvent } from 'livekit-client';

import { useHandler } from '@proton/hooks/useHandler';
import { useMeetDispatch } from '@proton/meet/store/hooks';
import { addActiveSpeakers } from '@proton/meet/store/slices/participants/participantsSlice';

/**
 * Empty payloads are ignored so the last speaker stays on screen instead of emptying out between sentences,
 * and the throttle keeps a crossed conversation from swapping the spotlight several times per second.
 */
export const useActiveSpeakerUpdates = () => {
    const room = useRoomContext();
    const dispatch = useMeetDispatch();

    const handleActiveSpeakersChanged = useHandler(
        (activeSpeakers: Participant[]) => {
            const remoteSpeakerIdentities = activeSpeakers
                .filter((participant) => !participant.isLocal)
                .map((participant) => participant.identity);

            if (remoteSpeakerIdentities.length > 0) {
                dispatch(addActiveSpeakers(remoteSpeakerIdentities));
            }
        },
        { throttle: 1000 }
    );

    useEffect(() => {
        room.on(RoomEvent.ActiveSpeakersChanged, handleActiveSpeakersChanged);

        return () => {
            room.off(RoomEvent.ActiveSpeakersChanged, handleActiveSpeakersChanged);
        };
    }, [room, handleActiveSpeakersChanged]);
};
