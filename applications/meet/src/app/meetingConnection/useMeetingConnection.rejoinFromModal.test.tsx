import { useHistory } from 'react-router-dom';

import { useRoomContext } from '@livekit/components-react';
import { RejoinReasonInfo } from '@proton-meet/proton-meet-core';
import type { UnknownAction } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import { DisconnectReason, RoomEvent } from 'livekit-client';
import type { Mock } from 'vitest';

import { useMeetDispatch, useMeetStore } from '@proton/meet/store/hooks';
import { breakoutRoomsReducer } from '@proton/meet/store/slices/breakoutRoomsSlice';
import {
    connectionReducer,
    roomJoined,
    setJoinedRoom,
    setReconnectionFailed,
} from '@proton/meet/store/slices/connectionSlice';
import { deviceManagementReducer } from '@proton/meet/store/slices/deviceManagementSlice';
import { TelemetryMeetConnectionEvents, sendMeetConnectionEvent } from '@proton/meet/telemetry/meetTelemetry';

import { useMeetCoreClient } from '../contexts/MeetCoreClientContext';
import { useRoomEventHandlers } from '../hooks/protonMeetContainer/useRoomEventHandlers';
import { useMeetingAuthentication } from '../hooks/srp/useMeetingAuthentication';
import { useMeetingConnection } from './useMeetingConnection';

vi.mock('@livekit/components-react', () => ({ useRoomContext: vi.fn() }));
vi.mock('react-router-dom', () => ({ useHistory: vi.fn() }));
vi.mock('@proton/meet/store/hooks', () => ({
    useMeetDispatch: vi.fn(),
    useMeetStore: vi.fn(),
    useMeetSelector: vi.fn(() => false),
}));
const flags = vi.hoisted(() => ({ enabled: new Set<string>() }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: (flag: string) => flags.enabled.has(flag) }));
vi.mock('@proton/unleash/useGetFlag', () => ({ useGetFlag: () => (flag: string) => flags.enabled.has(flag) }));
vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    sendMeetConnectionEvent: vi.fn(),
}));
vi.mock('../contexts/MeetCoreClientContext', () => ({ useMeetCoreClient: vi.fn() }));
vi.mock('../hooks/srp/useMeetingAuthentication', () => ({ useMeetingAuthentication: vi.fn() }));

const deviceManagement = deviceManagementReducer.deviceManagement(undefined, { type: 'init' });
let connectionState = connectionReducer.connection(undefined, roomJoined());
let breakoutRoomsState = breakoutRoomsReducer.breakoutRooms(undefined, { type: 'init' });
const mockDispatch = vi.fn((action: UnknownAction) => {
    connectionState = connectionReducer.connection(connectionState, action);
    breakoutRoomsState = breakoutRoomsReducer.breakoutRooms(breakoutRoomsState, action);
});
const mockGetAccessDetails = vi.fn();
const mockHandleMlsSetup = vi.fn();
const mockMeetCoreClient = {
    whenReady: vi.fn().mockResolvedValue(undefined),
    leaveMeeting: vi.fn().mockResolvedValue(undefined),
    logUserRejoin: vi.fn().mockResolvedValue(undefined),
};

const createRoomThatEmitsOnDisconnect = () => {
    const disconnectedListeners = new Set<(reason?: DisconnectReason) => void>();
    const emitDisconnected = (reason?: DisconnectReason) => {
        disconnectedListeners.forEach((listener) => listener(reason));
    };

    return {
        localParticipant: { isCameraEnabled: false, isMicrophoneEnabled: false },
        setE2EEEnabled: vi.fn().mockResolvedValue(undefined),
        prepareConnection: vi.fn().mockResolvedValue(undefined),
        on: vi.fn((event: RoomEvent, listener: (reason?: DisconnectReason) => void) => {
            if (event === RoomEvent.Disconnected) {
                disconnectedListeners.add(listener);
            }
        }),
        off: vi.fn((_event: RoomEvent, listener: (reason?: DisconnectReason) => void) => {
            disconnectedListeners.delete(listener);
        }),
        disconnect: vi.fn(async () => emitDisconnected(DisconnectReason.CLIENT_INITIATED)),
        emitDisconnected,
    };
};

const getRejoinOutcomes = () =>
    vi
        .mocked(sendMeetConnectionEvent)
        .mock.calls.filter(([event]) => event === TelemetryMeetConnectionEvents.rejoin_finished)
        .map(([, dimensions]) => (dimensions as { outcome: string }).outcome);

const expectRejoinOutcomes = (outcomes: string[]) =>
    vi.waitFor(() => expect(getRejoinOutcomes()).toEqual(outcomes), { interval: 1 });

const renderConnectionWithRoomEventHandlers = (getParticipants: Mock) => {
    const meetingLinkNameRef = { current: 'meeting-abc' };
    const mlsSetupDone = { current: true };
    const triggerFullReconnectionRef = { current: vi.fn() };
    const cleanupMlsState = vi.fn(() => {
        mlsSetupDone.current = false;
    });
    const disallowHealthCheck = vi.fn();
    const reportMeetError = vi.fn();
    const stopPiP = vi.fn().mockResolvedValue(undefined);
    const joinedRoomLoggedRef = { current: true };
    const instantMeetingRef = { current: false };

    const rendered = renderHook(() => {
        const connection = useMeetingConnection({
            meetingLinkRef: { current: 'https://meet/link' },
            meetingLinkNameRef,
            meetingPassword: 'pw',
            displayName: 'Alice',
            decryptionKeyRef: { current: null },
            mlsSetupDone,
            accessTokenRef: { current: null },
            keyProvider: { setKeyWithEpoch: vi.fn().mockResolvedValue(undefined) } as any,
            keyRotationScheduler: { schedule: vi.fn().mockResolvedValue(undefined) } as any,
            handleMlsSetup: mockHandleMlsSetup,
            reportMLSRelatedError: vi.fn(),
            connectWithStunFallbackToTurnRelay: vi.fn().mockResolvedValue({ stunFailed: false, connectionAttempts: 1 }),
            cleanupMlsState,
            allowHealthCheck: vi.fn(),
            disallowHealthCheck,
            initializeDevices: vi.fn().mockResolvedValue(undefined),
            getParticipants,
            getQueryParticipantsCount: vi.fn().mockResolvedValue(undefined),
            reportMeetError,
            triggerFullReconnectionRef,
            stopPiP,
            instantMeetingRef,
            joinedRoomLoggedRef,
        });

        useRoomEventHandlers({
            joinedRoom: true,
            disallowHealthCheck,
            cleanupMlsState,
            stopPiP,
            joinedRoomLoggedRef,
            instantMeetingRef,
            mlsSetupDone,
            isReconnecting: connection.isReconnecting,
            isSwitchingRoomRef: connection.isSwitchingRoomRef,
            switchRoom: connection.switchRoom,
            meetingLinkRef: { current: 'https://meet/link' },
            meetingLinkNameRef,
            triggerFullReconnectionRef,
            cancelReconnection: connection.cancelReconnection,
            reportMeetError,
            connectionPath: connection.connectionPath,
        });

        return connection;
    });

    return { ...rendered, mlsSetupDone };
};

let room: ReturnType<typeof createRoomThatEmitsOnDisconnect>;

const connectionOwnerFlag = [
    { flag: 'MeetConnectionOwner off', enabledFlags: [] },
    { flag: 'MeetConnectionOwner on', enabledFlags: ['MeetConnectionOwner'] },
];

beforeEach(() => {
    vi.clearAllMocks();
    room = createRoomThatEmitsOnDisconnect();
    connectionState = connectionReducer.connection(undefined, roomJoined());
    breakoutRoomsState = breakoutRoomsReducer.breakoutRooms(undefined, { type: 'init' });
    (useRoomContext as unknown as Mock).mockReturnValue(room);
    (useHistory as unknown as Mock).mockReturnValue({ push: vi.fn() });
    (useMeetDispatch as unknown as Mock).mockReturnValue(mockDispatch);
    // No waiting room: the rejoin falls back to these flags when the meeting info request fails
    (useMeetStore as unknown as Mock).mockReturnValue({
        getState: () => ({
            deviceManagement,
            connection: connectionState,
            breakoutRooms: breakoutRoomsState,
            meetSettings: { waitingRoomSetting: false },
            meetingInfoModel: { value: { meetingInfo: { ManageWaitingRoom: 0 } } },
            currentMeeting: { meetingPassword: 'pw' },
        }),
        dispatch: mockDispatch,
    });
    (useMeetCoreClient as unknown as Mock).mockReturnValue(mockMeetCoreClient);
    (useMeetingAuthentication as unknown as Mock).mockReturnValue({ getAccessDetails: mockGetAccessDetails });
    mockGetAccessDetails.mockResolvedValue({ websocketUrl: 'wss://x', accessToken: 'tok' });
    mockHandleMlsSetup.mockResolvedValue({ key: 'group-key', epoch: 1n });
});

describe.each(connectionOwnerFlag)('rejoining from the Connection lost modal, $flag', ({ enabledFlags }) => {
    beforeEach(() => {
        flags.enabled = new Set(enabledFlags);
    });

    it('rejoins after a rejoin that failed once the room had connected', async () => {
        const getParticipants = vi
            .fn()
            .mockRejectedValueOnce(new Error('participants unavailable'))
            .mockResolvedValue(undefined);
        const { result } = renderConnectionWithRoomEventHandlers(getParticipants);

        let failedRunStatus;
        await act(async () => {
            failedRunStatus = await result.current.performFullReconnection(RejoinReasonInfo.Other);
        });

        expect(failedRunStatus).toBe('failed');
        expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(true));

        let modalRunStatus;
        await act(async () => {
            modalRunStatus = await result.current.performFullReconnection(RejoinReasonInfo.Other);
        });

        expect(modalRunStatus).toBe('joined');
        expect(room.disconnect).toHaveBeenCalledTimes(2);
        expect(mockGetAccessDetails).toHaveBeenCalledTimes(2);
        expect(getParticipants).toHaveBeenCalledTimes(2);
        expect(mockDispatch).toHaveBeenCalledWith(roomJoined());
    });
});

describe.each(connectionOwnerFlag)('rejoining after an unexpected LiveKit disconnect, $flag', ({ enabledFlags }) => {
    beforeEach(() => {
        flags.enabled = new Set(enabledFlags);
    });

    it.each([
        ['no reason', undefined],
        ['SERVER_SHUTDOWN', DisconnectReason.SERVER_SHUTDOWN],
    ])('leaves meet-core before joining MLS again after a disconnect with %s', async (_name, reason) => {
        renderConnectionWithRoomEventHandlers(vi.fn().mockResolvedValue(undefined));

        await act(async () => {
            room.emitDisconnected(reason);
            await expectRejoinOutcomes(['success']);
        });

        expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
        expect(mockHandleMlsSetup).toHaveBeenCalledTimes(1);
        expect(mockMeetCoreClient.leaveMeeting.mock.invocationCallOrder[0]).toBeLessThan(
            mockHandleMlsSetup.mock.invocationCallOrder[0]
        );
    });

    it('stops rejoining after three disconnects in a row, leaves meet-core and shows the Connection lost modal', async () => {
        const { mlsSetupDone } = renderConnectionWithRoomEventHandlers(vi.fn().mockResolvedValue(undefined));
        mockHandleMlsSetup.mockImplementation(async () => {
            mlsSetupDone.current = true;
            return { key: 'group-key', epoch: 1n };
        });
        const { emitDisconnected } = room;
        const expectedOutcomes: string[] = [];

        for (const outcome of ['success', 'success', 'success', 'failed']) {
            expectedOutcomes.push(outcome);
            await act(async () => {
                emitDisconnected(undefined);
                await expectRejoinOutcomes(expectedOutcomes);
            });
        }

        expect(mockHandleMlsSetup).toHaveBeenCalledTimes(3);
        expect(room.disconnect).toHaveBeenCalledTimes(4);
        expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(4);
        expect(mockMeetCoreClient.leaveMeeting.mock.invocationCallOrder[3]).toBeGreaterThan(
            mockHandleMlsSetup.mock.invocationCallOrder[2]
        );
        expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(true));
    });
});

describe.each(connectionOwnerFlag)('switching rooms, $flag', ({ enabledFlags }) => {
    const BREAKOUT_ROOM = 'meeting-abc-ABC123';

    beforeEach(() => {
        flags.enabled = new Set(enabledFlags);
    });

    it('keeps the meeting through the disconnect the switch causes, and leaves meet-core once', async () => {
        const { result } = renderConnectionWithRoomEventHandlers(vi.fn().mockResolvedValue(undefined));

        await act(() => result.current.switchRoom(BREAKOUT_ROOM));

        expect(room.disconnect).toHaveBeenCalledTimes(1);
        expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
        expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));
        expect(mockHandleMlsSetup).toHaveBeenCalledWith(
            BREAKOUT_ROOM,
            'tok',
            'pw',
            false,
            'actionable',
            expect.any(Function)
        );
        expect(breakoutRoomsState.currentRoomName).toBe(BREAKOUT_ROOM);
    });

    it('goes back to the main room when the server deletes the breakout room', async () => {
        const { result } = renderConnectionWithRoomEventHandlers(vi.fn().mockResolvedValue(undefined));
        await act(() => result.current.switchRoom(BREAKOUT_ROOM));

        await act(async () => {
            room.emitDisconnected(DisconnectReason.ROOM_DELETED);
            await vi.waitFor(() => expect(breakoutRoomsState.currentRoomName).toBeNull());
        });

        expect(mockGetAccessDetails).toHaveBeenLastCalledWith(
            expect.objectContaining({ target: { returnToMain: true } })
        );
        expect(mockHandleMlsSetup).toHaveBeenLastCalledWith(
            'meeting-abc',
            'tok',
            'pw',
            false,
            'actionable',
            expect.any(Function)
        );
        expect((useHistory as unknown as Mock)().push).not.toHaveBeenCalled();
        expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));
    });
});
