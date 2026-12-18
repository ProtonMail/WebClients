import { useRoomContext } from '@livekit/components-react';

import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectIsLocalParticipantAdmin,
    selectIsLocalParticipantHost,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { selectTotalParticipantCount } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';

import { EndMeetingWarningModal } from '../EndMeetingWarningModal/EndMeetingWarningModal';
import { LeaveMeetingWarningModal } from '../LeaveMeetingWarningModal/LeaveMeetingWarningModal';
import { ScreenShareLeaveWarningModal } from '../ScreenShareLeaveWarningModal/ScreenShareLeaveWarningModal';
import { getWhiteboardDeletions, whiteboardReplacesScreenShareWarning } from './leaveMeetingAction';

interface Props {
    endingMeeting: boolean;
    whileSharing: boolean;
    endMeetingLoading: boolean;
    onClose: () => void;
    onLeave: () => void;
    onEndMeeting: () => void;
}

export const LeaveMeetingConfirmation = ({
    endingMeeting,
    whileSharing,
    endMeetingLoading,
    onClose,
    onLeave,
    onEndMeeting,
}: Props) => {
    const room = useRoomContext();
    const totalParticipantCount = useMeetSelector(selectTotalParticipantCount);
    const isLocalParticipantHost = useMeetSelector(selectIsLocalParticipantHost);
    const isLocalParticipantAdmin = useMeetSelector(selectIsLocalParticipantAdmin);

    const whiteboardDeletions = getWhiteboardDeletions(room, totalParticipantCount);

    if (whileSharing && !whiteboardReplacesScreenShareWarning(endingMeeting, whiteboardDeletions)) {
        return (
            <ScreenShareLeaveWarningModal
                onClose={onClose}
                onConfirm={endingMeeting ? onEndMeeting : onLeave}
                endingMeeting={endingMeeting}
                loading={endingMeeting && endMeetingLoading}
            />
        );
    }
    if (endingMeeting) {
        return (
            <EndMeetingWarningModal
                onClose={onClose}
                onConfirm={onEndMeeting}
                loading={endMeetingLoading}
                deletesWhiteboard={whiteboardDeletions.whenEnding}
            />
        );
    }
    return (
        <LeaveMeetingWarningModal
            onClose={onClose}
            onConfirm={onLeave}
            isHostOrAdmin={isLocalParticipantHost || isLocalParticipantAdmin}
            whiteboardDeletion={whiteboardDeletions.whenLeaving}
        />
    );
};
