import { configureStore } from '@reduxjs/toolkit';
import { describe, expect, it } from 'vitest';

import type { MeetState } from '../rootReducer';
import {
    connectionReducer,
    resetConnection,
    roomJoined,
    selectIsConnectionLost,
    selectIsInMeeting,
    selectIsWebsocketReconnecting,
    selectReconnectionFailed,
    setIsReconnecting,
    setIsWebsocketReconnecting,
    setJoinedRoom,
    setReconnectionFailed,
} from './connectionSlice';

const createStore = () => {
    const store = configureStore({ reducer: { ...connectionReducer } });
    const getState = () => store.getState() as MeetState;

    return {
        dispatch: store.dispatch,
        getIsWebsocketReconnecting: () => selectIsWebsocketReconnecting(getState()),
        getIsInMeeting: () => selectIsInMeeting(getState()),
        getIsConnectionLost: () => selectIsConnectionLost(getState()),
        getReconnectionFailed: () => selectReconnectionFailed(getState()),
    };
};

describe('connectionSlice', () => {
    describe('isWebsocketReconnecting', () => {
        it('should start as not reconnecting', () => {
            const { getIsWebsocketReconnecting } = createStore();

            expect(getIsWebsocketReconnecting()).toBe(false);
        });

        it('should follow what is set', () => {
            const { dispatch, getIsWebsocketReconnecting } = createStore();

            dispatch(setIsWebsocketReconnecting(true));
            expect(getIsWebsocketReconnecting()).toBe(true);

            dispatch(setIsWebsocketReconnecting(false));
            expect(getIsWebsocketReconnecting()).toBe(false);
        });

        it('should be cleared when the connection state is reset', () => {
            const { dispatch, getIsWebsocketReconnecting } = createStore();

            dispatch(setIsWebsocketReconnecting(true));
            dispatch(resetConnection());

            expect(getIsWebsocketReconnecting()).toBe(false);
        });
    });

    describe('before the first join', () => {
        it('should not be in the meeting while a rejoin runs', () => {
            const { dispatch, getIsInMeeting } = createStore();

            dispatch(setIsReconnecting(true));

            expect(getIsInMeeting()).toBe(false);
        });

        it('should not be in the meeting nor have lost the connection when a rejoin fails', () => {
            const { dispatch, getIsInMeeting, getIsConnectionLost } = createStore();

            dispatch(setReconnectionFailed(true));

            expect(getIsInMeeting()).toBe(false);
            expect(getIsConnectionLost()).toBe(false);
        });

        it('should clear a failed rejoin once the room is joined', () => {
            const { dispatch, getIsInMeeting, getIsConnectionLost, getReconnectionFailed } = createStore();

            dispatch(setReconnectionFailed(true));
            dispatch(roomJoined());

            expect(getReconnectionFailed()).toBe(false);
            expect(getIsConnectionLost()).toBe(false);
            expect(getIsInMeeting()).toBe(true);
        });
    });

    describe('after the room is joined', () => {
        it('should stay in the meeting while a rejoin runs after the room is left', () => {
            const { dispatch, getIsInMeeting } = createStore();

            dispatch(roomJoined());
            dispatch(setIsReconnecting(true));
            dispatch(setJoinedRoom(false));

            expect(getIsInMeeting()).toBe(true);
        });

        it('should stay in the meeting with the connection lost when the rejoin fails', () => {
            const { dispatch, getIsInMeeting, getIsConnectionLost } = createStore();

            dispatch(roomJoined());
            dispatch(setJoinedRoom(false));
            dispatch(setIsReconnecting(false));
            dispatch(setReconnectionFailed(true));

            expect(getIsInMeeting()).toBe(true);
            expect(getIsConnectionLost()).toBe(true);
        });

        it('should forget the join when the connection state is reset', () => {
            const { dispatch, getIsInMeeting, getIsConnectionLost } = createStore();

            dispatch(roomJoined());
            dispatch(resetConnection());
            dispatch(setReconnectionFailed(true));

            expect(getIsInMeeting()).toBe(false);
            expect(getIsConnectionLost()).toBe(false);
        });
    });
});
