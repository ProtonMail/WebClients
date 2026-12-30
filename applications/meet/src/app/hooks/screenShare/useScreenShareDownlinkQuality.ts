import { useEffect } from 'react';

import { useRoomContext } from '@livekit/components-react';
import type { RemoteTrackPublication, Room } from 'livekit-client';
import { RoomEvent, Track, VideoQuality } from 'livekit-client';

import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsNetworkDownlinkDropActive } from '@proton/meet/store/slices/networkLoadSlice';

import { screenShareQuality } from '../../qualityConstants';

const isScreenShareVideo = (publication: RemoteTrackPublication) =>
    publication.kind === Track.Kind.Video && publication.source === Track.Source.ScreenShare;

const forEachRemoteScreenShare = (room: Room, callback: (publication: RemoteTrackPublication) => void) => {
    for (const participant of room.remoteParticipants.values()) {
        for (const publication of participant.trackPublications.values()) {
            if (isScreenShareVideo(publication)) {
                callback(publication);
            }
        }
    }
};

/**
 * The SFU only moves a viewer to a lower layer when its bandwidth estimate drops, so a lossy downlink with bandwidth to
 * spare keeps receiving the full-resolution share, which freezes. While the downlink sheds its spotlight quality, the
 * shares are held at their low layer, adaptive stream still lowering it further for a small tile.
 */
export const useScreenShareDownlinkQuality = () => {
    const room = useRoomContext();
    const isReduced = useMeetSelector((state) => selectIsNetworkDownlinkDropActive(state, 'spotlightQuality'));

    useEffect(() => {
        if (!isReduced) {
            return;
        }

        const capQuality = (publication: RemoteTrackPublication) => publication.setVideoQuality(VideoQuality.LOW);
        const handleTrackSubscribed = (_track: unknown, publication: RemoteTrackPublication) => {
            if (isScreenShareVideo(publication)) {
                capQuality(publication);
            }
        };

        forEachRemoteScreenShare(room, capQuality);
        room.on(RoomEvent.TrackSubscribed, handleTrackSubscribed);

        return () => {
            room.off(RoomEvent.TrackSubscribed, handleTrackSubscribed);
            // A share has two layers, LOW and MEDIUM, so asking for HIGH would match neither and bypass adaptive stream.
            // Requesting the full size lets adaptive stream pick from the tile again, as it does for the smaller one.
            forEachRemoteScreenShare(room, (publication) =>
                publication.setVideoDimensions(publication.dimensions ?? screenShareQuality.resolution)
            );
        };
    }, [room, isReduced]);
};
