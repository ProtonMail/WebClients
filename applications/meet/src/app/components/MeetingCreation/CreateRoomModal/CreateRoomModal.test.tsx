import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NotificationsChildren from '@proton/components/containers/notifications/Children';
import NotificationsProvider from '@proton/components/containers/notifications/Provider';
import { TelemetryMeetDashboardEvents } from '@proton/meet/telemetry/meetTelemetry';
import { getAppHref } from '@proton/shared/lib/apps/helper';
import { APPS } from '@proton/shared/lib/constants';
import type { Meeting } from '@proton/shared/lib/interfaces/Meet';
import { WaitingRoomState } from '@proton/shared/lib/interfaces/Meet';

import { CreateRoomModal } from './CreateRoomModal';

const mocks = vi.hoisted(() => ({
    createMeeting: vi.fn(),
    saveMeetingName: vi.fn(),
    getMeetings: vi.fn(),
    sendMeetDashboardEvent: vi.fn(),
}));

vi.mock('@proton/meet/hooks/useCreateMeeting', () => ({
    useCreateMeeting: () => ({ createMeeting: mocks.createMeeting }),
}));
vi.mock('@proton/meet/hooks/useMeetingUpdates', () => ({
    useMeetingUpdates: () => ({ saveMeetingName: mocks.saveMeetingName }),
}));
vi.mock('@proton/meet/hooks/useUpdateMeetingWaitingRoom', () => ({
    useUpdateMeetingWaitingRoom: () => ({ updateMeetingWaitingRoom: vi.fn() }),
}));
vi.mock('@proton/meet/hooks/useWaitingRoomFlags', () => ({ useIsWaitingRoomCreationEnabled: () => false }));
vi.mock('@proton/meet/store/hooks/useMeetings', () => ({ useGetMeetings: () => mocks.getMeetings }));
vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    sendMeetDashboardEvent: mocks.sendMeetDashboardEvent,
}));

const room = {
    ID: 'room-id',
    MeetingName: 'Team sync',
    MeetingLinkName: 'ROOMLINK',
    Password: 'roompassword_salt',
    WaitingRoom: WaitingRoomState.DISABLED,
} as Meeting;

const allowCopy = () => Promise.resolve();
const refuseCopy = () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'));

const renderModal = (editedRoom: Meeting | null, clipboardWrite: () => Promise<void>) => {
    const user = userEvent.setup();
    const writeText = vi.fn(clipboardWrite);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const onClose = vi.fn();
    render(
        <NotificationsProvider>
            <CreateRoomModal open onClose={onClose} editedRoom={editedRoom} />
            <NotificationsChildren />
        </NotificationsProvider>
    );
    return { user, writeText, onClose };
};

const wasLinkCopiedEventSent = () =>
    mocks.sendMeetDashboardEvent.mock.calls.some(
        ([event]) => event === TelemetryMeetDashboardEvents.meeting_link_copied
    );

describe('CreateRoomModal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('creating a room', () => {
        const createRoom = async (clipboardWrite: () => Promise<void>) => {
            const { user, writeText, onClose } = renderModal(null, clipboardWrite);
            await user.type(screen.getByPlaceholderText(/Room name/), 'Team sync');
            await user.click(screen.getByText('Create and copy link'));
            return { writeText, onClose };
        };

        beforeEach(() => {
            mocks.createMeeting.mockResolvedValue({ meetingLink: '/join/id-NEWROOM#pwd-newpassword' });
        });

        it('tells the user the room exists and refreshes the list when the link cannot be copied', async () => {
            const { onClose } = await createRoom(refuseCopy);

            expect(
                await screen.findByText('Room created, but the link couldn’t be copied. Copy it from My rooms.')
            ).toBeInTheDocument();
            expect(screen.queryByText('Meeting not created. Try again.')).not.toBeInTheDocument();
            expect(mocks.getMeetings).toHaveBeenCalled();
            expect(wasLinkCopiedEventSent()).toBe(false);
            expect(onClose).toHaveBeenCalled();
        });

        it('copies the full link of the new room', async () => {
            const { writeText, onClose } = await createRoom(allowCopy);

            expect(await screen.findByText('Link copied to clipboard')).toBeInTheDocument();
            expect(writeText).toHaveBeenCalledWith(getAppHref('/join/id-NEWROOM#pwd-newpassword', APPS.PROTONMEET));
            expect(mocks.sendMeetDashboardEvent).toHaveBeenCalledWith(
                TelemetryMeetDashboardEvents.meeting_link_copied,
                { source: 'room_created' }
            );
            expect(onClose).toHaveBeenCalled();
        });

        it('shows the creation error and copies nothing when the room is not created', async () => {
            mocks.createMeeting.mockRejectedValue(new Error('offline'));

            const { writeText } = await createRoom(allowCopy);

            expect(await screen.findByText('Meeting not created. Try again.')).toBeInTheDocument();
            expect(writeText).not.toHaveBeenCalled();
        });
    });

    describe('editing a room', () => {
        const saveRoom = async (clipboardWrite: () => Promise<void>) => {
            const { user, writeText, onClose } = renderModal(room, clipboardWrite);
            await user.click(screen.getByText('Save and copy link'));
            return { writeText, onClose };
        };

        beforeEach(() => {
            mocks.saveMeetingName.mockResolvedValue(undefined);
        });

        it('starts copying the room link before the save finishes and confirms the copy once saved', async () => {
            const { promise: save, resolve: finishSave } = Promise.withResolvers<void>();
            mocks.saveMeetingName.mockReturnValue(save);

            const { writeText } = await saveRoom(allowCopy);

            expect(writeText).toHaveBeenCalledWith(getAppHref('/join/id-ROOMLINK#pwd-roompassword', APPS.PROTONMEET));
            expect(screen.queryByText('Link copied to clipboard')).not.toBeInTheDocument();

            finishSave();

            expect(await screen.findByText('Link copied to clipboard')).toBeInTheDocument();
            expect(mocks.sendMeetDashboardEvent).toHaveBeenCalledWith(
                TelemetryMeetDashboardEvents.meeting_link_copied,
                { source: 'dashboard' }
            );
        });

        it('shows the save error and reports nothing about the link when the save fails', async () => {
            mocks.saveMeetingName.mockRejectedValue(new Error('offline'));

            const { onClose } = await saveRoom(allowCopy);

            expect(await screen.findByText('Room name not updated. Try again.')).toBeInTheDocument();
            expect(screen.queryByText('Link copied to clipboard')).not.toBeInTheDocument();
            expect(screen.queryByText('Link couldn’t be copied. Copy it from My rooms.')).not.toBeInTheDocument();
            expect(wasLinkCopiedEventSent()).toBe(false);
            expect(onClose).not.toHaveBeenCalled();
        });

        it('keeps the saved name and warns when the link cannot be copied', async () => {
            const { onClose } = await saveRoom(refuseCopy);

            expect(await screen.findByText('Link couldn’t be copied. Copy it from My rooms.')).toBeInTheDocument();
            expect(screen.getByText('Room name updated')).toBeInTheDocument();
            expect(screen.queryByText('Room name not updated. Try again.')).not.toBeInTheDocument();
            expect(onClose).toHaveBeenCalled();
        });
    });
});
