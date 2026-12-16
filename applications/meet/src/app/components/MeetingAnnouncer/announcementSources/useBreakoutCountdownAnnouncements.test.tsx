import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';

import { AnnouncementPriority } from '@proton/components/components/liveAnnouncer/types';
import { rootReducer } from '@proton/meet/store/rootReducer';
import {
    breakoutSessionFetched,
    currentBreakoutRoomChanged,
    startBreakoutCountdown,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import { SECOND } from '@proton/shared/lib/constants';

import { useBreakoutCountdownAnnouncements } from './useBreakoutCountdownAnnouncements';

const announce = vi.fn();

vi.mock('@proton/components/components/liveAnnouncer/useAnnounce', () => ({ useAnnounce: () => announce }));

const ROOM_A = 'ABCDEFGHJK-0A1B2C';
const NOW_SECONDS = 1_700_000_000;

const setup = ({ secondsLeft, currentRoomName }: { secondsLeft: number; currentRoomName: string | null }) => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(
        breakoutSessionFetched({
            state: 'Open',
            rooms: [{ roomName: ROOM_A, label: 'Design' }],
            allowReturnToMain: true,
            returnBy: NOW_SECONDS + secondsLeft,
            myRoomName: ROOM_A,
            assignments: null,
        })
    );
    store.dispatch(currentBreakoutRoomChanged(currentRoomName));
    store.dispatch(startBreakoutCountdown());

    renderHook(() => useBreakoutCountdownAnnouncements(), {
        wrapper: ({ children }) => (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        ),
    });
};

const advanceSeconds = (seconds: number) => {
    act(() => {
        vi.advanceTimersByTime(seconds * SECOND);
    });
};

const announcedMessages = () => announce.mock.calls.map(([message]) => message);

describe('useBreakoutCountdownAnnouncements', () => {
    beforeEach(() => {
        announce.mockClear();
        vi.useFakeTimers({ now: NOW_SECONDS * SECOND });
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('announces once the start of the last minute and once its last 10 seconds in a breakout room', () => {
        setup({ secondsLeft: 90, currentRoomName: ROOM_A });

        advanceSeconds(29);
        expect(announce).not.toHaveBeenCalled();

        advanceSeconds(1);
        expect(announce).toHaveBeenCalledWith('Breakout rooms close in less than a minute', {
            dedupeKey: 'breakout-countdown-60',
            priority: AnnouncementPriority.High,
        });

        advanceSeconds(49);
        expect(announcedMessages()).toEqual(['Breakout rooms close in less than a minute']);

        advanceSeconds(1);
        expect(announce).toHaveBeenLastCalledWith('Breakout rooms close in less than 10 seconds', {
            dedupeKey: 'breakout-countdown-10',
            priority: AnnouncementPriority.High,
        });

        advanceSeconds(20);
        expect(announcedMessages()).toEqual([
            'Breakout rooms close in less than a minute',
            'Breakout rooms close in less than 10 seconds',
        ]);
    });

    it('announces the last minute as soon as the host closes the rooms', () => {
        setup({ secondsLeft: 60, currentRoomName: ROOM_A });

        expect(announcedMessages()).toEqual(['Breakout rooms close in less than a minute']);
    });

    it('announces the latest threshold reached once when the participant arrives in the last minute', () => {
        setup({ secondsLeft: 30, currentRoomName: ROOM_A });

        advanceSeconds(20);

        expect(announcedMessages()).toEqual([
            'Breakout rooms close in less than a minute',
            'Breakout rooms close in less than 10 seconds',
        ]);
    });

    it('announces the countdown in the main room too', () => {
        setup({ secondsLeft: 90, currentRoomName: null });

        advanceSeconds(30);
        advanceSeconds(50);

        expect(announcedMessages()).toEqual([
            'Breakout rooms close in less than a minute',
            'Breakout rooms close in less than 10 seconds',
        ]);
    });
});
