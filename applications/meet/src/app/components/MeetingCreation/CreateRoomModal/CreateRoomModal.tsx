import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { useCreateMeeting } from '@proton/meet/hooks/useCreateMeeting';
import { useMeetingUpdates } from '@proton/meet/hooks/useMeetingUpdates';
import { useUpdateMeetingWaitingRoom } from '@proton/meet/hooks/useUpdateMeetingWaitingRoom';
import { useIsWaitingRoomCreationEnabled } from '@proton/meet/hooks/useWaitingRoomFlags';
import { useGetMeetings } from '@proton/meet/store/hooks/useMeetings';
import { TelemetryMeetDashboardEvents, sendMeetDashboardEvent } from '@proton/meet/telemetry/meetTelemetry';
import { PASSWORD_SEPARATOR } from '@proton/meet/utils/cryptoUtils';
import { getMeetingLink } from '@proton/meet/utils/getMeetingLink';
import { CacheType } from '@proton/redux-utilities/interface';
import { getApiErrorMessage } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { getAppHref } from '@proton/shared/lib/apps/helper';
import { APPS } from '@proton/shared/lib/constants';
import type { Meeting } from '@proton/shared/lib/interfaces/Meet';
import { MeetingType, WaitingRoomState } from '@proton/shared/lib/interfaces/Meet';

import { useNotifyError } from '../../../hooks/useNotifyError';
import { TranslucentModal } from '../../TranslucentModal/TranslucentModal';
import { getMeetingVariantFromId } from '../shared/getMeetingVariantFromId';
import { RoomForm, type RoomFormSubmit } from './RoomForm/RoomForm';

interface CreateRoomModalProps {
    open: boolean;
    onClose: () => void;
    editedRoom: Meeting | null;
}

export const CreateRoomModal = ({ open, onClose, editedRoom }: CreateRoomModalProps) => {
    const isWaitingRoomCreationEnabled = useIsWaitingRoomCreationEnabled();

    const { createMeeting } = useCreateMeeting();
    const { createNotification } = useNotifications();
    const notifyError = useNotifyError();

    const { saveMeetingName } = useMeetingUpdates();
    const { updateMeetingWaitingRoom } = useUpdateMeetingWaitingRoom();

    const getMeetings = useGetMeetings();

    const copyLink = async (meetingLink: string) => {
        try {
            await navigator.clipboard.writeText(getAppHref(meetingLink, APPS.PROTONMEET));
            return true;
        } catch {
            return false;
        }
    };

    const reportLinkCopy = (copied: boolean, source: 'room_created' | 'dashboard', copyFailedText: string) => {
        if (!copied) {
            createNotification({ type: 'warning', text: copyFailedText });
            return;
        }
        sendMeetDashboardEvent(TelemetryMeetDashboardEvents.meeting_link_copied, { source });
        createNotification({
            text: c('Notification').t`Link copied to clipboard`,
            showCloseButton: false,
        });
    };

    const onEdit: RoomFormSubmit = async ({ name, waitingRoom }) => {
        if (!editedRoom) {
            return;
        }

        const isWaitingRoomChanged =
            isWaitingRoomCreationEnabled && waitingRoom !== undefined && waitingRoom !== editedRoom.WaitingRoom;

        // Safari refuses clipboard writes once an awaited request has ended the click's user activation
        const linkCopied = copyLink(
            getMeetingLink(editedRoom.MeetingLinkName, editedRoom.Password?.split(PASSWORD_SEPARATOR)[0] ?? '')
        );

        try {
            await saveMeetingName({
                newTitle: name,
                id: editedRoom.ID,
                meetingObject: editedRoom,
            });

            if (isWaitingRoomChanged) {
                await updateMeetingWaitingRoom({
                    meetingLinkName: editedRoom.MeetingLinkName,
                    waitingRoom,
                });
            }

            void getMeetings({ cache: CacheType.None });

            const fieldsChanged = [
                name !== editedRoom.MeetingName && 'name',
                isWaitingRoomChanged && 'waitingRoom',
            ].filter(Boolean);
            sendMeetDashboardEvent(TelemetryMeetDashboardEvents.room_edited, {
                fieldsChanged: fieldsChanged.join(',') || 'none',
            });

            createNotification({
                text: c('Notification').t`Room name updated`,
                type: 'info',
            });

            reportLinkCopy(
                await linkCopied,
                'dashboard',
                c('Notification').t`Link couldn’t be copied. Copy it from My rooms.`
            );

            onClose();
        } catch (error) {
            notifyError(getApiErrorMessage(error) ?? c('Error').t`Room name not updated. Try again.`);
        }
    };

    const onSubmit: RoomFormSubmit = async ({ name, waitingRoom }) => {
        try {
            const { meetingLink } = await createMeeting({
                meetingName: name,
                type: MeetingType.PERMANENT,
                waitingRoom,
            });
            sendMeetDashboardEvent(TelemetryMeetDashboardEvents.room_created, {
                hasWaitingRoom: waitingRoom === WaitingRoomState.ENABLED,
            });

            void getMeetings({ cache: CacheType.None });

            reportLinkCopy(
                await copyLink(meetingLink),
                'room_created',
                c('Notification').t`Room created, but the link couldn’t be copied. Copy it from My rooms.`
            );
        } catch (error) {
            notifyError(getApiErrorMessage(error) ?? c('Error').t`Meeting not created. Try again.`);
        }

        onClose();
    };

    return (
        <TranslucentModal open={open} onClose={onClose}>
            <RoomForm
                variant={getMeetingVariantFromId(editedRoom?.ID)}
                onSubmit={editedRoom ? onEdit : onSubmit}
                initialName={editedRoom?.MeetingName}
                editMode={Boolean(editedRoom)}
                onClose={onClose}
                initialWaitingRoom={editedRoom?.WaitingRoom}
            />
        </TranslucentModal>
    );
};
