import { Provider } from 'react-redux';

import { useRoomContext } from '@livekit/components-react';
import { ConnectionStateInfo, MeetCoreErrorEnum } from '@proton-meet/proton-meet-core';
import { configureStore } from '@reduxjs/toolkit';
import { renderHook } from '@testing-library/react';
import type { Mock } from 'vitest';

import { connectionReducer, initialState as initialConnectionState } from '@proton/meet/store/slices/connectionSlice';
import {
    initialState as initialParticipantsState,
    participantsReducer,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import type { UseMeetingConnectionResult } from '../../meetingConnection/useMeetingConnection';
import { MeetCoreRestartedError } from '../../wasm/meetCoreStallRecovery';
import { useMeetingCleanup } from './useMeetingCleanup';

vi.mock('@livekit/components-react', () => ({
    useRoomContext: vi.fn(),
}));

vi.mock('../../contexts/MeetCoreClientContext', () => ({
    useMeetCoreClient: vi.fn(),
}));

const reportMeetError = vi.fn();
vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError }),
}));

const useRoomContextMock = useRoomContext as unknown as Mock;
const useMeetCoreClientMock = useMeetCoreClient as unknown as Mock;

const mockRoom = {
    disconnect: vi.fn().mockResolvedValue(undefined),
};

const mockMeetCoreClient = {
    leaveMeeting: vi.fn().mockResolvedValue(undefined),
    getWsState: vi.fn(),
    restart: vi.fn(),
};

const mockParticipantMap = {
    test: {
        ParticipantUUID: 'test',
        EncryptedDisplayName: 'encrypted-test',
    },
};

const createMockStore = () => {
    return configureStore({
        reducer: {
            ...participantsReducer,
            ...connectionReducer,
        },
        preloadedState: {
            participants: {
                ...initialParticipantsState,
                participantsMap: mockParticipantMap,
                participantDecryptedNameMap: { test: 'test' },
                isFetchingParticipants: true,
            },
            connection: {
                ...initialConnectionState,
                joinedRoom: true,
            },
        },
    });
};

function createTestWrapper(store: ReturnType<typeof createMockStore>) {
    function TestWrapper({ children }: { children: React.ReactNode }) {
        return (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        );
    }
    return TestWrapper;
}

const createParams = (leave: UseMeetingConnectionResult['leave'] = null) => ({
    instantMeetingRef: { current: true },
    meetingLinkNameRef: { current: 'meeting-abc' },
    decryptionKeyRef: { current: {} as unknown as CryptoKey },
    disallowHealthCheck: vi.fn(),
    cleanupMlsState: vi.fn(),
    stopPiP: vi.fn().mockResolvedValue(undefined),
    cancelReconnection: vi.fn(),
    leave,
});

describe('useMeetingCleanup', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRoom.disconnect.mockResolvedValue(undefined);
        mockMeetCoreClient.leaveMeeting.mockResolvedValue(undefined);
        mockMeetCoreClient.getWsState.mockResolvedValue(ConnectionStateInfo.Connected);
        mockMeetCoreClient.restart.mockResolvedValue(true);
        useRoomContextMock.mockReturnValue(mockRoom);
        useMeetCoreClientMock.mockReturnValue(mockMeetCoreClient);
    });

    it('resets meeting state, disconnects the room, leaves the meeting and stops PiP', async () => {
        const store = createMockStore();
        const params = createParams();
        const { result } = renderHook(() => useMeetingCleanup(params), {
            wrapper: createTestWrapper(store),
        });

        result.current.cleanupMeeting();

        expect(params.instantMeetingRef.current).toBe(false);
        expect(params.meetingLinkNameRef.current).toBe('');
        expect(params.decryptionKeyRef.current).toBeNull();

        const { participants, connection } = store.getState();
        expect(participants.participantsMap).toEqual({});
        expect(participants.participantDecryptedNameMap).toEqual({});
        expect(participants.isFetchingParticipants).toBe(false);
        expect(connection.joinedRoom).toBe(false);

        expect(params.disallowHealthCheck).toHaveBeenCalledTimes(1);
        expect(params.cleanupMlsState).toHaveBeenCalledTimes(1);

        expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
        expect(params.stopPiP).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1));
    });

    it('disconnects the room without leaving meet-core when the meeting was ended', () => {
        const store = createMockStore();
        const params = createParams();
        const { result } = renderHook(() => useMeetingCleanup(params), {
            wrapper: createTestWrapper(store),
        });

        result.current.cleanupMeeting({ meetingEnded: true });

        expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
        expect(params.stopPiP).toHaveBeenCalledTimes(1);
        expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
        expect(store.getState().connection.joinedRoom).toBe(false);
    });

    it('reports nothing when meet-core no longer has the participant to remove', async () => {
        mockMeetCoreClient.leaveMeeting.mockRejectedValue(MeetCoreErrorEnum.ParticipantNotFound);
        const { result } = renderHook(() => useMeetingCleanup(createParams()), {
            wrapper: createTestWrapper(createMockStore()),
        });

        result.current.cleanupMeeting();

        await vi.waitFor(() => expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1));
        await expect(mockMeetCoreClient.leaveMeeting.mock.results[0].value).rejects.toBe(
            MeetCoreErrorEnum.ParticipantNotFound
        );
        await new Promise((resolve) => setTimeout(resolve));
        expect(reportMeetError).not.toHaveBeenCalled();
    });

    it('reports nothing when a meet-core restart dropped the leave', async () => {
        const error = new MeetCoreRestartedError();
        mockMeetCoreClient.leaveMeeting.mockRejectedValue(error);
        const { result } = renderHook(() => useMeetingCleanup(createParams()), {
            wrapper: createTestWrapper(createMockStore()),
        });

        result.current.cleanupMeeting();

        await vi.waitFor(() => expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1));
        await expect(mockMeetCoreClient.leaveMeeting.mock.results[0].value).rejects.toBe(error);
        await new Promise((resolve) => setTimeout(resolve));
        expect(reportMeetError).not.toHaveBeenCalled();
    });

    it('cancels a running rejoin before it forgets the meeting', () => {
        const store = createMockStore();
        const params = createParams();
        const meetingLinkNamesWhenCancelled: string[] = [];
        params.cancelReconnection.mockImplementation(() => {
            meetingLinkNamesWhenCancelled.push(params.meetingLinkNameRef.current);
        });
        const { result } = renderHook(() => useMeetingCleanup(params), {
            wrapper: createTestWrapper(store),
        });

        result.current.cleanupMeeting();

        expect(meetingLinkNamesWhenCancelled).toEqual(['meeting-abc']);
        expect(params.meetingLinkNameRef.current).toBe('');
    });

    describe('restarting meet-core', () => {
        const leave = () => {
            const { result } = renderHook(() => useMeetingCleanup(createParams()), {
                wrapper: createTestWrapper(createMockStore()),
            });
            result.current.cleanupMeeting();
        };

        it('keeps meet-core after a leave from a connected session', async () => {
            leave();

            await vi.waitFor(() => expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1));
            await new Promise((resolve) => setTimeout(resolve));
            expect(mockMeetCoreClient.restart).not.toHaveBeenCalled();
        });

        it('still leaves, then restarts meet-core when its socket was already closed, so a rejoin gets a fresh one', async () => {
            mockMeetCoreClient.getWsState.mockResolvedValue(ConnectionStateInfo.Disconnected);

            leave();

            await vi.waitFor(() => expect(mockMeetCoreClient.restart).toHaveBeenCalledTimes(1));
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
        });

        it('restarts meet-core after ending the meeting for all, which closes its socket', async () => {
            const { result } = renderHook(() => useMeetingCleanup(createParams()), {
                wrapper: createTestWrapper(createMockStore()),
            });

            result.current.cleanupMeeting({ meetingEnded: true });

            await vi.waitFor(() => expect(mockMeetCoreClient.restart).toHaveBeenCalledTimes(1));
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
        });

        it('restarts meet-core and still reports when the leave fails', async () => {
            mockMeetCoreClient.leaveMeeting.mockRejectedValue(MeetCoreErrorEnum.HttpClientError);

            leave();

            await vi.waitFor(() =>
                expect(reportMeetError).toHaveBeenCalledWith('Failed to leave meeting', {
                    context: { error: MeetCoreErrorEnum.HttpClientError },
                })
            );
            expect(mockMeetCoreClient.restart).toHaveBeenCalledTimes(1);
        });
    });

    describe('with the meeting connection', () => {
        it.each([
            { options: undefined, reason: 'user' },
            { options: { meetingEnded: true }, reason: 'meetingEnded' },
        ])(
            'leaves through it as $reason and only resets the participants, the key and picture-in-picture',
            ({ options, reason }) => {
                const leave = vi.fn().mockResolvedValue(undefined);
                const store = createMockStore();
                const params = createParams(leave);
                const { result } = renderHook(() => useMeetingCleanup(params), {
                    wrapper: createTestWrapper(store),
                });

                result.current.cleanupMeeting(options);

                expect(leave).toHaveBeenCalledTimes(1);
                expect(leave).toHaveBeenCalledWith({ reason });
                expect(params.stopPiP).toHaveBeenCalledTimes(1);
                expect(params.decryptionKeyRef.current).toBeNull();
                expect(store.getState().participants.participantsMap).toEqual({});

                expect(mockRoom.disconnect).not.toHaveBeenCalled();
                expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
                expect(mockMeetCoreClient.restart).not.toHaveBeenCalled();
                expect(params.cancelReconnection).not.toHaveBeenCalled();
                expect(params.disallowHealthCheck).not.toHaveBeenCalled();
                expect(params.cleanupMlsState).not.toHaveBeenCalled();
                expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
                expect(store.getState().connection.joinedRoom).toBe(true);
            }
        );
    });
});
