import type { MutableRefObject } from 'react';
import { useHistory } from 'react-router-dom';

import { useMeetDispatch } from '@proton/meet/store/hooks';
import { savePreviousMeeting, setUpsellModalType } from '@proton/meet/store/slices/meetAppStateSlice';
import { UpsellModalTypes } from '@proton/meet/types/types';

export const getLeaveModalType = ({
    isGuest,
    isLocalParticipantAdminOrHost,
    isPaidUser,
    isSubUser,
}: {
    isGuest: boolean;
    isLocalParticipantAdminOrHost: boolean;
    isPaidUser: boolean;
    isSubUser: boolean;
}) => {
    const hasPaidPlan = isPaidUser || isSubUser;
    if (isLocalParticipantAdminOrHost) {
        return hasPaidPlan ? UpsellModalTypes.HostPaidAccount : UpsellModalTypes.HostFreeAccount;
    }
    if (isGuest) {
        return UpsellModalTypes.GuestAccount;
    }
    return hasPaidPlan ? UpsellModalTypes.PaidAccount : UpsellModalTypes.FreeAccount;
};

export const useShowMeetingEnded = (meetingLinkRef: MutableRefObject<string | null>) => {
    const dispatch = useMeetDispatch();
    const history = useHistory();

    const setMeetingEndedModal = (modalType: UpsellModalTypes = UpsellModalTypes.MeetingEnded) => {
        dispatch(savePreviousMeeting(meetingLinkRef.current));
        dispatch(setUpsellModalType(modalType));
    };

    const showMeetingEnded = (modalType: UpsellModalTypes = UpsellModalTypes.MeetingEnded) => {
        setMeetingEndedModal(modalType);
        history.push('/dashboard');
    };

    return { setMeetingEndedModal, showMeetingEnded };
};
