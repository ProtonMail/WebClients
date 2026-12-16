import { Provider } from 'react-redux';

import { type UnknownAction, configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';

import { rootReducer } from '@proton/meet/store/rootReducer';
import {
    breakoutMetadataReceived,
    breakoutRoomLeft,
    breakoutRoomVisited,
    breakoutSessionFetched,
    breakoutSwitchFinished,
    breakoutSwitchStarted,
    currentBreakoutRoomChanged,
    selectCurrentBreakoutRoomName,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import { roomJoined, setReconnectionFailed } from '@proton/meet/store/slices/connectionSlice';
import {
    mergeParticipantsMap,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import type { BreakoutSession } from '@proton/meet/utils/breakoutRooms';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import { SECOND } from '@proton/shared/lib/constants';

import { useBreakoutRoomsController } from './useBreakoutRoomsController';

const flags = vi.hoisted(() => ({ enabled: true }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => flags.enabled }));

const serverClock = vi.hoisted(() => ({ offsetMs: 0 }));
vi.mock('@proton/meet/utils/serverNow', () => ({ getServerNow: () => Date.now() + serverClock.offsetMs }));

const ROOM_A = 'ABCDEFGHJK-0A1B2C';
const ROOM_B = 'ABCDEFGHJK-3D4E5F';
const NOW_MS = 1_700_000_000 * SECOND;

const session = (overrides: Partial<BreakoutSession> = {}): BreakoutSession => ({
    state: 'Open',
    rooms: [
        { roomName: ROOM_A, label: 'Design' },
        { roomName: ROOM_B, label: 'Marketing' },
    ],
    allowReturnToMain: true,
    returnBy: null,
    myRoomName: null,
    assignments: null,
    ...overrides,
});

const setup = ({ refusedRoomNames = [] }: { refusedRoomNames?: string[] } = {}) => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(roomJoined());

    // Plays useMeetingConnection: a refused breakout room is given up for the main room. A switch loop ends as
    // the Connection lost modal would, so a regression fails the test instead of hanging it.
    const switchRoom = vi.fn(async (roomName: string | null) => {
        if (switchRoom.mock.calls.length > 10) {
            store.dispatch(setReconnectionFailed(true));
            return;
        }
        store.dispatch(breakoutSwitchStarted(roomName));
        if (roomName !== null && refusedRoomNames.includes(roomName)) {
            store.dispatch(currentBreakoutRoomChanged(null));
            store.dispatch(breakoutRoomLeft(roomName));
        } else {
            store.dispatch(currentBreakoutRoomChanged(roomName));
        }
        store.dispatch(breakoutSwitchFinished());
    });

    renderHook(() => useBreakoutRoomsController({ switchRoom }), {
        wrapper: ({ children }) => (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        ),
    });

    return { store, switchRoom };
};

describe('useBreakoutRoomsController', () => {
    beforeEach(() => {
        flags.enabled = true;
        vi.useFakeTimers({ now: NOW_MS });
    });

    afterEach(() => {
        serverClock.offsetMs = 0;
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('moves a participant to the room they are assigned to, and to the next one when they are moved', async () => {
        const { store, switchRoom } = setup();

        await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A }))));
        expect(switchRoom).toHaveBeenLastCalledWith(ROOM_A);

        await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_B }))));
        expect(switchRoom).toHaveBeenLastCalledWith(ROOM_B);
        expect(switchRoom).toHaveBeenCalledTimes(2);
    });

    it('takes a participant who went back early to the main room, and leaves them there', async () => {
        const { store, switchRoom } = setup();
        await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A }))));

        await act(async () => store.dispatch(breakoutRoomLeft(ROOM_A)));
        await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A }))));

        expect(switchRoom.mock.calls).toEqual([[ROOM_A], [null]]);
    });

    it('brings everyone back at the moment picked within the last 10 seconds before ReturnBy', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.5);
        const returnBy = NOW_MS / SECOND + 60;
        const { store, switchRoom } = setup();
        await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A, returnBy }))));
        switchRoom.mockClear();

        await act(async () => vi.advanceTimersByTime(55 * SECOND - 1));
        expect(switchRoom).not.toHaveBeenCalled();

        await act(async () => vi.advanceTimersByTime(1));
        expect(switchRoom).toHaveBeenCalledWith(null);
    });

    it('times the return on the server clock when the local clock is ahead', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.5);
        serverClock.offsetMs = -30 * SECOND;
        const returnBy = (NOW_MS + serverClock.offsetMs) / SECOND + 60;
        const { store, switchRoom } = setup();
        await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A, returnBy }))));
        expect(switchRoom.mock.calls).toEqual([[ROOM_A]]);

        await act(async () => vi.advanceTimersByTime(55 * SECOND - 1));
        expect(switchRoom.mock.calls).toEqual([[ROOM_A]]);

        await act(async () => vi.advanceTimersByTime(1));
        expect(switchRoom).toHaveBeenLastCalledWith(null);
    });

    it('still brings the participant back when the server clock moves back while the return timer runs', async () => {
        vi.spyOn(Math, 'random').mockReturnValue(0.5);
        const returnBy = NOW_MS / SECOND + 60;
        const { store, switchRoom } = setup();
        await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A, returnBy }))));
        switchRoom.mockClear();
        serverClock.offsetMs = -5;

        await act(async () => vi.advanceTimersByTime(55 * SECOND));
        expect(switchRoom).not.toHaveBeenCalled();

        await act(async () => vi.advanceTimersByTime(5));
        expect(switchRoom).toHaveBeenCalledWith(null);
    });

    it('takes a host to the room they visit and back to the main room', async () => {
        const { store, switchRoom } = setup();
        store.dispatch(setLocalParticipantIdentity('host'));
        store.dispatch(
            mergeParticipantsMap({ host: { ParticipantUUID: 'host', EncryptedDisplayName: '', IsHost: 1 } })
        );
        await act(async () => store.dispatch(breakoutSessionFetched(session())));
        expect(switchRoom).not.toHaveBeenCalled();

        await act(async () => store.dispatch(breakoutRoomVisited(ROOM_B)));
        await act(async () => store.dispatch(breakoutRoomVisited(null)));

        expect(switchRoom.mock.calls).toEqual([[ROOM_B], [null]]);
    });

    it('does not call the switch again when it returned without changing anything, as during a leave', async () => {
        const { store, switchRoom } = setup();
        switchRoom.mockImplementation(async () => {
            if (switchRoom.mock.calls.length > 10) {
                store.dispatch(setReconnectionFailed(true));
            }
        });

        await act(async () => {
            store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A })));
        });

        expect(switchRoom).toHaveBeenCalledTimes(1);
        expect(selectCurrentBreakoutRoomName(store.getState())).toBeNull();
    });

    it('does not move anyone while the flag is off', async () => {
        flags.enabled = false;
        const { store, switchRoom } = setup();

        await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A }))));

        expect(switchRoom).not.toHaveBeenCalled();
    });
    describe('room the client ends in, by state and event', () => {
        type Store = ReturnType<typeof setup>['store'];
        type Step = (store: Store, switchRoom: (roomName: string | null) => Promise<void>) => unknown;

        const fetched =
            (myRoomName: string | null): Step =>
            (store) =>
                store.dispatch(breakoutSessionFetched(session({ myRoomName })));
        const dispatched =
            (action: UnknownAction): Step =>
            (store) =>
                store.dispatch(action);
        // What useRoomEventHandlers does on ROOM_DELETED or PARTICIPANT_REMOVED in a breakout room
        const removedFromCurrentRoom: Step = (store, switchRoom) => {
            const roomName = selectCurrentBreakoutRoomName(store.getState());
            if (roomName !== null) {
                store.dispatch(breakoutRoomLeft(roomName));
                void switchRoom(null);
            }
        };
        // What the return button of BreakoutRoomBanners does
        const returnEarlyClicked: Step = (store) => {
            const roomName = selectCurrentBreakoutRoomName(store.getState());
            if (roomName !== null) {
                store.dispatch(breakoutRoomLeft(roomName));
            }
        };
        const asHost: Step = (store) => {
            store.dispatch(setLocalParticipantIdentity('host'));
            store.dispatch(
                mergeParticipantsMap({ host: { ParticipantUUID: 'host', EncryptedDisplayName: '', IsHost: 1 } })
            );
        };
        const returnBy = NOW_MS / SECOND + 60;

        const states: Record<string, Step[]> = {
            'in main, no session': [],
            'in main, unassigned': [fetched(null)],
            'in breakout A, assigned': [fetched(ROOM_A)],
            'in main, returned early from A': [fetched(ROOM_A), returnEarlyClicked],
            'in main, removed from A': [fetched(ROOM_A), removedFromCurrentRoom],
            'in main, A refused': [fetched(ROOM_A)],
            'host in main': [asHost, fetched(null)],
            'host visiting A': [asHost, fetched(null), dispatched(breakoutRoomVisited(ROOM_A))],
            'host in main, A refused': [asHost, fetched(null), dispatched(breakoutRoomVisited(ROOM_A))],
        };

        const events: Record<string, Step[]> = {
            'fetch with A': [fetched(ROOM_A)],
            'fetch with B': [fetched(ROOM_B)],
            'fetch with no room': [fetched(null)],
            'fetch with no room, then A': [fetched(null), fetched(ROOM_A)],
            'fetch with B, then A': [fetched(ROOM_B), fetched(ROOM_A)],
            'session closed in metadata': [dispatched(breakoutMetadataReceived(null))],
            'session closed in a fetch': [dispatched(breakoutSessionFetched(null))],
            'ROOM_DELETED or PARTICIPANT_REMOVED': [removedFromCurrentRoom],
            'return-early click': [returnEarlyClicked],
            'timed return': [
                fetched(ROOM_A),
                (store) => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A, returnBy }))),
                () => vi.advanceTimersByTime(60 * SECOND),
            ],
            'visit A': [dispatched(breakoutRoomVisited(ROOM_A))],
            'visit main': [dispatched(breakoutRoomVisited(null))],
        };

        it.each([
            ['in main, no session', 'fetch with A', ROOM_A],
            ['in main, no session', 'fetch with no room', null],
            ['in main, unassigned', 'fetch with A', ROOM_A],
            ['in main, unassigned', 'session closed in metadata', null],
            ['in breakout A, assigned', 'fetch with A', ROOM_A],
            ['in breakout A, assigned', 'fetch with B', ROOM_B],
            ['in breakout A, assigned', 'fetch with no room', null],
            ['in breakout A, assigned', 'session closed in metadata', null],
            ['in breakout A, assigned', 'session closed in a fetch', null],
            ['in breakout A, assigned', 'ROOM_DELETED or PARTICIPANT_REMOVED', null],
            ['in breakout A, assigned', 'return-early click', null],
            ['in breakout A, assigned', 'timed return', null],
            ['in main, returned early from A', 'fetch with A', null],
            ['in main, returned early from A', 'fetch with B', ROOM_B],
            ['in main, returned early from A', 'fetch with no room, then A', ROOM_A],
            ['in main, returned early from A', 'fetch with B, then A', ROOM_A],
            ['in main, removed from A', 'fetch with A', null],
            ['in main, removed from A', 'fetch with B', ROOM_B],
            ['in main, removed from A', 'fetch with no room, then A', ROOM_A],
            ['in main, A refused', 'fetch with A', null],
            ['in main, A refused', 'fetch with B', ROOM_B],
            ['in main, A refused', 'fetch with no room, then A', ROOM_A],
            ['host in main', 'visit A', ROOM_A],
            ['host visiting A', 'visit main', null],
            ['host visiting A', 'fetch with no room', ROOM_A],
            ['host visiting A', 'ROOM_DELETED or PARTICIPANT_REMOVED', null],
            ['host in main, A refused', 'fetch with no room', null],
            ['host in main, A refused', 'visit A', ROOM_A],
        ] as const)('%s, then %s: ends in %s', async (stateName, eventName, expectedRoomName) => {
            vi.spyOn(Math, 'random').mockReturnValue(0.5);
            const refusedRoomNames = stateName.endsWith('A refused') ? [ROOM_A] : [];
            const { store, switchRoom } = setup({ refusedRoomNames });

            for (const step of states[stateName]) {
                await act(async () => step(store, switchRoom));
            }
            refusedRoomNames.length = 0;
            for (const step of events[eventName]) {
                await act(async () => step(store, switchRoom));
            }

            expect(selectCurrentBreakoutRoomName(store.getState())).toBe(expectedRoomName);
        });

        it('does not go back into a room it was removed from before the next fetch answers', async () => {
            const { store, switchRoom } = setup();
            await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A }))));
            switchRoom.mockClear();

            await act(async () => removedFromCurrentRoom(store, switchRoom));

            expect(switchRoom).not.toHaveBeenCalledWith(ROOM_A);
            expect(selectCurrentBreakoutRoomName(store.getState())).toBeNull();
        });

        it('does not retry a refused room on every fetch that still assigns it', async () => {
            const { store, switchRoom } = setup({ refusedRoomNames: [ROOM_A] });

            await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A }))));
            await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A }))));

            expect(switchRoom.mock.calls).toEqual([[ROOM_A]]);
        });

        it('waits for a running switch before moving to the room a fetch asks for', async () => {
            const { store, switchRoom } = setup();
            let finishSwitch = () => {};
            switchRoom.mockImplementationOnce(
                (roomName) =>
                    new Promise<void>((resolve) => {
                        store.dispatch(breakoutSwitchStarted(roomName));
                        finishSwitch = () => {
                            store.dispatch(currentBreakoutRoomChanged(roomName));
                            store.dispatch(breakoutSwitchFinished());
                            resolve();
                        };
                    })
            );
            await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_A }))));

            await act(async () => store.dispatch(breakoutSessionFetched(session({ myRoomName: ROOM_B }))));
            expect(switchRoom.mock.calls).toEqual([[ROOM_A]]);

            await act(async () => finishSwitch());
            expect(switchRoom.mock.calls).toEqual([[ROOM_A], [ROOM_B]]);
            expect(selectCurrentBreakoutRoomName(store.getState())).toBe(ROOM_B);
        });
    });
});
