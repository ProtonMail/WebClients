import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NotificationsChildren from '@proton/components/containers/notifications/Children';
import NotificationsProvider from '@proton/components/containers/notifications/Provider';
import {
    participantsReducer,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { sortedParticipantsReducer } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { screenShareStatusReducer, setParticipantScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { PopUpControls, setPopupStateValue, uiStateReducer } from '@proton/meet/store/slices/uiStateSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import type { MeetContextValues } from '../../contexts/MeetContext';
import { MeetContext } from '../../contexts/MeetContext';
import { LeaveMeetingPopup } from './LeaveMeetingPopup';

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: () => false,
}));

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
}: {
    isConnectionLost?: boolean;
    handleEndMeeting?: MeetContextValues['handleEndMeeting'];
    popup?: PopUpControls;
    screenSharing?: boolean;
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
    store.dispatch(setPopupStateValue({ popup, value: true }));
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
});
