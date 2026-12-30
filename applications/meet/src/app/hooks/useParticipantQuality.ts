import { useParticipants } from '@livekit/components-react';
import { RoomEvent, VideoQuality } from 'livekit-client';

import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsCpuLoadDropActive } from '@proton/meet/store/slices/cpuLoadSlice';
import { selectIsNetworkDownlinkDropActive } from '@proton/meet/store/slices/networkLoadSlice';
import { selectIsScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';

const updateOnlyOn = [
    RoomEvent.Connected,
    RoomEvent.Disconnected,
    RoomEvent.Reconnected,
    RoomEvent.ParticipantConnected,
    RoomEvent.ParticipantDisconnected,
    RoomEvent.ConnectionStateChanged,
];

export const useParticipantQuality = () => {
    const participants = useParticipants({
        updateOnlyOn,
    });

    const isScreenShare = useMeetSelector(selectIsScreenShare);
    const isReducedForCpuLoad = useMeetSelector((state) => selectIsCpuLoadDropActive(state, 'incomingVideoQuality'));
    const isReducedForNetwork = useMeetSelector((state) =>
        selectIsNetworkDownlinkDropActive(state, 'incomingVideoQuality')
    );
    const isSpotlightReducedForNetwork = useMeetSelector((state) =>
        selectIsNetworkDownlinkDropActive(state, 'spotlightQuality')
    );
    const isReduced = isReducedForCpuLoad || isReducedForNetwork;

    if (isScreenShare || participants.length > 8 || isSpotlightReducedForNetwork) {
        return VideoQuality.LOW;
    }

    if (participants.length <= 3) {
        return isReduced ? VideoQuality.MEDIUM : VideoQuality.HIGH;
    }

    return isReduced ? VideoQuality.LOW : VideoQuality.MEDIUM;
};
