import type { Room } from 'livekit-client';

import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectHasAnotherAdmin,
    selectHostIsPresent,
    selectIsLocalParticipantAdmin,
    selectIsLocalParticipantHost,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { selectTotalParticipantCount } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { selectIsLocalScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';

import { getRemoteWhiteboardHolders } from '../../hooks/whiteboard/whiteboardHolders';
import { getWhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import type { WhiteboardDeletion } from '../LeaveMeetingWarningModal/LeaveMeetingWarningModal';

export type LeaveMeetingAction = 'confirmLeave' | 'chooseLeaveOrEnd' | 'confirmLeaveWhileSharing';

interface LeaveMeetingFacts {
    totalParticipantCount: number;
    isLocalParticipantHost: boolean;
    isLocalParticipantAdmin: boolean;
    hasAnotherAdmin: boolean;
    hostIsPresent: boolean;
    isLocalScreenShare: boolean;
}

export const getLeaveMeetingAction = ({
    totalParticipantCount,
    isLocalParticipantHost,
    isLocalParticipantAdmin,
    hasAnotherAdmin,
    hostIsPresent,
    isLocalScreenShare,
}: LeaveMeetingFacts): LeaveMeetingAction => {
    if (totalParticipantCount === 1) {
        return 'confirmLeave';
    }

    const isLastHost = isLocalParticipantHost && !hasAnotherAdmin;
    const isLastAdminWithoutHost = isLocalParticipantAdmin && !hasAnotherAdmin && !hostIsPresent;

    if (isLastHost || isLastAdminWithoutHost) {
        return 'chooseLeaveOrEnd';
    }

    return isLocalScreenShare ? 'confirmLeaveWhileSharing' : 'confirmLeave';
};

interface WhiteboardDeletions {
    whenEnding: boolean;
    whenLeaving: WhiteboardDeletion | null;
}

// The board lives outside the store, so read it when a confirmation opens rather than from a render long before.
export const getWhiteboardDeletions = (room: Room, totalParticipantCount: number): WhiteboardDeletions => {
    const hasWhiteboardContent =
        getWhiteboardSession()
            ?.sync.getElements()
            .some(({ isDeleted }) => !isDeleted) ?? false;

    if (!hasWhiteboardContent) {
        return { whenEnding: false, whenLeaving: null };
    }
    if (getRemoteWhiteboardHolders(room).length > 0) {
        return { whenEnding: true, whenLeaving: null };
    }
    return { whenEnding: true, whenLeaving: totalParticipantCount === 1 ? 'lastInMeeting' : 'lastWithWhiteboard' };
};

export const whiteboardReplacesScreenShareWarning = (
    endingMeeting: boolean,
    { whenEnding, whenLeaving }: WhiteboardDeletions
) => (endingMeeting ? whenEnding : whenLeaving !== null);

export const useLeaveMeetingAction = () =>
    getLeaveMeetingAction({
        totalParticipantCount: useMeetSelector(selectTotalParticipantCount),
        isLocalParticipantHost: useMeetSelector(selectIsLocalParticipantHost),
        isLocalParticipantAdmin: useMeetSelector(selectIsLocalParticipantAdmin),
        hasAnotherAdmin: useMeetSelector(selectHasAnotherAdmin),
        hostIsPresent: useMeetSelector(selectHostIsPresent),
        isLocalScreenShare: useMeetSelector(selectIsLocalScreenShare),
    });
