import type { ReactNode } from 'react';
import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import { ConnectionState, Room, RoomEvent } from 'livekit-client';
import { EventEmitter } from 'node:events';

import { rootReducer } from '@proton/meet/store/rootReducer';
import {
    mergeParticipantsMap,
    setLocalParticipantIdentity,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { openWhiteboard, remoteWhiteboardHoldersChanged } from '@proton/meet/store/slices/whiteboardSlice';
import { ParticipantCapabilityPermission } from '@proton/meet/types/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { useCloseWhiteboardWhenDisabled } from './useCloseWhiteboardWhenDisabled';

const mocks = vi.hoisted(() => ({
    room: null as unknown,
    createNotification: vi.fn(),
}));

vi.mock('@livekit/components-react', () => ({ useRoomContext: () => mocks.room }));
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mocks.createNotification }),
}));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: (name: string) => name === 'MeetWhiteboard' }));

const NOTICE = {
    type: 'info',
    showCloseButton: false,
    text: 'The host turned off the whiteboard for this meeting',
};

let fakeRoom: EventEmitter & { metadata?: string };

const setRoomMetadata = (metadata: Record<string, unknown>) => {
    act(() => {
        fakeRoom.metadata = JSON.stringify(metadata);
        fakeRoom.emit('roomMetadataChanged', fakeRoom.metadata);
    });
};

type LiveKitRoom = Pick<Room, 'state' | 'emit'> & { handleRoomUpdate: (roomInfo: { metadata: string }) => void };

const joinLiveKitRoom = (metadata: Record<string, unknown>) => {
    const room = new Room() as unknown as LiveKitRoom;
    room.state = ConnectionState.Connected;
    room.handleRoomUpdate({ metadata: JSON.stringify(metadata) });
    mocks.room = room;
    return room;
};

const rejoinWithRoomMetadata = (room: LiveKitRoom, metadata: Record<string, unknown>) => {
    act(() => {
        room.state = ConnectionState.Connecting;
        room.handleRoomUpdate({ metadata: JSON.stringify(metadata) });
        room.state = ConnectionState.Connected;
        room.emit(RoomEvent.Connected);
    });
};

const renderInMeeting = ({ isHost = false } = {}) => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setLocalParticipantIdentity('alice'));
    store.dispatch(
        mergeParticipantsMap({
            alice: {
                ParticipantUUID: 'alice',
                EncryptedDisplayName: 'encrypted-name',
                IsHost: isHost ? ParticipantCapabilityPermission.Allowed : ParticipantCapabilityPermission.NotAllowed,
            },
        })
    );
    const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider context={ProtonStoreContext} store={store}>
            {children}
        </Provider>
    );
    renderHook(() => useCloseWhiteboardWhenDisabled(), { wrapper });
    return store;
};

describe('useCloseWhiteboardWhenDisabled', () => {
    beforeEach(() => {
        fakeRoom = Object.assign(new EventEmitter(), { metadata: JSON.stringify({ captions_disabled: false }) });
        mocks.room = fakeRoom;
        mocks.createNotification.mockClear();
    });

    it('closes the open whiteboard and tells a participant the host turned it off', () => {
        const store = renderInMeeting();
        store.dispatch(openWhiteboard());

        setRoomMetadata({ captions_disabled: false, whiteboard_disabled: true });

        expect(store.getState().whiteboard.isOpen).toBe(false);
        expect(mocks.createNotification).toHaveBeenCalledTimes(1);
        expect(mocks.createNotification).toHaveBeenCalledWith(NOTICE);
    });

    it('closes the whiteboard of the host without telling them', () => {
        const store = renderInMeeting({ isHost: true });
        store.dispatch(openWhiteboard());

        setRoomMetadata({ whiteboard_disabled: true });

        expect(store.getState().whiteboard.isOpen).toBe(false);
        expect(mocks.createNotification).not.toHaveBeenCalled();
    });

    it('drops the "started the whiteboard" notice', () => {
        const store = renderInMeeting();
        store.dispatch(remoteWhiteboardHoldersChanged({ holderIdentities: ['marina'], isInitial: false }));

        setRoomMetadata({ whiteboard_disabled: true });

        expect(store.getState().whiteboard.startedBy).toBeNull();
        expect(mocks.createNotification).toHaveBeenCalledWith(NOTICE);
    });

    it('tells no one when the whiteboard was never started in the meeting', () => {
        renderInMeeting();

        setRoomMetadata({ whiteboard_disabled: true });

        expect(mocks.createNotification).not.toHaveBeenCalled();
    });

    it('tells a participant once while another setting changes and the whiteboard stays off', () => {
        const store = renderInMeeting();
        store.dispatch(openWhiteboard());

        setRoomMetadata({ captions_disabled: false, whiteboard_disabled: true });
        setRoomMetadata({ captions_disabled: true, whiteboard_disabled: true });

        expect(mocks.createNotification).toHaveBeenCalledTimes(1);
    });

    it('leaves the whiteboard closed and says nothing more when the host turns it back on', () => {
        const store = renderInMeeting();
        store.dispatch(openWhiteboard());
        setRoomMetadata({ whiteboard_disabled: true });

        setRoomMetadata({ whiteboard_disabled: false });

        expect(store.getState().whiteboard.isOpen).toBe(false);
        expect(mocks.createNotification).toHaveBeenCalledTimes(1);
    });

    it('lets a participant who opens the whiteboard again be told the next time the host turns it off', () => {
        const store = renderInMeeting();
        store.dispatch(openWhiteboard());
        setRoomMetadata({ whiteboard_disabled: true });
        setRoomMetadata({ whiteboard_disabled: false });
        store.dispatch(openWhiteboard());

        setRoomMetadata({ whiteboard_disabled: true });

        expect(store.getState().whiteboard.isOpen).toBe(false);
        expect(mocks.createNotification).toHaveBeenCalledTimes(2);
    });

    it('closes the whiteboard and tells a participant when the host turned it off while they were rejoining', () => {
        const room = joinLiveKitRoom({ whiteboard_disabled: false });
        const store = renderInMeeting();
        store.dispatch(openWhiteboard());

        rejoinWithRoomMetadata(room, { whiteboard_disabled: true });

        expect(store.getState().whiteboard.isOpen).toBe(false);
        expect(mocks.createNotification).toHaveBeenCalledTimes(1);
        expect(mocks.createNotification).toHaveBeenCalledWith(NOTICE);
    });

    it('tells a participant once when they rejoin again while the whiteboard stays off', () => {
        const room = joinLiveKitRoom({ whiteboard_disabled: false });
        const store = renderInMeeting();
        store.dispatch(openWhiteboard());
        rejoinWithRoomMetadata(room, { whiteboard_disabled: true });

        rejoinWithRoomMetadata(room, { whiteboard_disabled: true });

        expect(mocks.createNotification).toHaveBeenCalledTimes(1);
    });
});
