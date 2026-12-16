import { c } from 'ttag';

import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { selectBreakoutSession, selectCanManageBreakoutRooms } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { MeetingSideBars, selectSideBarState, toggleSideBarState } from '@proton/meet/store/slices/uiStateSlice';
import { useFlag } from '@proton/unleash/useFlag';

import { SideBar } from '../../atoms/SideBar/SideBar';
import { SideBarTitle } from '../../atoms/SideBar/SideBarTitle';
import { BreakoutRoomsDraft } from './BreakoutRoomsDraft';
import { BreakoutRoomsSession } from './BreakoutRoomsSession';

export const BreakoutRoomsSidebar = () => {
    const dispatch = useMeetDispatch();
    const isEnabled = useFlag('MeetBreakoutRooms');
    const isOpen = useMeetSelector(selectSideBarState)[MeetingSideBars.BreakoutRooms];
    const canManage = useMeetSelector(selectCanManageBreakoutRooms);
    const session = useMeetSelector(selectBreakoutSession);

    if (!isEnabled || !isOpen || !canManage) {
        return null;
    }

    return (
        <SideBar
            onClose={() => dispatch(toggleSideBarState(MeetingSideBars.BreakoutRooms))}
            aria-label={c('Title').t`Breakout rooms`}
            header={<SideBarTitle className="text-3xl text-semibold m-0">{c('Title').t`Breakout rooms`}</SideBarTitle>}
        >
            <div className="flex-1 overflow-y-auto">
                {session ? <BreakoutRoomsSession session={session} /> : <BreakoutRoomsDraft />}
            </div>
        </SideBar>
    );
};
