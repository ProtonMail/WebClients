import type { ReactNode } from 'react';
import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import { RoomEvent } from 'livekit-client';

import { layoutReducer } from '@proton/meet/store/slices/layoutSlice';
import {
    mergeParticipantDecryptedNameMap,
    participantsReducer,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { screenShareStatusReducer } from '@proton/meet/store/slices/screenShareStatusSlice';
import { whiteboardReducer } from '@proton/meet/store/slices/whiteboardSlice';
import type { WhiteboardSyncOptions } from '@proton/meet/whiteboard/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { MeetCoreClientContext } from '../../contexts/MeetCoreClientContext';
import { createMeetCoreClientMock } from '../../wasm/__mocks__/MeetCoreClient.mock';
import { useWhiteboardActions } from './useWhiteboardActions';
import { useWhiteboardPresence } from './useWhiteboardPresence';
import { WHITEBOARD_ATTRIBUTE, WHITEBOARD_HOLDER_VALUE } from './whiteboardHolders';

const mocks = vi.hoisted(() => ({
    room: null as unknown,
    createNotification: vi.fn(),
    announce: vi.fn(),
    createWhiteboardSync: vi.fn(),
    isWhiteboardEnabled: true,
    isConnectionLost: false,
}));

vi.mock('@livekit/components-react', () => ({
    useRoomContext: () => mocks.room,
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (name: string) => name === 'MeetWhiteboard' && mocks.isWhiteboardEnabled,
}));

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mocks.createNotification }),
}));

vi.mock('@proton/components/components/liveAnnouncer/useAnnounce', () => ({
    useAnnounce: () => mocks.announce,
}));

vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError: vi.fn() }),
}));

vi.mock('../../contexts/MeetContext', () => ({
    useMeetContext: () => ({ isConnectionLost: mocks.isConnectionLost }),
}));

vi.mock('@proton/meet/whiteboard/whiteboardModule', () => ({
    createWhiteboardSync: mocks.createWhiteboardSync,
    WhiteboardEditor: () => null,
}));

vi.mock('./createWhiteboardTransport', () => ({
    createWhiteboardTransport: () => ({ send: vi.fn(), onReceive: vi.fn(), dispose: vi.fn() }),
}));

interface FakeSync {
    options: WhiteboardSyncOptions;
    requestSync: ReturnType<typeof vi.fn>;
    setConnectionLost: ReturnType<typeof vi.fn>;
    dispose: ReturnType<typeof vi.fn>;
}

const createRoom = () => {
    const handlers = new Map<string, Set<() => void>>();
    const remoteParticipants = new Map<string, { identity: string; attributes: Record<string, string> }>();

    return {
        remoteParticipants,
        localParticipant: { identity: 'local', setAttributes: vi.fn().mockResolvedValue(undefined) },
        on: (event: string, handler: () => void) => {
            handlers.set(event, (handlers.get(event) ?? new Set()).add(handler));
        },
        off: (event: string, handler: () => void) => {
            handlers.get(event)?.delete(handler);
        },
        emit: (event: string) => {
            handlers.get(event)?.forEach((handler) => handler());
        },
        setRemoteAttributes: (identity: string, attributes: Record<string, string>) => {
            remoteParticipants.set(identity, { identity, attributes });
            handlers.get(RoomEvent.ParticipantAttributesChanged)?.forEach((handler) => handler());
        },
    };
};

const setup = ({ holdersBeforeMount = [] as string[] } = {}) => {
    vi.clearAllMocks();
    mocks.isWhiteboardEnabled = true;
    mocks.isConnectionLost = false;
    const room = createRoom();
    mocks.room = room;
    holdersBeforeMount.forEach((identity) =>
        room.remoteParticipants.set(identity, {
            identity,
            attributes: { [WHITEBOARD_ATTRIBUTE]: WHITEBOARD_HOLDER_VALUE },
        })
    );
    const syncs: FakeSync[] = [];
    mocks.createWhiteboardSync.mockImplementation((options: WhiteboardSyncOptions) => {
        const sync = {
            options,
            getElements: () => [],
            requestSync: vi.fn(),
            setConnectionLost: vi.fn(),
            dispose: vi.fn(),
        };
        syncs.push(sync);
        return sync;
    });

    const store = configureStore({
        reducer: { ...whiteboardReducer, ...layoutReducer, ...screenShareStatusReducer, ...participantsReducer },
    });
    store.dispatch(mergeParticipantDecryptedNameMap({ marina: 'Marina Norbert' }));
    const meetCoreClient = createMeetCoreClientMock();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider context={ProtonStoreContext} store={store}>
            <MeetCoreClientContext.Provider value={meetCoreClient}>{children}</MeetCoreClientContext.Provider>
        </Provider>
    );
    const { result, rerender, unmount } = renderHook(
        () => {
            useWhiteboardPresence();
            return useWhiteboardActions();
        },
        { wrapper }
    );

    const publishedAttributeValues = () =>
        room.localParticipant.setAttributes.mock.calls.map(([attributes]) => attributes[WHITEBOARD_ATTRIBUTE]);

    return {
        room,
        store,
        syncs,
        publishedAttributeValues,
        rerender,
        unmount,
        openWhiteboard: result.current.openWhiteboard,
        closeWhiteboard: result.current.closeWhiteboard,
    };
};

describe('the MeetWhiteboard flag turning off during the meeting', () => {
    it('leaves an open board open', async () => {
        const { store, syncs, publishedAttributeValues, rerender, openWhiteboard } = setup();
        await act(() => openWhiteboard());

        mocks.isWhiteboardEnabled = false;
        rerender();

        expect(syncs[0].dispose).not.toHaveBeenCalled();
        expect(publishedAttributeValues()).toEqual([WHITEBOARD_HOLDER_VALUE]);
        expect(store.getState().whiteboard.isOpen).toBe(true);
    });
});

describe('a full rejoin while the participant holds a board', () => {
    it('presents the new identity as a holder again and asks for the latest scene', async () => {
        const { room, store, syncs, publishedAttributeValues, openWhiteboard } = setup();
        await act(() => openWhiteboard());
        syncs[0].requestSync.mockClear();
        room.localParticipant.identity = 'local-after-rejoin';

        act(() => room.emit(RoomEvent.Connected));

        expect(publishedAttributeValues()).toEqual([WHITEBOARD_HOLDER_VALUE, WHITEBOARD_HOLDER_VALUE]);
        expect(syncs).toHaveLength(1);
        expect(syncs[0].requestSync).toHaveBeenCalledTimes(1);
        expect(syncs[0].dispose).not.toHaveBeenCalled();
        expect(store.getState().whiteboard.isOpen).toBe(true);
    });

    it('presents the new identity as a holder again while the board is closed but kept', async () => {
        const { room, syncs, publishedAttributeValues, openWhiteboard, closeWhiteboard } = setup();
        await act(() => openWhiteboard());
        act(() => closeWhiteboard());
        syncs[0].requestSync.mockClear();
        room.localParticipant.identity = 'local-after-rejoin';

        act(() => room.emit(RoomEvent.Connected));

        expect(publishedAttributeValues()).toEqual([WHITEBOARD_HOLDER_VALUE, WHITEBOARD_HOLDER_VALUE]);
        expect(syncs[0].requestSync).toHaveBeenCalledTimes(1);
    });

    it('publishes nothing when the board was never opened', () => {
        const { room, publishedAttributeValues } = setup();

        act(() => room.emit(RoomEvent.Connected));

        expect(publishedAttributeValues()).toEqual([]);
    });
});

describe('opening the whiteboard', () => {
    it('holds the same board as a participant who starts it at the same moment', async () => {
        const { room, syncs, publishedAttributeValues, openWhiteboard } = setup();

        await act(async () => {
            const opening = openWhiteboard();
            room.setRemoteAttributes('remote', { [WHITEBOARD_ATTRIBUTE]: WHITEBOARD_HOLDER_VALUE });
            await opening;
        });

        expect(syncs).toHaveLength(1);
        expect(syncs[0].dispose).not.toHaveBeenCalled();
        expect(publishedAttributeValues()).toEqual([WHITEBOARD_HOLDER_VALUE]);
        expect(syncs[0].options.getRemoteHolders()).toEqual(['remote']);
    });

    it('holds one board when closed and opened again while it loads', async () => {
        const { syncs, openWhiteboard, closeWhiteboard } = setup();

        await act(async () => {
            const firstOpening = openWhiteboard();
            closeWhiteboard();
            await Promise.all([firstOpening, openWhiteboard()]);
        });

        expect(syncs).toHaveLength(1);
    });
});

describe('closing the whiteboard', () => {
    it('closes the view and keeps holding the board', async () => {
        const { store, syncs, publishedAttributeValues, openWhiteboard, closeWhiteboard } = setup();
        await act(() => openWhiteboard());

        act(() => closeWhiteboard());

        expect(store.getState().whiteboard.isOpen).toBe(false);
        expect(syncs[0].dispose).not.toHaveBeenCalled();
        expect(publishedAttributeValues()).toEqual([WHITEBOARD_HOLDER_VALUE]);
    });

    it('reopens the kept board without starting a new one', async () => {
        const { store, syncs, openWhiteboard, closeWhiteboard } = setup();
        await act(() => openWhiteboard());
        act(() => closeWhiteboard());

        await act(() => openWhiteboard());

        expect(store.getState().whiteboard.isOpen).toBe(true);
        expect(syncs).toHaveLength(1);
        expect(syncs[0].requestSync).toHaveBeenCalledTimes(1);
    });

    it('presents the participant as a holder again on reopen when the first presence failed to publish', async () => {
        const { room, syncs, publishedAttributeValues, openWhiteboard, closeWhiteboard } = setup();
        room.localParticipant.setAttributes.mockRejectedValueOnce(
            new Error('Request to update local metadata timed out')
        );
        await act(() => openWhiteboard());
        act(() => closeWhiteboard());

        await act(() => openWhiteboard());

        expect(publishedAttributeValues()).toEqual([WHITEBOARD_HOLDER_VALUE, WHITEBOARD_HOLDER_VALUE]);
        expect(syncs).toHaveLength(1);
        expect(syncs[0].requestSync).toHaveBeenCalledTimes(1);
    });

    it('ends the kept board when the participant leaves the meeting', async () => {
        const { syncs, unmount, openWhiteboard, closeWhiteboard } = setup();
        await act(() => openWhiteboard());
        act(() => closeWhiteboard());
        expect(syncs[0].dispose).not.toHaveBeenCalled();

        unmount();

        expect(syncs[0].dispose).toHaveBeenCalledTimes(1);
    });
});

describe('a full board', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('warns at most once every five seconds while the engine keeps refusing new shapes', async () => {
        const { syncs, openWhiteboard } = setup();
        await act(() => openWhiteboard());
        vi.useFakeTimers();
        const { onBoardFull } = syncs[0].options;

        onBoardFull();
        onBoardFull();
        vi.advanceTimersByTime(4_999);
        onBoardFull();

        expect(mocks.createNotification).toHaveBeenCalledTimes(1);
        expect(mocks.createNotification).toHaveBeenCalledWith({
            type: 'warning',
            text: 'The whiteboard is full. Delete some shapes to add new ones.',
        });

        vi.advanceTimersByTime(1);
        onBoardFull();

        expect(mocks.createNotification).toHaveBeenCalledTimes(2);
    });
});

describe('content too large for the whiteboard', () => {
    afterEach(() => {
        vi.useRealTimers();
    });

    it('warns at most once every five seconds while the engine keeps refusing it', async () => {
        const { syncs, openWhiteboard } = setup();
        await act(() => openWhiteboard());
        vi.useFakeTimers();
        const { onContentTooLarge } = syncs[0].options;

        onContentTooLarge();
        onContentTooLarge();
        vi.advanceTimersByTime(4_999);
        onContentTooLarge();

        expect(mocks.createNotification).toHaveBeenCalledTimes(1);
        expect(mocks.createNotification).toHaveBeenCalledWith({
            type: 'warning',
            text: 'This is too large to add to the whiteboard. Try adding less at a time.',
        });

        vi.advanceTimersByTime(1);
        onContentTooLarge();

        expect(mocks.createNotification).toHaveBeenCalledTimes(2);
    });
});

describe('a lost connection', () => {
    it('locks a board opened while the connection is lost and unlocks it once the connection is back', async () => {
        const { syncs, rerender, openWhiteboard } = setup();
        mocks.isConnectionLost = true;
        rerender();
        await act(() => openWhiteboard());

        expect(syncs[0].setConnectionLost).toHaveBeenLastCalledWith(true);

        mocks.isConnectionLost = false;
        rerender();

        expect(syncs[0].setConnectionLost).toHaveBeenLastCalledWith(false);
    });

    it('warns that the board is read-only until the reconnect', async () => {
        const { syncs, openWhiteboard } = setup();
        await act(() => openWhiteboard());

        syncs[0].options.onEditingPaused();

        expect(mocks.createNotification).toHaveBeenCalledWith({
            type: 'warning',
            text: 'Connection lost. The whiteboard is read-only until you reconnect.',
        });
    });
});

describe('someone else starting the whiteboard', () => {
    const holder = { [WHITEBOARD_ATTRIBUTE]: WHITEBOARD_HOLDER_VALUE };

    it('tells screen readers who started it', () => {
        const { room, store } = setup();

        act(() => room.setRemoteAttributes('marina', holder));

        expect(store.getState().whiteboard.startedBy).toBe('marina');
        expect(mocks.announce).toHaveBeenCalledTimes(1);
        expect(mocks.announce).toHaveBeenCalledWith('Marina Norbert started the whiteboard', expect.anything());
    });

    it('tells nothing about a whiteboard started before we joined', () => {
        const { store } = setup({ holdersBeforeMount: ['marina'] });

        expect(store.getState().whiteboard).toMatchObject({ isStarted: true, startedBy: null });
        expect(mocks.announce).not.toHaveBeenCalled();
    });

    it('tells nothing about a whiteboard started while we were reconnecting', () => {
        const { room, store } = setup();
        room.remoteParticipants.set('marina', { identity: 'marina', attributes: holder });

        act(() => room.emit(RoomEvent.Connected));

        expect(store.getState().whiteboard).toMatchObject({ isStarted: true, startedBy: null });
        expect(mocks.announce).not.toHaveBeenCalled();
    });

    it('tells nothing when a second participant opens it', () => {
        const { room } = setup();
        act(() => room.setRemoteAttributes('marina', holder));

        act(() => room.setRemoteAttributes('noah', holder));

        expect(mocks.announce).toHaveBeenCalledTimes(1);
    });

    it('tells nothing about the whiteboard we started', async () => {
        const { room, store, openWhiteboard } = setup();
        await act(() => openWhiteboard());

        act(() => room.setRemoteAttributes('marina', holder));

        expect(store.getState().whiteboard.startedBy).toBeNull();
        expect(mocks.announce).not.toHaveBeenCalled();
    });
});
