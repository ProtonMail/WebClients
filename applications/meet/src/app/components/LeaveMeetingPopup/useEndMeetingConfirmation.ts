import type { RefObject } from 'react';
import { useRef } from 'react';
import { flushSync } from 'react-dom';

import { c } from 'ttag';

import useLoading from '@proton/hooks/useLoading';

import { useMeetContext } from '../../contexts/MeetContext';

export const getEndMeetingBlockedReason = () =>
    c('Info').t`You can end the meeting for everyone once you’re reconnected.`;

export type EndMeetingError = 'blocked' | 'failed';

export const getEndMeetingErrorMessage = (error: EndMeetingError) =>
    error === 'blocked'
        ? getEndMeetingBlockedReason()
        : c('Error').t`The meeting could not be ended. Check your connection and try again.`;

interface Options {
    leaveButtonRef: RefObject<HTMLButtonElement | null>;
    notifyError: (error: EndMeetingError) => void;
}

export const useEndMeetingConfirmation = ({ leaveButtonRef, notifyError }: Options) => {
    const { handleEndMeeting, isConnectionLost } = useMeetContext();
    const [endMeetingLoading, withEndMeetingLoading] = useLoading();
    // Whether the confirmation of the end in progress is still open: the host can cancel it while the request runs.
    const confirmationOpenRef = useRef(false);

    const closeEndMeetingConfirmation = (closeConfirmation: () => void) => {
        confirmationOpenRef.current = false;
        closeConfirmation();
    };

    const returnToMeeting = (closeConfirmation: () => void, error: EndMeetingError) => {
        notifyError(error);
        // The dialog's focus trap takes focus back while it is mounted, so it unmounts before the Leave button is focused.
        flushSync(() => closeEndMeetingConfirmation(closeConfirmation));
        leaveButtonRef.current?.focus();
    };

    const confirmEndMeeting = async (closeConfirmation: () => void) => {
        if (isConnectionLost) {
            returnToMeeting(closeConfirmation, 'blocked');
            return;
        }
        confirmationOpenRef.current = true;
        try {
            await withEndMeetingLoading(handleEndMeeting);
        } catch {
            // After a cancel the host has moved on, maybe into a confirmation reopened in the same place: leave it as it is.
            if (confirmationOpenRef.current) {
                returnToMeeting(closeConfirmation, 'failed');
            } else {
                notifyError('failed');
            }
            return;
        }
        if (confirmationOpenRef.current) {
            closeEndMeetingConfirmation(closeConfirmation);
        }
    };

    return { endMeetingLoading, confirmEndMeeting, closeEndMeetingConfirmation };
};
