import { useEffect, useRef } from 'react';

import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectBreakoutSession,
    selectCurrentBreakoutRoomName,
    selectIsBreakoutSwitching,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import { selectJoinedRoom } from '@proton/meet/store/slices/connectionSlice';

import { getBreakoutRoomLabel } from '../../BreakoutRooms/getBreakoutRoomLabel';
import { announcementMessages } from '../messages';

// Announced from the room the switch ended in, which is the main room when the target could not be reached
export const useBreakoutRoomAnnouncements = () => {
    const announce = useAnnounce();

    const isSwitching = useMeetSelector(selectIsBreakoutSwitching);
    const currentRoomName = useMeetSelector(selectCurrentBreakoutRoomName);
    const session = useMeetSelector(selectBreakoutSession);
    const hasJoinedRoom = useMeetSelector(selectJoinedRoom);

    const wasSwitchingRef = useRef(isSwitching);

    useEffect(() => {
        const wasSwitching = wasSwitchingRef.current;
        wasSwitchingRef.current = isSwitching;
        if (!wasSwitching || isSwitching || !hasJoinedRoom) {
            return;
        }

        announce(
            currentRoomName === null
                ? announcementMessages.backInMainRoom()
                : announcementMessages.inBreakoutRoom(getBreakoutRoomLabel(session?.rooms ?? [], currentRoomName)),
            { politeness: 'polite' }
        );
    }, [isSwitching, currentRoomName, session, hasJoinedRoom, announce]);
};
