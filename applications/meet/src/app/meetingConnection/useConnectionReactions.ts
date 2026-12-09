import type { MutableRefObject } from 'react';
import { useHistory } from 'react-router-dom';

import { DisconnectReason } from 'livekit-client';

import { useMeetDispatch, useMeetStore } from '@proton/meet/store/hooks';
import {
    selectIsHostEndingAtTimeLimit,
    selectMeetingEndedReason,
    setIsHostEndingAtTimeLimit,
} from '@proton/meet/store/slices/meetAppStateSlice';
import {
    selectIsGuestAdmin,
    selectIsLocalParticipantAdminOrHost,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { selectSubscriptionStatus } from '@proton/meet/store/slices/userSlice';
import { MeetingEndedReasons, UpsellModalTypes } from '@proton/meet/types/types';
import { useFlag } from '@proton/unleash/useFlag';

import { useShowMeetingEnded } from '../hooks/protonMeetContainer/useShowMeetingEnded';
import { useStableCallback } from '../hooks/useStableCallback';

export const getMeetingExpiredHostModalType = ({
    isPaidUser,
    isSubUser,
}: {
    isPaidUser: boolean;
    isSubUser: boolean;
}) => (isPaidUser || isSubUser ? UpsellModalTypes.MeetingExpiredHostPaid : UpsellModalTypes.MeetingExpiredHostFree);

interface UseConnectionReactionsParams {
    stopPiP: () => Promise<void>;
    meetingLinkRef: MutableRefObject<string | null>;
}

export const useConnectionReactions = ({ stopPiP, meetingLinkRef }: UseConnectionReactionsParams) => {
    const dispatch = useMeetDispatch();
    const store = useMeetStore();
    const history = useHistory();
    const meetUpsellEnabled = useFlag('MeetUpsell');
    const { showMeetingEnded } = useShowMeetingEnded(meetingLinkRef);

    const onMeetingLeft = useStableCallback((reason: DisconnectReason | undefined) => {
        void stopPiP();

        if (reason === DisconnectReason.ROOM_DELETED) {
            const state = store.getState();
            if (selectIsHostEndingAtTimeLimit(state)) {
                history.push('/dashboard');
            } else {
                const isHostAtTimeLimit =
                    meetUpsellEnabled &&
                    selectMeetingEndedReason(state)?.reason === MeetingEndedReasons.TimeLimitExceeded &&
                    (selectIsLocalParticipantAdminOrHost(state) || selectIsGuestAdmin(state));

                showMeetingEnded(
                    isHostAtTimeLimit
                        ? getMeetingExpiredHostModalType(selectSubscriptionStatus(state))
                        : UpsellModalTypes.MeetingEnded
                );
            }
            dispatch(setIsHostEndingAtTimeLimit(false));
        } else if (reason === DisconnectReason.PARTICIPANT_REMOVED) {
            showMeetingEnded(UpsellModalTypes.RemovedFromMeeting);
        }
    });

    return { onMeetingLeft };
};
