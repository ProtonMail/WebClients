import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';

import { rootReducer } from '@proton/meet/store/rootReducer';
import {
    breakoutSessionFetched,
    breakoutSwitchFinished,
    breakoutSwitchStarted,
    currentBreakoutRoomChanged,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import { roomJoined, setJoinedRoom, setReconnectionFailed } from '@proton/meet/store/slices/connectionSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { useBreakoutRoomAnnouncements } from './useBreakoutRoomAnnouncements';

const announce = vi.fn();

vi.mock('@proton/components/components/liveAnnouncer/useAnnounce', () => ({ useAnnounce: () => announce }));

const ROOM_A = 'ABCDEFGHJK-0A1B2C';

const setup = (currentRoomName: string | null) => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(roomJoined());
    store.dispatch(
        breakoutSessionFetched({
            state: 'Open',
            rooms: [{ roomName: ROOM_A, label: 'Design' }],
            allowReturnToMain: true,
            returnBy: null,
            myRoomName: ROOM_A,
            assignments: null,
        })
    );
    store.dispatch(currentBreakoutRoomChanged(currentRoomName));

    renderHook(() => useBreakoutRoomAnnouncements(), {
        wrapper: ({ children }) => (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        ),
    });

    const switchRoom = (targetRoomName: string | null, reachedRoomName: string | null) => {
        act(() => {
            store.dispatch(breakoutSwitchStarted(targetRoomName));
        });
        act(() => {
            store.dispatch(currentBreakoutRoomChanged(reachedRoomName));
        });
        act(() => {
            store.dispatch(breakoutSwitchFinished());
        });
    };

    return { store, switchRoom };
};

describe('useBreakoutRoomAnnouncements', () => {
    beforeEach(() => {
        announce.mockClear();
    });

    it('names the breakout room once the switch to it is over', () => {
        const { switchRoom } = setup(null);

        switchRoom(ROOM_A, ROOM_A);

        expect(announce).toHaveBeenCalledTimes(1);
        expect(announce).toHaveBeenCalledWith('You’re in Design', { politeness: 'polite' });
    });

    it('says the participant is back in the main room once the switch back is over', () => {
        const { switchRoom } = setup(ROOM_A);

        switchRoom(null, null);

        expect(announce).toHaveBeenCalledWith('You’re back in the main room', { politeness: 'polite' });
    });

    it('says the participant is in the main room when the breakout room could not be reached', () => {
        const { switchRoom } = setup(null);

        switchRoom(ROOM_A, null);

        expect(announce).toHaveBeenCalledTimes(1);
        expect(announce).toHaveBeenCalledWith('You’re back in the main room', { politeness: 'polite' });
    });

    it('announces nothing when the switch ended with the connection lost', () => {
        const { store } = setup(null);

        act(() => {
            store.dispatch(breakoutSwitchStarted(ROOM_A));
        });
        act(() => {
            store.dispatch(currentBreakoutRoomChanged(ROOM_A));
            store.dispatch(setReconnectionFailed(true));
            store.dispatch(setJoinedRoom(false));
        });
        act(() => {
            store.dispatch(breakoutSwitchFinished());
        });

        expect(announce).not.toHaveBeenCalled();
    });

    it('announces nothing before the switch is over', () => {
        const { store } = setup(null);

        act(() => {
            store.dispatch(breakoutSwitchStarted(ROOM_A));
            store.dispatch(currentBreakoutRoomChanged(ROOM_A));
        });

        expect(announce).not.toHaveBeenCalled();
    });
});
