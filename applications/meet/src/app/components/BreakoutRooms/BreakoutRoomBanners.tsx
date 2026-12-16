import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcSquares } from '@proton/icons/icons/IcSquares';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import {
    breakoutAnnouncementDismissed,
    breakoutRoomLeft,
    breakoutRoomVisited,
    selectBreakoutAnnouncement,
    selectBreakoutSecondsLeft,
    selectBreakoutSession,
    selectCanManageBreakoutRooms,
    selectCurrentBreakoutRoomName,
} from '@proton/meet/store/slices/breakoutRoomsSlice';

import { CloseButton } from '../../atoms/CloseButton/CloseButton';
import { focusMeetingControlsToolbar } from '../../utils/focusMeetingControlsToolbar';
import { MeetingSnackbarCard } from '../MeetingSnackbars/MeetingSnackbarCard';
import { getBreakoutRoomLabel } from './getBreakoutRoomLabel';

const formatCountdown = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

const RoomBanner = ({ roomLabel, onReturn }: { roomLabel: string; onReturn?: () => void }) => (
    <MeetingSnackbarCard className="mt-4">
        <div className="flex flex-nowrap items-center gap-3 min-w-0">
            <IcSquares size={5} className="color-weak shrink-0" />
            <span className="text-semibold text-ellipsis" title={roomLabel}>
                {c('Info').t`You’re in ${roomLabel}`}
            </span>
        </div>
        {onReturn && (
            <Button className="secondary rounded-full shrink-0 ml-3" size="small" onClick={onReturn}>
                {c('Action').t`Return to main room`}
            </Button>
        )}
    </MeetingSnackbarCard>
);

const Countdown = () => {
    const secondsLeft = useMeetSelector(selectBreakoutSecondsLeft);
    if (secondsLeft === null) {
        return null;
    }
    const countdown = formatCountdown(secondsLeft);

    return (
        <MeetingSnackbarCard className="mt-4">
            <span className="text-semibold">{c('Info').t`Breakout rooms close in ${countdown}`}</span>
        </MeetingSnackbarCard>
    );
};

export const BreakoutRoomBanners = () => {
    const dispatch = useMeetDispatch();
    const session = useMeetSelector(selectBreakoutSession);
    const currentRoomName = useMeetSelector(selectCurrentBreakoutRoomName);
    const announcement = useMeetSelector(selectBreakoutAnnouncement);
    const canManage = useMeetSelector(selectCanManageBreakoutRooms);

    const getReturnHandler = (roomName: string) => {
        if (canManage) {
            return () => dispatch(breakoutRoomVisited(null));
        }
        return session?.allowReturnToMain ? () => dispatch(breakoutRoomLeft(roomName)) : undefined;
    };

    return (
        <div className="flex flex-column flex-nowrap px-4">
            {session && currentRoomName !== null && (
                <RoomBanner
                    roomLabel={getBreakoutRoomLabel(session.rooms, currentRoomName)}
                    onReturn={getReturnHandler(currentRoomName)}
                />
            )}
            <div aria-live="polite">
                {announcement && (
                    <MeetingSnackbarCard className="mt-4">
                        <div className="flex flex-column flex-nowrap gap-1 min-w-0">
                            <span className="text-semibold">{c('Title').t`Message from the host`}</span>
                            <span className="text-break">{announcement.message}</span>
                        </div>
                        <CloseButton
                            label={c('Action').t`Dismiss message from the host`}
                            onClose={() => {
                                focusMeetingControlsToolbar();
                                dispatch(breakoutAnnouncementDismissed());
                            }}
                            className="ml-3 shrink-0"
                        />
                    </MeetingSnackbarCard>
                )}
            </div>
            <Countdown />
        </div>
    );
};
