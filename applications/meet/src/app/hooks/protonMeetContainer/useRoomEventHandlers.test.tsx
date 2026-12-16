import { useHistory } from 'react-router-dom';

import { useRoomContext } from '@livekit/components-react';
import { RejoinReasonInfo } from '@proton-meet/proton-meet-core';
import { type UnknownAction, configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import { ConnectionState, DisconnectReason, RoomEvent } from 'livekit-client';
import type { Mock } from 'vitest';

import { useApi } from '@proton/app-context/useApi';
import { requestMeetingInfo } from '@proton/meet/api/meetSrpRequests';
import { useMeetDispatch, useMeetSelector, useMeetStore } from '@proton/meet/store/hooks';
import { rootReducer } from '@proton/meet/store/rootReducer';
import {
    breakoutRoomLeft,
    breakoutRoomsReducer,
    breakoutSessionFetched,
    selectCurrentBreakoutRoomName,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import {
    connectionReducer,
    roomJoined,
    selectJoinedRoom,
    selectReconnectionFailed,
    setIsReconnecting,
    setJoinedRoom,
} from '@proton/meet/store/slices/connectionSlice';
import { initialState as currentMeetingInitialState } from '@proton/meet/store/slices/currentMeeting';
import { deviceManagementReducer } from '@proton/meet/store/slices/deviceManagementSlice';
import {
    meetAppStateReducer,
    selectUpsellModalType,
    setIsHostEndingAtTimeLimit,
    setMeetingEndedReason,
    setPreviousMeeting,
    setUpsellModalType,
} from '@proton/meet/store/slices/meetAppStateSlice';
import type { ConnectionPath } from '@proton/meet/telemetry/events';
import { TelemetryMeetConnectionEvents, sendMeetConnectionEvent } from '@proton/meet/telemetry/meetTelemetry';
import { MeetingEndedReasons, UpsellModalTypes } from '@proton/meet/types/types';
import { deriveEncryptionKeyFromSessionKey, encryptBreakoutLabelWithKey } from '@proton/meet/utils/cryptoUtils';
import { SECOND } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { ApiError } from '@proton/shared/lib/fetch/ApiError';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { LIVEKIT_RECONNECT_STALL_TIMEOUT_MS } from '../../meetingConnection/MeetingConnection';
import { type UseMeetingConnectionResult, useMeetingConnection } from '../../meetingConnection/useMeetingConnection';
import { sendMeetingLeft, trackCallJoined } from '../../telemetry/meetingLeft';
import { useBreakoutRoomsController } from '../breakoutRooms/useBreakoutRoomsController';
import { useMeetingAuthentication } from '../srp/useMeetingAuthentication';
import { ROOM_DELETED_TOPIC, useRoomEventHandlers } from './useRoomEventHandlers';

vi.mock('@livekit/components-react', () => ({ useRoomContext: vi.fn() }));
vi.mock('react-router-dom', () => ({ useHistory: vi.fn() }));
vi.mock('@proton/meet/store/hooks', () => ({
    useMeetDispatch: vi.fn(),
    useMeetSelector: vi.fn(),
    useMeetStore: vi.fn(),
}));
const flags = vi.hoisted(() => ({ enabled: new Set<string>() }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: (flag: string) => flags.enabled.has(flag) }));
vi.mock('@proton/unleash/useGetFlag', () => ({ useGetFlag: () => (flag: string) => flags.enabled.has(flag) }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: vi.fn() }));
vi.mock('@proton/meet/api/meetSrpRequests', () => ({ requestMeetingInfo: vi.fn() }));
vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    sendMeetConnectionEvent: vi.fn(),
}));
vi.mock('../../contexts/MeetCoreClientContext', () => ({ useMeetCoreClient: vi.fn() }));
vi.mock('../srp/useMeetingAuthentication', () => ({ useMeetingAuthentication: vi.fn() }));

const requestMeetingInfoMock = requestMeetingInfo as unknown as Mock;

const mockApi = vi.fn();
const mockHistory = { push: vi.fn() };
const mockGetAccessDetails = vi.fn();
const mockHandleMlsSetup = vi.fn();
const mockMeetCoreClient = {
    whenReady: vi.fn(),
    leaveMeeting: vi.fn(),
    logUserRejoin: vi.fn(),
};

const roomListeners = new Map<RoomEvent, Set<(...args: any[]) => unknown>>();
const mockRoom = {
    on: vi.fn((event: RoomEvent, listener: (...args: any[]) => unknown) => {
        roomListeners.set(event, (roomListeners.get(event) ?? new Set()).add(listener));
    }),
    off: vi.fn((event: RoomEvent, listener: (...args: any[]) => unknown) => {
        roomListeners.get(event)?.delete(listener);
    }),
    state: ConnectionState.Connected,
    disconnect: vi.fn(),
    setE2EEEnabled: vi.fn(),
    prepareConnection: vi.fn(),
};

const getRoomListeners = (event: RoomEvent) => [...(roomListeners.get(event) ?? [])];

const emitRoomEvent = (event: RoomEvent, ...args: unknown[]) => {
    getRoomListeners(event).forEach((listener) => listener(...args));
};

const emitReconnected = () => Promise.all(getRoomListeners(RoomEvent.Reconnected).map((listener) => listener()));

const createMockState = (overrides: Record<string, unknown> = {}): Record<string, any> => ({
    participants: { localParticipantIdentity: 'host', participantsMap: { host: { IsHost: true } } },
    meetingInfoModel: { value: { meetingName: 'Design Weekly' } },
    meetSettings: { waitingRoomSetting: false },
    deviceManagement: deviceManagementReducer.deviceManagement(undefined, { type: 'init' }),
    connection: connectionReducer.connection(undefined, roomJoined()),
    currentMeeting: { ...currentMeetingInitialState, meetingPassword: 'pw' },
    meetAppState: meetAppStateReducer.meetAppState(undefined, { type: 'init' }),
    breakoutRooms: breakoutRoomsReducer.breakoutRooms(undefined, { type: 'init' }),
    ...overrides,
});
const notJoinedConnection = connectionReducer.connection(undefined, { type: 'init' });

let mockState = createMockState();
const getMockState = () => mockState;
const applyToStore = (action: UnknownAction) => {
    mockState = {
        ...mockState,
        connection: connectionReducer.connection(mockState.connection, action),
        meetAppState: meetAppStateReducer.meetAppState(mockState.meetAppState, action),
        breakoutRooms: breakoutRoomsReducer.breakoutRooms(mockState.breakoutRooms, action),
    };
};
const mockDispatch: Mock = vi.fn((action) =>
    typeof action === 'function' ? action(mockDispatch, getMockState, { api: mockApi }) : applyToStore(action)
);
const decryptionKeyRef: { current: CryptoKey | null } = { current: null };

const renderRoomEventHandlers = () => {
    const sharedParams = {
        meetingLinkRef: { current: 'https://meet/link' },
        meetingLinkNameRef: { current: 'meeting-abc' },
        mlsSetupDone: { current: true },
        instantMeetingRef: { current: true },
        joinedRoomLoggedRef: { current: true },
        triggerFullReconnectionRef: { current: () => {} },
        stopPiP: vi.fn().mockResolvedValue(undefined),
        cleanupMlsState: vi.fn(() => {
            sharedParams.mlsSetupDone.current = false;
        }),
        disallowHealthCheck: vi.fn(),
        reportMeetError: vi.fn(),
    };
    const connectionParams = {
        meetingPassword: 'pw',
        displayName: 'Alice',
        decryptionKeyRef,
        accessTokenRef: { current: null },
        keyProvider: { setKeyWithEpoch: vi.fn().mockResolvedValue(undefined) } as any,
        keyRotationScheduler: { schedule: vi.fn().mockResolvedValue(undefined) } as any,
        handleMlsSetup: mockHandleMlsSetup,
        reportMLSRelatedError: vi.fn(),
        connectWithStunFallbackToTurnRelay: vi.fn().mockResolvedValue({ stunFailed: false, connectionAttempts: 1 }),
        allowHealthCheck: vi.fn(),
        initializeDevices: vi.fn().mockResolvedValue(undefined),
        getParticipants: vi.fn().mockResolvedValue(undefined),
        getQueryParticipantsCount: vi.fn().mockResolvedValue(undefined),
    };

    const rendered = renderHook(() => {
        const connection = useMeetingConnection({ ...connectionParams, ...sharedParams });
        const roomEvents = useRoomEventHandlers({
            ...sharedParams,
            joinedRoom: useMeetSelector(selectJoinedRoom),
            isReconnecting: connection.isReconnecting,
            isSwitchingRoomRef: connection.isSwitchingRoomRef,
            switchRoom: connection.switchRoom,
            cancelReconnection: connection.cancelReconnection,
            connectionPath: connection.connectionPath,
        });
        useBreakoutRoomsController({ switchRoom: connection.switchRoom });
        return { ...connection, ...roomEvents };
    });

    return { ...rendered, ...sharedParams };
};

const startRejoinStuckLeavingTheRoom = (
    performFullReconnection: UseMeetingConnectionResult['performFullReconnection']
) => {
    mockRoom.disconnect.mockReturnValueOnce(new Promise(() => {}));
    void performFullReconnection(RejoinReasonInfo.Other);
};

const holdRoomDisconnect = () => {
    let releaseRoomDisconnect!: () => void;
    mockRoom.disconnect.mockReturnValueOnce(
        new Promise<void>((resolve) => {
            releaseRoomDisconnect = resolve;
        })
    );
    return releaseRoomDisconnect;
};

const expectNoRejoinStarted = () => expect(mockRoom.disconnect).not.toHaveBeenCalled();

const settleLeave = () => act(() => new Promise<void>((resolve) => setTimeout(resolve)));

const getConnectionEvents = (event: TelemetryMeetConnectionEvents) =>
    vi
        .mocked(sendMeetConnectionEvent)
        .mock.calls.filter(([sentEvent]) => sentEvent === event)
        .map(([, dimensions]) => dimensions as Record<string, unknown>);

const getMeetingLeftReasons = () =>
    getConnectionEvents(TelemetryMeetConnectionEvents.meeting_left).map(({ leaveReason }) => leaveReason);

const getRejoinReasons = () =>
    getConnectionEvents(TelemetryMeetConnectionEvents.rejoin_finished).map(({ rejoinReason }) => rejoinReason);

const waitForRejoinReasons = (reasons: RejoinReasonInfo[]) =>
    vi.waitFor(() => expect(getRejoinReasons()).toEqual(reasons.map((reason) => RejoinReasonInfo[reason])), {
        interval: 1,
    });

const STALL_REPORT = 'LiveKit reconnection stalled, triggering full reconnection';

const meetingEndingReasons = [
    DisconnectReason.ROOM_DELETED,
    DisconnectReason.PARTICIPANT_REMOVED,
    DisconnectReason.DUPLICATE_IDENTITY,
    DisconnectReason.ROOM_CLOSED,
].map((reason): [string, DisconnectReason] => [DisconnectReason[reason], reason]);

const tearDownReasons: [string, DisconnectReason][] = [
    ...meetingEndingReasons,
    ['CLIENT_INITIATED', DisconnectReason.CLIENT_INITIATED],
];

describe.each<{ flag: string; enabledFlags: string[]; connectionPath: ConnectionPath }>([
    { flag: 'off', enabledFlags: [], connectionPath: 'legacy' },
    { flag: 'on', enabledFlags: ['MeetConnectionOwner'], connectionPath: 'class' },
])('room events with MeetConnectionOwner $flag', ({ enabledFlags, connectionPath }) => {
    beforeEach(() => {
        vi.clearAllMocks();
        roomListeners.clear();
        flags.enabled = new Set(enabledFlags);
        mockState = createMockState();
        decryptionKeyRef.current = null;
        vi.mocked(useRoomContext).mockReturnValue(mockRoom as any);
        vi.mocked(useHistory).mockReturnValue(mockHistory as any);
        vi.mocked(useMeetDispatch).mockReturnValue(mockDispatch);
        vi.mocked(useMeetSelector).mockImplementation((selector) => selector(mockState as any));
        vi.mocked(useMeetStore).mockReturnValue({ getState: getMockState, dispatch: mockDispatch } as any);
        vi.mocked(useMeetCoreClient).mockReturnValue(mockMeetCoreClient as any);
        vi.mocked(useApi).mockReturnValue(mockApi);
        vi.mocked(useMeetingAuthentication).mockReturnValue({ getAccessDetails: mockGetAccessDetails } as any);
        mockGetAccessDetails.mockResolvedValue({ websocketUrl: 'wss://x', accessToken: 'tok' });
        mockHandleMlsSetup.mockResolvedValue({ key: 'group-key', epoch: 1n });
        mockMeetCoreClient.whenReady.mockResolvedValue(undefined);
        mockMeetCoreClient.leaveMeeting.mockResolvedValue(undefined);
        mockMeetCoreClient.logUserRejoin.mockResolvedValue(undefined);
        mockRoom.disconnect.mockResolvedValue(undefined);
        mockRoom.setE2EEEnabled.mockResolvedValue(undefined);
        mockRoom.prepareConnection.mockResolvedValue(undefined);
    });

    afterEach(() => {
        sendMeetingLeft('user');
    });

    const emitEveryRoomEvent = async () => {
        act(() => {
            emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting);
            emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED);
            emitRoomEvent(RoomEvent.Disconnected, undefined);
        });
        await act(() => emitReconnected());
    };

    const expectRoomEventsIgnored = (params: ReturnType<typeof renderRoomEventHandlers>) => {
        expectNoRejoinStarted();
        expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));
        expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
        expect(requestMeetingInfoMock).not.toHaveBeenCalled();
        expect(params.stopPiP).not.toHaveBeenCalled();
        expect(mockHistory.push).not.toHaveBeenCalled();
        expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
    };

    it('ignores room events while not joined', async () => {
        mockState = createMockState({ connection: notJoinedConnection });
        const params = renderRoomEventHandlers();

        await emitEveryRoomEvent();

        expectRoomEventsIgnored(params);
    });

    it('ignores room events once unmounted', async () => {
        const params = renderRoomEventHandlers();
        params.unmount();

        await emitEveryRoomEvent();

        expectRoomEventsIgnored(params);
    });

    describe('Disconnected handler', () => {
        it.each<[string, DisconnectReason | undefined]>([
            ['none', undefined],
            ...[
                DisconnectReason.UNKNOWN_REASON,
                DisconnectReason.SERVER_SHUTDOWN,
                DisconnectReason.JOIN_FAILURE,
                DisconnectReason.MIGRATION,
                DisconnectReason.SIGNAL_CLOSE,
                DisconnectReason.CONNECTION_TIMEOUT,
                DisconnectReason.MEDIA_FAILURE,
            ].map((reason): [string, DisconnectReason] => [DisconnectReason[reason], reason]),
        ])('reason %s starts a rejoin that keeps the meeting and reports the reason', async (name, reason) => {
            const params = renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.Disconnected, reason));
            await waitForRejoinReasons([RejoinReasonInfo.WebsocketDisconnected]);

            expect(mockDispatch).toHaveBeenCalledWith(setIsReconnecting(true));
            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
            expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.reportMeetError).toHaveBeenCalledWith('Room disconnected unexpectedly, rejoining', {
                level: 'warning',
                context: { reason: name },
            });
            expect(mockHistory.push).not.toHaveBeenCalled();
        });

        it('STATE_MISMATCH rejoins with its own reason, no report, and leaves the MLS session for the rejoin to close', async () => {
            const params = renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.STATE_MISMATCH));
            await waitForRejoinReasons([RejoinReasonInfo.LivekitStateMismatch]);

            expect(params.reportMeetError).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(mockMeetCoreClient.leaveMeeting.mock.invocationCallOrder[0]).toBeLessThan(
                mockHandleMlsSetup.mock.invocationCallOrder[0]
            );
        });

        it.each(tearDownReasons)('%s tears down without rejoining', async (_name, reason) => {
            const params = renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.Disconnected, reason));
            await settleLeave();

            expect(getRejoinReasons()).toEqual([]);
            expect(mockDispatch).not.toHaveBeenCalledWith(setIsReconnecting(true));
            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.cleanupMlsState).toHaveBeenCalledTimes(1);
            expect(params.mlsSetupDone.current).toBe(false);
            expect(params.stopPiP).toHaveBeenCalledTimes(1);
        });

        it('on ROOM_DELETED cleans up, saves the meeting, sets the meeting-ended upsell and navigates to the dashboard', async () => {
            const params = renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED));
            await settleLeave();

            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.cleanupMlsState).toHaveBeenCalledTimes(1);
            expect(mockDispatch).toHaveBeenCalledWith(
                setPreviousMeeting({ link: 'https://meet/link', name: 'Design Weekly' })
            );
            expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
            expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
            expect(params.meetingLinkNameRef.current).toBe('');
        });

        it('on PARTICIPANT_REMOVED saves the meeting, sets the removed upsell and navigates', async () => {
            renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.PARTICIPANT_REMOVED));
            await settleLeave();

            expect(mockDispatch).toHaveBeenCalledWith(
                setPreviousMeeting({ link: 'https://meet/link', name: 'Design Weekly' })
            );
            expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.RemovedFromMeeting));
            expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
        });

        it('tears down and reports a duplicate identity disconnect without rejoining or navigating', async () => {
            const params = renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.DUPLICATE_IDENTITY));
            await settleLeave();

            expect(getRejoinReasons()).toEqual([]);
            expect(mockDispatch).not.toHaveBeenCalledWith(setIsReconnecting(true));
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.cleanupMlsState).toHaveBeenCalledTimes(1);
            expect(params.reportMeetError).toHaveBeenCalledWith('Room disconnected unexpectedly', {
                context: { error: 'DUPLICATE_IDENTITY' },
            });
            expect(mockHistory.push).not.toHaveBeenCalled();
        });

        it('skips leaveMeeting while a full reconnection is active', () => {
            const { result } = renderRoomEventHandlers();
            startRejoinStuckLeavingTheRoom(result.current.performFullReconnection);

            act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.CLIENT_INITIATED));

            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
        });

        it('keeps the meeting link name and the running rejoin on a client-initiated disconnect', () => {
            const { result, meetingLinkNameRef } = renderRoomEventHandlers();
            startRejoinStuckLeavingTheRoom(result.current.performFullReconnection);

            act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.CLIENT_INITIATED));

            expect(meetingLinkNameRef.current).toBe('meeting-abc');
            expect(result.current.isReconnecting()).toBe(true);
        });

        it.each(meetingEndingReasons)(
            'on %s during a rejoin leaves the meeting after cancelling the run',
            async (_name, reason) => {
                const { result, meetingLinkNameRef } = renderRoomEventHandlers();
                startRejoinStuckLeavingTheRoom(result.current.performFullReconnection);

                act(() => emitRoomEvent(RoomEvent.Disconnected, reason));
                await settleLeave();

                expect(result.current.isReconnecting()).toBe(false);
                expect(mockDispatch).toHaveBeenCalledWith(setIsReconnecting(false));
                expect(meetingLinkNameRef.current).toBe('');
                expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            }
        );

        it('clears the meeting link name on a duplicate identity disconnect', () => {
            const { meetingLinkNameRef } = renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.DUPLICATE_IDENTITY));

            expect(meetingLinkNameRef.current).toBe('');
        });

        it('does not save the meeting or set the meeting-ended upsell when the host is ending it at its time limit', async () => {
            mockState = createMockState({
                meetAppState: meetAppStateReducer.meetAppState(undefined, setIsHostEndingAtTimeLimit(true)),
            });
            renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED));
            await settleLeave();

            expect(mockDispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: setPreviousMeeting.type }));
            expect(mockDispatch).not.toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
            expect(mockState.meetAppState.isHostEndingAtTimeLimit).toBe(false);
            expect(mockHistory.push).toHaveBeenCalledTimes(1);
            expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
        });

        describe('when the server ends the meeting for its time limit', () => {
            const endMeetingForTimeLimit = async () => {
                act(() =>
                    emitRoomEvent(
                        RoomEvent.DataReceived,
                        new TextEncoder().encode(MeetingEndedReasons.TimeLimitExceeded),
                        undefined,
                        undefined,
                        ROOM_DELETED_TOPIC
                    )
                );
                act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED));
                await settleLeave();
            };

            beforeEach(() => {
                flags.enabled.add('MeetUpsell');
            });

            it('shows the host the meeting-ended modal and no upsell while MeetUpsell is off', async () => {
                flags.enabled.delete('MeetUpsell');
                renderRoomEventHandlers();

                await endMeetingForTimeLimit();

                expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
                expect(mockDispatch).not.toHaveBeenCalledWith(
                    setUpsellModalType(UpsellModalTypes.MeetingExpiredHostFree)
                );
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
            });

            it('shows the free host expiry upsell to the guest who started the instant meeting', async () => {
                mockState = createMockState({
                    participants: {
                        localParticipantIdentity: 'guest',
                        participantsMap: { guest: {} },
                        isGuestAdmin: true,
                    },
                });
                renderRoomEventHandlers();

                await endMeetingForTimeLimit();

                expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingExpiredHostFree));
                expect(mockDispatch).not.toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
            });

            it('shows the paid host expiry modal to a host with paid Meet', async () => {
                mockState = createMockState({ user: { value: { hasPaidMeet: true } } });
                renderRoomEventHandlers();

                await endMeetingForTimeLimit();

                expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingExpiredHostPaid));
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
            });

            it('shows a participant the meeting-ended modal', async () => {
                mockState = createMockState({
                    participants: { localParticipantIdentity: 'guest', participantsMap: { guest: {} } },
                });
                renderRoomEventHandlers();

                await endMeetingForTimeLimit();

                expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
            });
        });

        const meetingEndingDisconnects = [
            [DisconnectReason.ROOM_DELETED, 'meeting_ended'],
            [DisconnectReason.PARTICIPANT_REMOVED, 'removed'],
            [DisconnectReason.ROOM_CLOSED, 'meeting_ended'],
            [DisconnectReason.DUPLICATE_IDENTITY, 'joined_elsewhere'],
        ].map(([reason, leaveReason]) => [DisconnectReason[reason as DisconnectReason], leaveReason, reason]);

        it.each(meetingEndingDisconnects)(
            'sends meeting_left once for a %s disconnect in the call as %s, connected',
            (_name, leaveReason, reason) => {
                trackCallJoined(connectionPath);
                renderRoomEventHandlers();

                act(() => emitRoomEvent(RoomEvent.Disconnected, reason));

                expect(getMeetingLeftReasons()).toEqual([leaveReason]);
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.meeting_left,
                    { leaveReason, hadRejoin: false, connectionState: 'connected', connectionPath },
                    { rejoins: 0, durationMs: expect.any(Number) }
                );
            }
        );

        it.each(meetingEndingDisconnects)(
            'sends meeting_left for a %s disconnect during a rejoin run as %s, reconnecting',
            (_name, leaveReason, reason) => {
                trackCallJoined(connectionPath);
                const { result } = renderRoomEventHandlers();
                startRejoinStuckLeavingTheRoom(result.current.performFullReconnection);

                act(() => emitRoomEvent(RoomEvent.Disconnected, reason));

                expect(getMeetingLeftReasons()).toEqual([leaveReason]);
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.meeting_left,
                    { leaveReason, hadRejoin: true, connectionState: 'reconnecting', connectionPath },
                    { rejoins: 1, durationMs: expect.any(Number) }
                );
            }
        );

        it('does not send meeting_left for a CLIENT_INITIATED disconnect, as the leave that caused it sends it', () => {
            trackCallJoined(connectionPath);
            renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.CLIENT_INITIATED));

            expect(getMeetingLeftReasons()).toEqual([]);
        });

        it.runIf(connectionPath === 'class')(
            'does not report a DUPLICATE_IDENTITY disconnect or send meeting_left for it while the user is leaving',
            async () => {
                trackCallJoined(connectionPath);
                const { result, reportMeetError } = renderRoomEventHandlers();
                const releaseRoomDisconnect = holdRoomDisconnect();

                sendMeetingLeft('user');
                const leaving = result.current.leave!({ reason: 'user' });
                act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.DUPLICATE_IDENTITY));
                releaseRoomDisconnect();
                await act(() => leaving);

                expect(getMeetingLeftReasons()).toEqual(['user']);
                expect(reportMeetError).not.toHaveBeenCalled();
                expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
                expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            }
        );

        it.each<[string, DisconnectReason | undefined]>([
            ['none', undefined],
            ['SERVER_SHUTDOWN', DisconnectReason.SERVER_SHUTDOWN],
        ])('does not send meeting_left for a %s disconnect, which rejoins', async (_name, reason) => {
            trackCallJoined(connectionPath);
            renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.Disconnected, reason));
            await waitForRejoinReasons([RejoinReasonInfo.WebsocketDisconnected]);

            expect(getMeetingLeftReasons()).toEqual([]);
        });

        describe('with breakout rooms', () => {
            const BREAKOUT_ROOM = 'ABCDEFGHJK-0A1B2C';
            const OTHER_BREAKOUT_ROOM = 'ABCDEFGHJK-3D4E5F';

            const renderInBreakoutRoom = async () => {
                const params = renderRoomEventHandlers();
                await act(() => params.result.current.switchRoom(BREAKOUT_ROOM));
                expect(mockState.breakoutRooms.currentRoomName).toBe(BREAKOUT_ROOM);
                return params;
            };

            const disconnectAndSwitchTo = (
                params: ReturnType<typeof renderRoomEventHandlers>,
                reason: DisconnectReason,
                roomName: string | null
            ) =>
                act(async () => {
                    emitRoomEvent(RoomEvent.Disconnected, reason);
                    await vi.waitFor(() => expect(mockState.breakoutRooms.currentRoomName).toBe(roomName));
                    await vi.waitFor(() => expect(params.result.current.isReconnecting()).toBe(false));
                });

            it('keeps the meeting through the disconnect a room switch causes, as the switch tears the room down itself', async () => {
                trackCallJoined(connectionPath);
                mockRoom.disconnect.mockImplementation(async () => {
                    emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.CLIENT_INITIATED);
                });

                const params = await renderInBreakoutRoom();

                expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
                expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
                expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));
                expect(params.stopPiP).not.toHaveBeenCalled();
                expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
                expect(getMeetingLeftReasons()).toEqual([]);
            });

            let decryptionKey: CryptoKey;
            let encryptedLabel: string;

            beforeAll(async () => {
                decryptionKey = await deriveEncryptionKeyFromSessionKey({
                    data: crypto.getRandomValues(new Uint8Array(32)),
                    algorithm: 'aes256',
                });
                encryptedLabel = await encryptBreakoutLabelWithKey(decryptionKey, 'Design');
            });

            const sessionResponse = (myRoomName: string | null) => ({
                Session: {
                    State: 'Open',
                    Rooms: [
                        { RoomName: BREAKOUT_ROOM, EncryptedLabel: encryptedLabel },
                        { RoomName: OTHER_BREAKOUT_ROOM, EncryptedLabel: encryptedLabel },
                    ],
                    AllowReturnToMain: false,
                    ReturnBy: null,
                    MyRoomName: myRoomName,
                    Assignments: null,
                },
            });

            const renderWithBreakoutRoomsController = () => {
                flags.enabled.add('MeetBreakoutRooms');
                const store = configureStore({
                    reducer: rootReducer,
                    middleware: (getDefaultMiddleware) =>
                        getDefaultMiddleware({ thunk: { extraArgument: { api: mockApi } } }),
                });
                store.dispatch(roomJoined());
                vi.mocked(useMeetDispatch).mockReturnValue(store.dispatch);
                vi.mocked(useMeetSelector).mockImplementation((selector) => selector(store.getState()));
                vi.mocked(useMeetStore).mockReturnValue(store as any);
                return { store, params: renderRoomEventHandlers() };
            };

            beforeEach(() => {
                mockApi.mockResolvedValue({ Session: null });
                decryptionKeyRef.current = decryptionKey;
            });

            it.each<[string, DisconnectReason, number[], number]>([
                ['ROOM_DELETED', DisconnectReason.ROOM_DELETED, [API_CUSTOM_ERROR_CODES.NOT_FOUND], 0],
                [
                    'PARTICIPANT_REMOVED',
                    DisconnectReason.PARTICIPANT_REMOVED,
                    [API_CUSTOM_ERROR_CODES.NOT_FOUND, API_CUSTOM_ERROR_CODES.PERMISSION_DENIED],
                    1,
                ],
            ])(
                'in a breakout room, %s sends the participant back to the main room instead of ending the meeting',
                async (_name, reason, silencedErrors, sessionReads) => {
                    trackCallJoined(connectionPath);
                    const params = await renderInBreakoutRoom();

                    await disconnectAndSwitchTo(params, reason, null);

                    expect(mockApi).toHaveBeenCalledTimes(sessionReads);
                    expect(mockDispatch).toHaveBeenCalledWith(breakoutRoomLeft(BREAKOUT_ROOM));
                    expect(mockGetAccessDetails).toHaveBeenLastCalledWith(
                        expect.objectContaining({ target: { returnToMain: true }, silence: silencedErrors })
                    );
                    expect(mockHandleMlsSetup).toHaveBeenLastCalledWith(
                        'meeting-abc',
                        'tok',
                        'pw',
                        false,
                        'actionable',
                        expect.any(Function)
                    );
                    expect(mockHistory.push).not.toHaveBeenCalled();
                    expect(mockDispatch).not.toHaveBeenCalledWith(
                        expect.objectContaining({ type: setUpsellModalType.type })
                    );
                    expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));
                    expect(params.stopPiP).not.toHaveBeenCalled();
                    expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
                    expect(getMeetingLeftReasons()).toEqual([]);
                }
            );

            it('in a breakout room, PARTICIPANT_REMOVED of a move to another breakout room joins that room', async () => {
                const params = await renderInBreakoutRoom();
                mockApi.mockResolvedValueOnce(sessionResponse(OTHER_BREAKOUT_ROOM));

                await disconnectAndSwitchTo(params, DisconnectReason.PARTICIPANT_REMOVED, OTHER_BREAKOUT_ROOM);

                expect(mockGetAccessDetails).toHaveBeenLastCalledWith(
                    expect.objectContaining({ target: { breakoutRoomName: OTHER_BREAKOUT_ROOM } })
                );
                expect(mockHandleMlsSetup).toHaveBeenLastCalledWith(
                    OTHER_BREAKOUT_ROOM,
                    'tok',
                    'pw',
                    false,
                    'actionable',
                    expect.any(Function)
                );
                expect(mockDispatch).toHaveBeenCalledWith(breakoutRoomLeft(BREAKOUT_ROOM));
                expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));
                expect(mockHistory.push).not.toHaveBeenCalled();
                expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
            });

            it.each([
                ['ROOM_DELETED', DisconnectReason.ROOM_DELETED],
                ['PARTICIPANT_REMOVED', DisconnectReason.PARTICIPANT_REMOVED],
            ])('back in the main room, %s still ends the meeting', async (_name, reason) => {
                const params = await renderInBreakoutRoom();
                await act(() => params.result.current.switchRoom(null));
                mockGetAccessDetails.mockClear();

                act(() => emitRoomEvent(RoomEvent.Disconnected, reason));
                await settleLeave();

                expect(mockGetAccessDetails).not.toHaveBeenCalled();
                expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
                expect(params.meetingLinkNameRef.current).toBe('');
            });

            it('in a breakout room the breakout rooms controller follows, PARTICIPANT_REMOVED ends the call as removed from the meeting when the main room refuses the participant', async () => {
                const { store, params } = renderWithBreakoutRoomsController();
                await act(async () => {
                    store.dispatch(
                        breakoutSessionFetched({
                            state: 'Open',
                            rooms: [{ roomName: BREAKOUT_ROOM, label: 'Design' }],
                            allowReturnToMain: true,
                            returnBy: null,
                            myRoomName: BREAKOUT_ROOM,
                            assignments: null,
                        })
                    );
                    await vi.waitFor(() => expect(selectCurrentBreakoutRoomName(store.getState())).toBe(BREAKOUT_ROOM));
                    await vi.waitFor(() => expect(params.result.current.isReconnecting()).toBe(false));
                });
                mockGetAccessDetails.mockRejectedValueOnce({
                    name: 'StatusCodeError',
                    status: 422,
                    data: {
                        Code: API_CUSTOM_ERROR_CODES.PERMISSION_DENIED,
                        Error: 'You must be an active participant of the meeting',
                    },
                });

                await act(async () => {
                    emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.PARTICIPANT_REMOVED);
                    await vi.waitFor(() => expect(params.result.current.isReconnecting()).toBe(false));
                });

                expect(selectUpsellModalType(store.getState())).toBe(UpsellModalTypes.RemovedFromMeeting);
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
                expect(selectReconnectionFailed(store.getState())).toBe(false);
                expect(params.meetingLinkNameRef.current).toBe('');
            });

            it('in a breakout room the breakout rooms controller follows, a move to another breakout room that refuses the token ends in the main room', async () => {
                const { store, params } = renderWithBreakoutRoomsController();
                const assignTo = (myRoomName: string) =>
                    act(async () => {
                        store.dispatch(
                            breakoutSessionFetched({
                                state: 'Open',
                                rooms: [
                                    { roomName: BREAKOUT_ROOM, label: 'Design' },
                                    { roomName: OTHER_BREAKOUT_ROOM, label: 'Marketing' },
                                ],
                                allowReturnToMain: true,
                                returnBy: null,
                                myRoomName,
                                assignments: null,
                            })
                        );
                        await vi.waitFor(() => expect(mockGetAccessDetails).toHaveBeenCalled());
                        await vi.waitFor(() => expect(params.result.current.isReconnecting()).toBe(false));
                    });
                await assignTo(BREAKOUT_ROOM);
                expect(selectCurrentBreakoutRoomName(store.getState())).toBe(BREAKOUT_ROOM);
                mockGetAccessDetails.mockClear();
                mockGetAccessDetails.mockRejectedValueOnce({
                    name: 'StatusCodeError',
                    status: 422,
                    data: { Code: API_CUSTOM_ERROR_CODES.PERMISSION_DENIED, Error: 'Not assigned to this room' },
                });

                await assignTo(OTHER_BREAKOUT_ROOM);
                await act(() => vi.waitFor(() => expect(selectCurrentBreakoutRoomName(store.getState())).toBeNull()));

                expect(mockGetAccessDetails.mock.calls.map(([{ target }]) => target)).toEqual([
                    { breakoutRoomName: OTHER_BREAKOUT_ROOM },
                    { returnToMain: true },
                ]);
                expect(selectReconnectionFailed(store.getState())).toBe(false);
                expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
            });

            it('in a breakout room the breakout rooms controller follows, PARTICIPANT_REMOVED of a move to another breakout room joins that room and stays there', async () => {
                const { store, params } = renderWithBreakoutRoomsController();
                await act(async () => {
                    store.dispatch(
                        breakoutSessionFetched({
                            state: 'Open',
                            rooms: [
                                { roomName: BREAKOUT_ROOM, label: 'Design' },
                                { roomName: OTHER_BREAKOUT_ROOM, label: 'Design' },
                            ],
                            allowReturnToMain: false,
                            returnBy: null,
                            myRoomName: BREAKOUT_ROOM,
                            assignments: null,
                        })
                    );
                    await vi.waitFor(() => expect(selectCurrentBreakoutRoomName(store.getState())).toBe(BREAKOUT_ROOM));
                    await vi.waitFor(() => expect(params.result.current.isReconnecting()).toBe(false));
                });
                mockGetAccessDetails.mockClear();
                mockApi.mockResolvedValue(sessionResponse(OTHER_BREAKOUT_ROOM));

                await act(async () => {
                    emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.PARTICIPANT_REMOVED);
                    await vi.waitFor(() => expect(mockGetAccessDetails).toHaveBeenCalled());
                    await vi.waitFor(() => expect(params.result.current.isReconnecting()).toBe(false));
                });

                expect(mockGetAccessDetails.mock.calls.map(([{ target }]) => target)).toEqual([
                    { breakoutRoomName: OTHER_BREAKOUT_ROOM },
                ]);
                expect(selectCurrentBreakoutRoomName(store.getState())).toBe(OTHER_BREAKOUT_ROOM);
                expect(selectReconnectionFailed(store.getState())).toBe(false);
                expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
            });

            it('forgets the reason the server sent before deleting a breakout room, so the main room ending later does not show it', async () => {
                flags.enabled.add('MeetUpsell');
                const params = await renderInBreakoutRoom();
                act(() =>
                    emitRoomEvent(
                        RoomEvent.DataReceived,
                        new TextEncoder().encode(MeetingEndedReasons.TimeLimitExceeded),
                        undefined,
                        undefined,
                        ROOM_DELETED_TOPIC
                    )
                );

                await disconnectAndSwitchTo(params, DisconnectReason.ROOM_DELETED, null);
                act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED));
                await settleLeave();

                expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
                expect(mockDispatch).not.toHaveBeenCalledWith(
                    setUpsellModalType(UpsellModalTypes.MeetingExpiredHostFree)
                );
            });
        });
    });

    describe('Reconnected handler', () => {
        const meetingGoneError = {
            name: 'StatusCodeError',
            status: 422,
            data: { Code: 2501, Error: 'Meeting does not exist' },
        };

        beforeEach(() => {
            mockRoom.disconnect.mockImplementation(async () => {
                await Promise.resolve();
                emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.CLIENT_INITIATED);
            });
        });

        it('ends the meeting once, as when the server deletes the room, when the meeting no longer exists', async () => {
            requestMeetingInfoMock.mockRejectedValue(meetingGoneError);
            const params = renderRoomEventHandlers();

            await act(() => emitReconnected());
            await settleLeave();

            expect(requestMeetingInfoMock).toHaveBeenCalledWith(mockApi, 'meeting-abc', [2501]);
            expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.cleanupMlsState).toHaveBeenCalledTimes(1);
            expect(params.stopPiP).toHaveBeenCalledTimes(1);
            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
            expect(mockDispatch).toHaveBeenCalledWith(
                setPreviousMeeting({ link: 'https://meet/link', name: 'Design Weekly' })
            );
            expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
            expect(mockHistory.push).toHaveBeenCalledTimes(1);
            expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
            expect(params.meetingLinkNameRef.current).toBe('');
            expect(params.reportMeetError).not.toHaveBeenCalled();
        });

        it('sends meeting_left once as meeting_ended when the meeting no longer exists', async () => {
            requestMeetingInfoMock.mockRejectedValue(meetingGoneError);
            trackCallJoined(connectionPath);
            renderRoomEventHandlers();

            await act(() => emitReconnected());

            expect(getMeetingLeftReasons()).toEqual(['meeting_ended']);
        });

        it.each([
            ['the meeting still exists', () => requestMeetingInfoMock.mockResolvedValue({ MeetingInfo: {} })],
            [
                'the request fails for another reason',
                () =>
                    requestMeetingInfoMock.mockRejectedValue(
                        Object.assign(new Error('Network error'), { name: 'NetworkError' })
                    ),
            ],
        ])('keeps the meeting when %s', async (_name, mockResponse) => {
            mockResponse();
            const params = renderRoomEventHandlers();

            await act(() => emitReconnected());

            expect(mockRoom.disconnect).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
            expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));
            expect(mockHistory.push).not.toHaveBeenCalled();
            expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
        });

        it('reports an unexpected failure of the check as a warning, without the request and its meeting link', async () => {
            const error = Object.assign(new ApiError('Internal Server Error', 500, 'StatusCodeError'), {
                data: { Code: 2500, Error: 'Internal error' },
                config: { url: 'meet/v1/meetings/links/meeting-abc' },
            });
            requestMeetingInfoMock.mockRejectedValue(error);
            const params = renderRoomEventHandlers();

            await act(() => emitReconnected());

            expect(params.reportMeetError).toHaveBeenCalledTimes(1);
            expect(params.reportMeetError).toHaveBeenCalledWith('Meeting check after reconnect failed', {
                level: 'warning',
                context: {
                    error: {
                        name: 'StatusCodeError',
                        status: 500,
                        statusText: 'Internal Server Error',
                        data: { Code: 2500, Error: 'Internal error' },
                    },
                },
            });
        });

        it('does not report the check failing while offline', async () => {
            requestMeetingInfoMock.mockRejectedValue(Object.assign(new Error('Offline'), { name: 'OfflineError' }));
            const params = renderRoomEventHandlers();

            await act(() => emitReconnected());

            expect(params.reportMeetError).not.toHaveBeenCalled();
        });

        it('does nothing when the meeting was left while its info was requested', async () => {
            let rejectMeetingInfo!: (error: unknown) => void;
            requestMeetingInfoMock.mockReturnValue(
                new Promise((_resolve, reject) => {
                    rejectMeetingInfo = reject;
                })
            );
            const params = renderRoomEventHandlers();

            const reconnected = emitReconnected();
            params.meetingLinkNameRef.current = '';
            rejectMeetingInfo(meetingGoneError);
            await act(() => reconnected);

            expect(mockRoom.disconnect).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
            expect(mockDispatch).not.toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
            expect(mockHistory.push).not.toHaveBeenCalled();
        });
    });

    describe('DataReceived handler', () => {
        const encode = (text: string) => new TextEncoder().encode(text);

        it('stores the reason the server sends before deleting the room, with the host status', () => {
            renderRoomEventHandlers();

            act(() =>
                emitRoomEvent(
                    RoomEvent.DataReceived,
                    encode('TimeLimitExceeded'),
                    undefined,
                    undefined,
                    ROOM_DELETED_TOPIC
                )
            );

            expect(mockDispatch).toHaveBeenCalledWith(
                setMeetingEndedReason({ reason: 'TimeLimitExceeded', isLocalParticipantHost: true })
            );
        });

        it('ignores a participant publishing on the room-deleted topic', () => {
            renderRoomEventHandlers();
            mockDispatch.mockClear();

            act(() =>
                emitRoomEvent(
                    RoomEvent.DataReceived,
                    encode('TimeLimitExceeded'),
                    { identity: 'attacker' },
                    undefined,
                    ROOM_DELETED_TOPIC
                )
            );

            expect(mockDispatch).not.toHaveBeenCalled();
        });
    });

    describe('ConnectionStateChanged handler', () => {
        beforeEach(() => vi.useFakeTimers());
        afterEach(() => vi.useRealTimers());

        it('exposes the LiveKit connection state as it changes', () => {
            const { result } = renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting));
            expect(result.current.liveKitConnectionState).toBe(ConnectionState.Reconnecting);

            act(() => emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Connected));
            expect(result.current.liveKitConnectionState).toBe(ConnectionState.Connected);
        });

        it('stops exposing a reconnecting state once LiveKit disconnects', () => {
            const { result } = renderRoomEventHandlers();

            act(() => emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting));
            act(() => {
                emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Disconnected);
                emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.CLIENT_INITIATED);
            });

            expect([null, ConnectionState.Disconnected]).toContain(result.current.liveKitConnectionState);
        });

        describe('reconnect stall watchdog', () => {
            const advanceTimers = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

            it('triggers a full reconnection when LiveKit stays reconnecting past the timeout', async () => {
                const { reportMeetError } = renderRoomEventHandlers();

                act(() => emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.SignalReconnecting));
                await advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS - 1);
                expectNoRejoinStarted();

                await advanceTimers(1);
                expect(getRejoinReasons()).toEqual([RejoinReasonInfo[RejoinReasonInfo.LivekitConnectionTimeout]]);
                expect(reportMeetError).toHaveBeenCalledWith(STALL_REPORT, expect.anything());
            });

            it('keeps the timeout running across Reconnecting and SignalReconnecting flips', async () => {
                renderRoomEventHandlers();

                act(() => emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.SignalReconnecting));
                await advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS / 2);
                act(() => {
                    emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting);
                    emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.SignalReconnecting);
                });
                await advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS / 2);

                expect(getRejoinReasons()).toEqual([RejoinReasonInfo[RejoinReasonInfo.LivekitConnectionTimeout]]);
            });

            it('still triggers when LiveKit drops again right after reconnecting', async () => {
                renderRoomEventHandlers();

                act(() => {
                    emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting);
                    emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Connected);
                    emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.SignalReconnecting);
                });
                await advanceTimers(4 * SECOND);
                await advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                expect(getRejoinReasons()).toEqual([RejoinReasonInfo[RejoinReasonInfo.LivekitConnectionTimeout]]);
            });

            it.each([ConnectionState.Connected, ConnectionState.Disconnected])(
                'cancels when LiveKit reaches %s',
                async (state) => {
                    const { reportMeetError } = renderRoomEventHandlers();

                    act(() => {
                        emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting);
                        emitRoomEvent(RoomEvent.ConnectionStateChanged, state);
                    });
                    await advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                    expectNoRejoinStarted();
                    expect(reportMeetError).not.toHaveBeenCalledWith(STALL_REPORT, expect.anything());
                }
            );

            it('rejoins once when LiveKit gives up reconnecting before the timeout', async () => {
                renderRoomEventHandlers();

                act(() => emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.SignalReconnecting));
                await advanceTimers(53 * SECOND);
                act(() => {
                    emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Disconnected);
                    emitRoomEvent(RoomEvent.Disconnected, undefined);
                });
                await advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                expect(getRejoinReasons()).toEqual([RejoinReasonInfo[RejoinReasonInfo.WebsocketDisconnected]]);
            });

            it('does not trigger while a full reconnection is already running', async () => {
                const { result, reportMeetError } = renderRoomEventHandlers();
                startRejoinStuckLeavingTheRoom(result.current.performFullReconnection);

                act(() => emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting));
                await advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                expect(reportMeetError).not.toHaveBeenCalledWith(STALL_REPORT, expect.anything());
                expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
            });

            it('does not start while not joined', async () => {
                mockState = createMockState({ connection: notJoinedConnection });
                const { reportMeetError } = renderRoomEventHandlers();

                act(() => emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting));
                await advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                expectNoRejoinStarted();
                expect(reportMeetError).not.toHaveBeenCalledWith(STALL_REPORT, expect.anything());
            });

            it('does not trigger after a Leave while LiveKit is reconnecting', async () => {
                const { rerender, reportMeetError, meetingLinkNameRef } = renderRoomEventHandlers();

                act(() => emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting));
                meetingLinkNameRef.current = '';
                act(() => {
                    mockDispatch(setJoinedRoom(false));
                });
                rerender();
                await advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                expectNoRejoinStarted();
                expect(reportMeetError).not.toHaveBeenCalledWith(STALL_REPORT, expect.anything());
            });

            it.runIf(connectionPath === 'class')(
                'does not trigger while a Leave started during a LiveKit reconnect is still disconnecting the room',
                async () => {
                    const { result, reportMeetError } = renderRoomEventHandlers();
                    const releaseRoomDisconnect = holdRoomDisconnect();

                    act(() => emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting));
                    await advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS - 1);
                    const leaving = result.current.leave!({ reason: 'user' });
                    await advanceTimers(1);

                    expect(reportMeetError).not.toHaveBeenCalledWith(STALL_REPORT, expect.anything());
                    expect(mockDispatch).not.toHaveBeenCalledWith(setIsReconnecting(true));

                    releaseRoomDisconnect();
                    await act(() => leaving);
                }
            );

            it('cancels when the hooks unmount', async () => {
                const { unmount, reportMeetError } = renderRoomEventHandlers();

                act(() => emitRoomEvent(RoomEvent.ConnectionStateChanged, ConnectionState.Reconnecting));
                unmount();
                await advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                expectNoRejoinStarted();
                expect(reportMeetError).not.toHaveBeenCalledWith(STALL_REPORT, expect.anything());
            });
        });
    });
});
