import { useEffect } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { RoomEvent, Track } from 'livekit-client';

import { AnnouncementPriority } from '@proton/components/components/liveAnnouncer/types';
import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { useMeetDispatch } from '@proton/meet/store/hooks';
import { setUserCameraIntent, setUserMicrophoneIntent } from '@proton/meet/store/slices/deviceManagementSlice';
import { TelemetryMeetActionsEvents, sendMeetActionsEvent } from '@proton/meet/telemetry/meetTelemetry';

import { announcementMessages } from '../messages';

// `remoteMute` fires only for host/server-forced mutes, unlike the generic `TrackMuted`.
// LiveKit swaps the engine when it restarts the connection (Reconnected) and when the room connects again after a
// disconnect (Connected), so we rebind then.
export const useHostMuteAnnouncements = () => {
    const announce = useAnnounce();
    const dispatch = useMeetDispatch();

    const room = useRoomContext();

    useEffect(() => {
        if (!room) {
            return;
        }

        const handleRemoteMute = (trackSid: string, muted: boolean) => {
            if (!muted) {
                return;
            }

            const publication = room.localParticipant.trackPublications.get(trackSid);

            if (publication?.source === Track.Source.Microphone) {
                dispatch(setUserMicrophoneIntent(false));
                sendMeetActionsEvent(TelemetryMeetActionsEvents.mic_toggled, { state: 'off', trigger: 'host_action' });
                announce(announcementMessages.mutedByHost(), {
                    dedupeKey: 'muted-by-host',
                    priority: AnnouncementPriority.High,
                });
                return;
            }

            if (publication?.source === Track.Source.Camera) {
                dispatch(setUserCameraIntent(false));
                sendMeetActionsEvent(TelemetryMeetActionsEvents.camera_toggled, {
                    state: 'off',
                    trigger: 'host_action',
                });
                announce(announcementMessages.cameraDisabledByHost(), {
                    dedupeKey: 'camera-disabled-by-host',
                    priority: AnnouncementPriority.High,
                });
            }
        };

        let engine = room.engine;
        engine?.on('remoteMute', handleRemoteMute);

        const rebindToEngine = () => {
            if (room.engine === engine) {
                return;
            }
            engine?.off('remoteMute', handleRemoteMute);
            engine = room.engine;
            engine?.on('remoteMute', handleRemoteMute);
        };

        room.on(RoomEvent.Reconnected, rebindToEngine);
        room.on(RoomEvent.Connected, rebindToEngine);

        return () => {
            room.off(RoomEvent.Reconnected, rebindToEngine);
            room.off(RoomEvent.Connected, rebindToEngine);
            engine?.off('remoteMute', handleRemoteMute);
        };
    }, [room, announce, dispatch]);
};
