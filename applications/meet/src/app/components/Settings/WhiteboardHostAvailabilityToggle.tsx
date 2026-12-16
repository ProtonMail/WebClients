import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import useLoading from '@proton/hooks/useLoading';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectMeetingLinkName } from '@proton/meet/store/slices/currentMeeting';

import { SettingToggle } from '../../atoms/SettingToggle/SettingToggle';
import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { useWhiteboardAvailability } from '../../hooks/whiteboard/useWhiteboardAvailability';
import type { MeetCoreClient } from '../../wasm/MeetCoreClient';

// meet-core ships setWhiteboardAvailabilityAsHost after 1.4.2: drop this view once the client declares it.
type MeetCoreClientWithWhiteboardAvailability = MeetCoreClient &
    Partial<{ setWhiteboardAvailabilityAsHost: (meetingLinkName: string, available: boolean) => Promise<void> }>;

export const WhiteboardHostAvailabilityToggle = () => {
    const meetCoreClient: MeetCoreClientWithWhiteboardAvailability = useMeetCoreClient();
    const meetingLinkName = useMeetSelector(selectMeetingLinkName);
    const { createNotification } = useNotifications();
    const [loading, withLoading] = useLoading();
    const { isWhiteboardDisabled } = useWhiteboardAvailability();
    const available = !isWhiteboardDisabled;

    const setWhiteboardAvailability = (next: boolean) => {
        if (!meetCoreClient.setWhiteboardAvailabilityAsHost) {
            return Promise.reject(new Error('setWhiteboardAvailabilityAsHost is not available'));
        }
        return meetCoreClient.setWhiteboardAvailabilityAsHost(meetingLinkName, next);
    };

    const handleChange = () => {
        void withLoading(
            setWhiteboardAvailability(!available).catch(() => {
                createNotification({
                    type: 'error',
                    text: c('Error').t`Setting not saved. Try again.`,
                });
            })
        );
    };

    return (
        <SettingToggle
            id="whiteboard-host-availability"
            label={c('Action').t`Allow whiteboard`}
            ariaLabel={c('Alt').t`Allow whiteboard`}
            description={
                available
                    ? c('Info').t`Everyone in the meeting can use the whiteboard`
                    : c('Info').t`No one can use the whiteboard`
            }
            onChange={handleChange}
            checked={available}
            loading={loading}
        />
    );
};
