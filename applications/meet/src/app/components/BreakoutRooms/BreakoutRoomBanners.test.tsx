import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { rootReducer } from '@proton/meet/store/rootReducer';
import {
    breakoutMetadataReceived,
    breakoutSessionFetched,
    breakoutSwitchFinished,
    breakoutSwitchStarted,
    currentBreakoutRoomChanged,
    selectBreakoutLeftRoomName,
    startBreakoutCountdown,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import type { BreakoutSession, DecryptedBreakoutMetadata } from '@proton/meet/utils/breakoutRooms';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import { SECOND } from '@proton/shared/lib/constants';

import { MEETING_CONTROLS_TOOLBAR_ID } from '../../constants';
import { BreakoutRoomBanners } from './BreakoutRoomBanners';
import { BreakoutSwitchOverlay } from './BreakoutSwitchOverlay';

const serverClock = vi.hoisted(() => ({ offsetMs: 0 }));
vi.mock('@proton/meet/utils/serverNow', () => ({ getServerNow: () => Date.now() + serverClock.offsetMs }));

const ROOM_A = 'ABCDEFGHJK-0A1B2C';
const NOW_SECONDS = 1_700_000_000;

const session = (overrides: Partial<BreakoutSession> = {}): BreakoutSession => ({
    state: 'Open',
    rooms: [{ roomName: ROOM_A, label: 'Design' }],
    allowReturnToMain: true,
    returnBy: null,
    myRoomName: ROOM_A,
    assignments: null,
    ...overrides,
});

const renderBanners = (breakoutSession: BreakoutSession, currentRoomName: string | null = ROOM_A) => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(breakoutSessionFetched(breakoutSession));
    store.dispatch(currentBreakoutRoomChanged(currentRoomName));
    store.dispatch(startBreakoutCountdown());

    render(
        <Provider context={ProtonStoreContext} store={store}>
            <div id={MEETING_CONTROLS_TOOLBAR_ID}>
                <button type="button" tabIndex={0}>
                    Microphone
                </button>
            </div>
            <button type="button">Chat</button>
            <BreakoutRoomBanners />
            <BreakoutSwitchOverlay />
        </Provider>
    );

    return store;
};

const metadata = (publishedAt: number, announcementId?: string): DecryptedBreakoutMetadata => ({
    state: 'Open',
    rooms: [{ roomName: ROOM_A, label: 'Design' }],
    allowReturnToMain: true,
    returnBy: null,
    announcement: announcementId ? { id: announcementId, message: 'Wrap up', sentAtMs: publishedAt } : null,
    publishedAt,
});

describe('BreakoutRoomBanners', () => {
    afterEach(() => {
        vi.useRealTimers();
        serverClock.offsetMs = 0;
    });

    it('names the breakout room the participant is in', () => {
        renderBanners(session());

        expect(screen.getByText('You’re in Design')).toBeInTheDocument();
    });

    it('lets a participant return to the main room when the host allows it', async () => {
        const store = renderBanners(session());

        await userEvent.click(screen.getByRole('button', { name: 'Return to main room' }));

        expect(selectBreakoutLeftRoomName(store.getState())).toBe(ROOM_A);
    });

    it('does not let a participant return to the main room when the host does not allow it', () => {
        renderBanners(session({ allowReturnToMain: false }));

        expect(screen.queryByRole('button', { name: 'Return to main room' })).not.toBeInTheDocument();
    });

    it('lets a host return to the main room even when participants cannot', () => {
        renderBanners(session({ allowReturnToMain: false, assignments: {} }));

        expect(screen.getByRole('button', { name: 'Return to main room' })).toBeInTheDocument();
    });

    it('shows a host announcement until it is dismissed', async () => {
        const store = renderBanners(session());
        act(() => {
            store.dispatch(breakoutMetadataReceived(metadata(1000)));
            store.dispatch(breakoutMetadataReceived(metadata(2000, 'first')));
        });

        expect(screen.getByText('Wrap up')).toBeInTheDocument();

        await userEvent.click(screen.getByRole('button', { name: 'Dismiss message from the host' }));

        expect(screen.queryByText('Wrap up')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Microphone' })).toHaveFocus();
    });

    it('counts down the last minute in a breakout room', () => {
        vi.useFakeTimers({ now: NOW_SECONDS * SECOND });
        renderBanners(session({ returnBy: NOW_SECONDS + 90 }));

        act(() => {
            vi.advanceTimersByTime(29 * SECOND);
        });
        expect(screen.queryByText(/Breakout rooms close in/)).not.toBeInTheDocument();

        act(() => {
            vi.advanceTimersByTime(SECOND);
        });
        expect(screen.getByText('Breakout rooms close in 1:00')).toBeInTheDocument();

        act(() => {
            vi.advanceTimersByTime(18 * SECOND);
        });
        expect(screen.getByText('Breakout rooms close in 0:42')).toBeInTheDocument();

        act(() => {
            vi.advanceTimersByTime(42 * SECOND);
        });
        expect(screen.queryByText(/Breakout rooms close in/)).not.toBeInTheDocument();
    });

    it('counts down by the server clock when the device clock is behind it', () => {
        vi.useFakeTimers({ now: NOW_SECONDS * SECOND });
        serverClock.offsetMs = 30 * SECOND;
        renderBanners(session({ returnBy: NOW_SECONDS + 90 }));

        expect(screen.getByText('Breakout rooms close in 1:00')).toBeInTheDocument();

        act(() => {
            vi.advanceTimersByTime(SECOND);
        });
        expect(screen.getByText('Breakout rooms close in 0:59')).toBeInTheDocument();
    });

    it('shows the countdown in the main room too', () => {
        vi.useFakeTimers({ now: NOW_SECONDS * SECOND });
        renderBanners(session({ returnBy: NOW_SECONDS + 30 }), null);

        act(() => {
            vi.advanceTimersByTime(SECOND);
        });
        expect(screen.getByText('Breakout rooms close in 0:29')).toBeInTheDocument();
    });

    it('covers the room switch with a message naming where the participant goes', () => {
        const store = renderBanners(session(), null);

        act(() => {
            store.dispatch(breakoutSwitchStarted(ROOM_A));
        });
        expect(screen.getByText('Moving to Design…')).toBeInTheDocument();

        act(() => {
            store.dispatch(breakoutSwitchStarted(null));
        });
        expect(screen.getByText('Returning to the main room…')).toBeInTheDocument();
    });

    it('holds focus on the switch screen, then moves it to the meeting controls once the return button is gone', async () => {
        const store = renderBanners(session());
        await userEvent.click(screen.getByRole('button', { name: 'Return to main room' }));

        act(() => {
            store.dispatch(breakoutSwitchStarted(null));
        });
        expect(document.activeElement).toHaveTextContent('Returning to the main room…');

        act(() => {
            store.dispatch(currentBreakoutRoomChanged(null));
            store.dispatch(breakoutSwitchFinished());
        });
        expect(screen.queryByRole('button', { name: 'Return to main room' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Microphone' })).toHaveFocus();
    });

    it('gives focus back to the control that had it before the switch when it is still there', async () => {
        const store = renderBanners(session(), null);
        await userEvent.click(screen.getByRole('button', { name: 'Chat' }));

        act(() => {
            store.dispatch(breakoutSwitchStarted(ROOM_A));
        });
        act(() => {
            store.dispatch(currentBreakoutRoomChanged(ROOM_A));
            store.dispatch(breakoutSwitchFinished());
        });

        expect(screen.getByRole('button', { name: 'Chat' })).toHaveFocus();
    });
});
