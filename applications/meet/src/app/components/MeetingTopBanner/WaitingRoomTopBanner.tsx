import { c, msgid } from 'ttag';

import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { useMeetDispatch } from '@proton/meet/store/hooks';
import { openWaitingRoomSideBar } from '@proton/meet/store/slices/uiStateSlice';

interface Props {
    waitingRoomParticipantsCount: number;
    onView?: () => void;
}

export const WaitingRoomTopBanner = ({ waitingRoomParticipantsCount, onView }: Props) => {
    const dispatch = useMeetDispatch();

    return (
        <div className="flex flex-nowrap gap-2 items-center justify-center">
            <span>
                {c('Info').ngettext(
                    msgid`${waitingRoomParticipantsCount} person is waiting`,
                    `${waitingRoomParticipantsCount} people are waiting`,
                    waitingRoomParticipantsCount
                )}
            </span>
            <InlineLinkButton
                onClick={() => {
                    dispatch(openWaitingRoomSideBar());
                    onView?.();
                }}
            >
                {
                    // translator: button next to "X people are waiting" in the in-call banner; it opens the list of people in the waiting room
                    c('Action').t`View`
                }
            </InlineLinkButton>
        </div>
    );
};
