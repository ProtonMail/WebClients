import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import type { Participant } from 'livekit-client';
import { RoomEvent } from 'livekit-client';

import { rootReducer } from '@proton/meet/store/rootReducer';
import { selectActiveSpeakerIdentities } from '@proton/meet/store/slices/participants/participantsSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { useActiveSpeakerUpdates } from './useActiveSpeakerUpdates';

const roomListeners = new Map<string, (speakers: Participant[]) => void>();

vi.mock('@livekit/components-react', () => ({
    useRoomContext: () => ({
        on: (event: string, listener: (speakers: Participant[]) => void) => roomListeners.set(event, listener),
        off: (event: string) => roomListeners.delete(event),
    }),
}));

const participant = (identity: string, isLocal = false) => ({ identity, isLocal }) as Participant;

const renderActiveSpeakerUpdates = () => {
    const store = configureStore({ reducer: rootReducer });

    renderHook(() => useActiveSpeakerUpdates(), {
        wrapper: ({ children }) => (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        ),
    });

    const emitActiveSpeakers = (speakers: Participant[]) =>
        act(() => {
            roomListeners.get(RoomEvent.ActiveSpeakersChanged)?.(speakers);
            vi.advanceTimersByTime(1000);
        });

    return { store, emitActiveSpeakers };
};

describe('useActiveSpeakerUpdates', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('records the remote speakers, loudest first, and never you', () => {
        const { store, emitActiveSpeakers } = renderActiveSpeakerUpdates();

        emitActiveSpeakers([participant('me', true), participant('alice'), participant('bob')]);

        expect(selectActiveSpeakerIdentities(store.getState())).toEqual(['alice', 'bob']);
    });

    it('keeps the last speakers when nobody speaks or only you speak', () => {
        const { store, emitActiveSpeakers } = renderActiveSpeakerUpdates();
        emitActiveSpeakers([participant('alice')]);

        emitActiveSpeakers([]);
        emitActiveSpeakers([participant('me', true)]);

        expect(selectActiveSpeakerIdentities(store.getState())).toEqual(['alice']);
    });
});
