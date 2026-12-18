import { useId } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectCurrentBreakoutRoomName } from '@proton/meet/store/slices/breakoutRoomsSlice';

import { CloseButton } from '../../atoms/CloseButton/CloseButton';
import { useMeetContext } from '../../contexts/MeetContext';
import { getEndMeetingBlockedReason } from './useEndMeetingConfirmation';

interface Props {
    onClose: () => void;
    onEndMeeting: () => void;
    onLeaveMeeting: () => void;
    endMeetingLoading: boolean;
    onAssignNewHost?: () => void;
}

export const LeaveMeetingOptions = ({
    onClose,
    onEndMeeting,
    onLeaveMeeting,
    endMeetingLoading,
    onAssignNewHost,
}: Props) => {
    const { isConnectionLost } = useMeetContext();
    const endMeetingBlockedReasonId = useId();
    const canEndMeetingForAll = useMeetSelector(selectCurrentBreakoutRoomName) === null;

    return (
        <>
            <div className="w-full flex justify-end">
                <CloseButton onClose={onClose} />
            </div>

            {canEndMeetingForAll && (
                <>
                    <Button
                        className="danger border-none rounded-full w-full py-4 text-semibold"
                        onClick={onEndMeeting}
                        disabled={endMeetingLoading || isConnectionLost}
                        loading={endMeetingLoading}
                        size="large"
                        aria-describedby={isConnectionLost ? endMeetingBlockedReasonId : undefined}
                    >
                        {c('Action').t`End meeting for all`}
                    </Button>
                    {isConnectionLost && (
                        <p id={endMeetingBlockedReasonId} className="m-0 text-sm color-weak text-center">
                            {getEndMeetingBlockedReason()}
                        </p>
                    )}
                </>
            )}
            <Button
                className="secondary border-none rounded-full w-full py-4 text-semibold"
                onClick={onLeaveMeeting}
                size="large"
            >
                {c('Action').t`Leave meeting`}
            </Button>
            {onAssignNewHost && (
                <Button
                    className="secondary border-none rounded-full w-full py-4 text-semibold"
                    onClick={onAssignNewHost}
                    disabled={endMeetingLoading}
                    size="large"
                >
                    {c('Action').t`Assign new host`}
                </Button>
            )}
        </>
    );
};
