import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NotificationsChildren from '@proton/components/containers/notifications/Children';
import NotificationsProvider from '@proton/components/containers/notifications/Provider';
import {
    participantsReducer,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import {
    setSortedParticipantIdentities,
    sortedParticipantsReducer,
} from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { screenShareStatusReducer, setParticipantScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { PopUpControls, setPopupStateValue, uiStateReducer } from '@proton/meet/store/slices/uiStateSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import type { MeetContextValues } from '../../contexts/MeetContext';
import { MeetContext } from '../../contexts/MeetContext';
import { WHITEBOARD_ATTRIBUTE, WHITEBOARD_HOLDER_VALUE } from '../../hooks/whiteboard/whiteboardHolders';
import type { WhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { endWhiteboardSession, setWhiteboardSession } from '../../hooks/whiteboard/whiteboardSession';
import { LeaveMeetingPopup } from './LeaveMeetingPopup';

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: () => false,
}));

let remoteParticipants = new Map<string, { identity: string; attributes: Record<string, string> }>();

vi.mock('@livekit/components-react', () => ({
    useRoomContext: () => ({ remoteParticipants }),
}));

const holdWhiteboard = (elements: { id: string; isDeleted: boolean }[]) =>
    setWhiteboardSession({ sync: { getElements: () => elements }, dispose: () => {} } as unknown as WhiteboardSession);

const drawnShape = { id: 'shape', isDeleted: false };

const joinRemoteParticipant = (identity: string, { holdsWhiteboard }: { holdsWhiteboard: boolean }) => {
    remoteParticipants.set(identity, {
        identity,
        attributes: holdsWhiteboard ? { [WHITEBOARD_ATTRIBUTE]: WHITEBOARD_HOLDER_VALUE } : {},
    });
};

afterEach(() => {
    endWhiteboardSession();
    remoteParticipants = new Map();
});

// ModalTwo renders <dialog> without `open` and shows it through the app's CSS, which happy-dom does not load,
// so happy-dom's default `display: none` for a <dialog> without `open` would hide it from role queries.
beforeAll(() => {
    const style = document.createElement('style');
    style.textContent = 'dialog { display: block; }';
    document.head.appendChild(style);
});

const reconnectedReason = 'You can end the meeting for everyone once you’re reconnected.';

const renderOpenPopup = ({
    isConnectionLost = false,
    handleEndMeeting = vi.fn().mockResolvedValue(undefined),
    popup = PopUpControls.LeaveMeeting,
    screenSharing = false,
    participantIdentities = [],
}: {
    isConnectionLost?: boolean;
    handleEndMeeting?: MeetContextValues['handleEndMeeting'];
    popup?: PopUpControls | null;
    screenSharing?: boolean;
    participantIdentities?: string[];
} = {}) => {
    const store = configureStore({
        reducer: {
            ...uiStateReducer,
            ...participantsReducer,
            ...sortedParticipantsReducer,
            ...screenShareStatusReducer,
        },
    });
    if (screenSharing) {
        store.dispatch(setLocalParticipantIdentity('local'));
        store.dispatch(setParticipantScreenShare('local'));
    }
    store.dispatch(setSortedParticipantIdentities(participantIdentities));
    if (popup) {
        store.dispatch(setPopupStateValue({ popup, value: true }));
    }
    const handleLeave = vi.fn();

    const meetContextValue: MeetContextValues = {
        handleLeave,
        handleEndMeeting,
        handleMeetingExpired: vi.fn(),
        startScreenShare: vi.fn(),
        stopScreenShare: vi.fn(),
        handleMeetingLockToggle: vi.fn(),
        assignHost: vi.fn(),
        getKeychainIndexInformation: vi.fn(),
        getDecryptionKey: vi.fn(),
        isConnectionLost,
    };

    render(
        <Provider context={ProtonStoreContext} store={store}>
            <NotificationsProvider>
                <MeetContext.Provider value={meetContextValue}>
                    <LeaveMeetingPopup />
                </MeetContext.Provider>
                <NotificationsChildren />
            </NotificationsProvider>
        </Provider>
    );

    return { handleLeave };
};

describe('LeaveMeetingPopup', () => {
    it('blocks ending the meeting for all and says why while the connection is lost', () => {
        renderOpenPopup({ isConnectionLost: true });

        const endMeetingButton = screen.getByRole('button', { name: 'End meeting for all' });
        expect(endMeetingButton).toBeDisabled();
        expect(endMeetingButton).toHaveAccessibleDescription(reconnectedReason);
        expect(screen.getByRole('button', { name: 'Leave meeting' })).toBeEnabled();
    });

    it('lets the host end the meeting for all while connected', () => {
        renderOpenPopup({ isConnectionLost: false });

        expect(screen.getByRole('button', { name: 'End meeting for all' })).toBeEnabled();
        expect(screen.queryByText(reconnectedReason)).not.toBeInTheDocument();
    });

    it('tells the host the meeting could not be ended without leaving when ending fails', async () => {
        const { handleLeave } = renderOpenPopup({
            handleEndMeeting: vi.fn().mockRejectedValue(new Error('Network error')),
        });

        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        await userEvent.click(screen.getByRole('button', { name: 'End meeting' }));

        expect(
            await screen.findByText('The meeting could not be ended. Check your connection and try again.')
        ).toBeInTheDocument();
        expect(handleLeave).not.toHaveBeenCalled();
    });

    it('moves focus to the Leave button when ending the meeting fails', async () => {
        renderOpenPopup({ handleEndMeeting: vi.fn().mockRejectedValue(new Error('Network error')) });

        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        await userEvent.click(screen.getByRole('button', { name: 'End meeting' }));

        await vi.waitFor(() => expect(screen.queryByText('End the meeting for everyone?')).not.toBeInTheDocument());
        expect(screen.getByRole('button', { name: 'Leave Meeting' })).toHaveFocus();
    });

    it('leaves focus where the host moved it when ending fails after they cancelled', async () => {
        let rejectEnd: (error: Error) => void = () => {};
        renderOpenPopup({
            handleEndMeeting: vi.fn(() => new Promise<void>((_, reject) => (rejectEnd = reject))),
        });
        const elsewhere = document.body.appendChild(document.createElement('input'));

        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        await userEvent.click(screen.getByRole('button', { name: 'End meeting' }));
        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        elsewhere.focus();
        rejectEnd(new Error('Network error'));

        expect(
            await screen.findByText('The meeting could not be ended. Check your connection and try again.')
        ).toBeInTheDocument();
        expect(elsewhere).toHaveFocus();
        elsewhere.remove();
    });

    it('leaves a leave confirmation opened after cancelling alone when the cancelled end fails', async () => {
        let rejectEnd: (error: Error) => void = () => {};
        const { handleLeave } = renderOpenPopup({
            screenSharing: true,
            handleEndMeeting: vi.fn(() => new Promise<void>((_, reject) => (rejectEnd = reject))),
        });

        await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));
        await userEvent.click(screen.getByRole('button', { name: 'End meeting' }));
        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));
        expect(screen.getByText('Leave meeting and stop sharing?')).toBeInTheDocument();
        rejectEnd(new Error('Network error'));

        expect(
            await screen.findByText('The meeting could not be ended. Check your connection and try again.')
        ).toBeInTheDocument();
        expect(screen.getByText('Leave meeting and stop sharing?')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Leave Meeting' })).not.toHaveFocus();
        expect(handleLeave).not.toHaveBeenCalled();
    });

    it('does not end the meeting and says why when the connection is lost while the confirmation is open', async () => {
        const handleEndMeeting = vi.fn();
        renderOpenPopup({ isConnectionLost: true, handleEndMeeting, popup: PopUpControls.EndMeeting });

        await userEvent.click(screen.getByRole('button', { name: 'End meeting' }));

        expect(handleEndMeeting).not.toHaveBeenCalled();
        expect(await screen.findByText(reconnectedReason)).toBeInTheDocument();
        expect(screen.queryByText('End the meeting for everyone?')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Leave Meeting' })).toHaveFocus();
    });

    describe('with content on the whiteboard', () => {
        const leaveAndDeleteTitle = 'Leave and delete the whiteboard?';

        it('warns the participant alone in the meeting that leaving deletes the whiteboard', async () => {
            holdWhiteboard([drawnShape]);
            const { handleLeave } = renderOpenPopup({ popup: null, participantIdentities: ['local'] });

            await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));

            const dialog = screen.getByRole('dialog', { name: leaveAndDeleteTitle });
            expect(dialog).toHaveAccessibleDescription(
                'You’re the last one in the meeting. When you leave, the whiteboard will be deleted.'
            );
            await userEvent.click(within(dialog).getByRole('button', { name: 'Leave meeting' }));
            expect(handleLeave).toHaveBeenCalled();
        });

        it('warns the last participant holding the whiteboard while others stay in the meeting', async () => {
            holdWhiteboard([drawnShape]);
            joinRemoteParticipant('remote', { holdsWhiteboard: false });
            const { handleLeave } = renderOpenPopup({ popup: null, participantIdentities: ['local', 'remote'] });

            await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));

            const dialog = screen.getByRole('dialog', { name: leaveAndDeleteTitle });
            expect(dialog).toHaveAccessibleDescription(
                'You’re the last one with the whiteboard. When you leave, it will be deleted.'
            );
            await userEvent.click(within(dialog).getByRole('button', { name: 'Stay in meeting' }));
            expect(screen.queryByRole('dialog', { name: leaveAndDeleteTitle })).not.toBeInTheDocument();
            expect(handleLeave).not.toHaveBeenCalled();
        });

        it('warns when leaving from the host leave options', async () => {
            holdWhiteboard([drawnShape]);
            renderOpenPopup({ participantIdentities: ['local', 'remote'] });

            await userEvent.click(screen.getByRole('button', { name: 'Leave meeting' }));

            expect(screen.getByRole('dialog', { name: leaveAndDeleteTitle })).toBeInTheDocument();
        });

        it('asks the usual question when another participant still holds the whiteboard', async () => {
            holdWhiteboard([drawnShape]);
            joinRemoteParticipant('remote', { holdsWhiteboard: true });
            renderOpenPopup({ popup: null, participantIdentities: ['local', 'remote'] });

            await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));

            expect(screen.getByRole('dialog', { name: 'Are you sure you want to leave?' })).toBeInTheDocument();
        });

        it('shows the whiteboard warning instead of the screen share warning', async () => {
            holdWhiteboard([drawnShape]);
            joinRemoteParticipant('remote', { holdsWhiteboard: false });
            const { handleLeave } = renderOpenPopup({
                popup: null,
                screenSharing: true,
                participantIdentities: ['local', 'remote'],
            });

            await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));

            expect(screen.queryByRole('dialog', { name: 'Leave meeting and stop sharing?' })).not.toBeInTheDocument();
            const dialog = screen.getByRole('dialog', { name: leaveAndDeleteTitle });
            await userEvent.click(within(dialog).getByRole('button', { name: 'Leave meeting' }));
            expect(handleLeave).toHaveBeenCalled();
        });

        it('tells the host ending the meeting that the whiteboard will be deleted', async () => {
            holdWhiteboard([drawnShape]);
            joinRemoteParticipant('remote', { holdsWhiteboard: true });
            const handleEndMeeting = vi.fn().mockResolvedValue(undefined);
            renderOpenPopup({ handleEndMeeting, participantIdentities: ['local', 'remote'] });

            await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));

            const dialog = screen.getByRole('dialog', { name: 'End meeting for everyone?' });
            expect(dialog).toHaveAccessibleDescription(
                'The meeting will end for all participants, and the whiteboard will be deleted.'
            );
            await userEvent.click(within(dialog).getByRole('button', { name: 'End meeting' }));
            expect(handleEndMeeting).toHaveBeenCalled();
        });

        it('shows the whiteboard end warning instead of the screen share one to a sharing host', async () => {
            holdWhiteboard([drawnShape]);
            renderOpenPopup({ screenSharing: true, participantIdentities: ['local', 'remote'] });

            await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));

            expect(screen.getByRole('dialog', { name: 'End meeting for everyone?' })).toHaveAccessibleDescription(
                'The meeting will end for all participants, and the whiteboard will be deleted.'
            );
        });
    });

    describe('without content on the whiteboard', () => {
        it('asks the usual question when every shape was deleted', async () => {
            holdWhiteboard([{ id: 'erased', isDeleted: true }]);
            renderOpenPopup({ popup: null, participantIdentities: ['local'] });

            await userEvent.click(screen.getByRole('button', { name: 'Leave Meeting' }));

            expect(screen.getByRole('dialog', { name: 'Are you sure you want to leave?' })).toBeInTheDocument();
        });

        it('keeps the usual end meeting copy when nobody holds the whiteboard', async () => {
            renderOpenPopup();

            await userEvent.click(screen.getByRole('button', { name: 'End meeting for all' }));

            expect(screen.getByRole('dialog', { name: 'End the meeting for everyone?' })).toHaveAccessibleDescription(
                'This will end the meeting for all participants.'
            );
        });
    });
});
