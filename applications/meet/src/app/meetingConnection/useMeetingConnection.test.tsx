import { useHistory } from 'react-router-dom';

import { useRoomContext } from '@livekit/components-react';
import { MeetCoreErrorEnum, RejoinReasonInfo } from '@proton-meet/proton-meet-core';
import type { UnknownAction } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';
import { ConnectionError, ConnectionState, DisconnectReason } from 'livekit-client';
import type { Mock } from 'vitest';

import { useMeetDispatch, useMeetSelector, useMeetStore } from '@proton/meet/store/hooks';
import {
    breakoutRoomLeft,
    breakoutRoomsReducer,
    breakoutSwitchFinished,
    breakoutSwitchStarted,
    currentBreakoutRoomChanged,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import { resetChatAndReactions } from '@proton/meet/store/slices/chatAndReactionsSlice';
import {
    setIsReconnecting,
    roomJoined,
    setJoinedRoom,
    setMlsRetrying,
    setPrejoinParticipantCount,
    setReconnectionFailed,
} from '@proton/meet/store/slices/connectionSlice';
import {
    deviceManagementReducer,
    setInitialAudioState,
    setInitialCameraState,
    setUserCameraIntent,
    setUserMicrophoneIntent,
} from '@proton/meet/store/slices/deviceManagementSlice';
import type { DeviceManagementState } from '@proton/meet/store/slices/deviceManagementSlice/types';
import {
    meetAppStateReducer,
    setIsHostEndingAtTimeLimit,
    setPreviousMeeting,
    setUpsellModalType,
} from '@proton/meet/store/slices/meetAppStateSlice';
import { resetParticipantMaps } from '@proton/meet/store/slices/participants/participantsSlice';
import { hydrateMeetingPolicies } from '@proton/meet/store/slices/settings';
import type { ConnectionPath } from '@proton/meet/telemetry/events';
import { TelemetryMeetConnectionEvents, sendMeetConnectionEvent } from '@proton/meet/telemetry/meetTelemetry';
import { UpsellModalTypes } from '@proton/meet/types/types';
import { deriveEncryptionKeyFromSessionKey, encryptBreakoutLabelWithKey } from '@proton/meet/utils/cryptoUtils';
import { MINUTE, SECOND } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { useMeetCoreClient } from '../contexts/MeetCoreClientContext';
import { useMeetingAuthentication } from '../hooks/srp/useMeetingAuthentication';
import { useConnectionHealthCheck } from '../hooks/useConnectionHealthCheck';
import { sendMeetingLeft, trackCallJoined } from '../telemetry/meetingLeft';
import { MEET_CORE_JOIN_TIMEOUT_MS, MEET_CORE_STALL_TIMEOUT_MS } from '../wasm/meetCoreStallRecovery';
import { MLS_CHECK_INTERVAL_MS } from './ConnectionHealthCheck';
import { OFFLINE_GIVE_UP_MS, OFFLINE_RECHECK_MS, REJOIN_RETRY_DELAYS_MS } from './rejoinAttempts';
import type { LeaveOptions, MeetingAccessDetails } from './types';
import { type UseMeetingConnectionResult, useMeetingConnection } from './useMeetingConnection';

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
vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    sendMeetConnectionEvent: vi.fn(),
}));
vi.mock('../contexts/MeetCoreClientContext', () => ({ useMeetCoreClient: vi.fn() }));
vi.mock('../hooks/srp/useMeetingAuthentication', () => ({ useMeetingAuthentication: vi.fn() }));

const useRoomContextMock = useRoomContext as unknown as Mock;
const useMeetDispatchMock = useMeetDispatch as unknown as Mock;
const useMeetSelectorMock = useMeetSelector as unknown as Mock;
const useMeetStoreMock = useMeetStore as unknown as Mock;
const useMeetCoreClientMock = useMeetCoreClient as unknown as Mock;
const useMeetingAuthenticationMock = useMeetingAuthentication as unknown as Mock;
const useHistoryMock = useHistory as unknown as Mock;

const mockGetAccessDetails = vi.fn();
const mockApi = vi.fn();

const enableFlags = (...names: string[]) => names.forEach((name) => flags.enabled.add(name));

const refused = {
    name: 'StatusCodeError',
    status: 422,
    data: { Code: API_CUSTOM_ERROR_CODES.PERMISSION_DENIED, Error: 'Not assigned to this room' },
};

const noFailure = { failureReason: 'n/a', errorKind: 'n/a' };

const reduceDeviceManagement = deviceManagementReducer.deviceManagement;
const reduceBreakoutRooms = breakoutRoomsReducer.breakoutRooms;
const waitingRoomState = (waitingRoom: boolean, canManageWaitingRoom: boolean) => ({
    meetSettings: { waitingRoomSetting: waitingRoom },
    meetingInfoModel: { value: { meetingInfo: { ManageWaitingRoom: canManageWaitingRoom } } },
    currentMeeting: { navigationSeed: null, meetingPassword: 'pw' },
});
const initialMeetAppState = meetAppStateReducer.meetAppState(undefined, { type: 'init' });
let storeState: {
    deviceManagement: DeviceManagementState;
    meetAppState: typeof initialMeetAppState;
    breakoutRooms: ReturnType<typeof reduceBreakoutRooms>;
} & ReturnType<typeof waitingRoomState>;
const applyToStore = (...actions: UnknownAction[]) => {
    storeState = {
        ...storeState,
        deviceManagement: actions.reduce(reduceDeviceManagement, storeState.deviceManagement),
        breakoutRooms: actions.reduce(reduceBreakoutRooms, storeState.breakoutRooms),
    };
};
const getCurrentRoomName = () => storeState.breakoutRooms.currentRoomName;
const setStoreState = ({
    waitingRoom,
    canManageWaitingRoom,
}: {
    waitingRoom: boolean;
    canManageWaitingRoom: boolean;
}) => {
    storeState = { ...storeState, ...waitingRoomState(waitingRoom, canManageWaitingRoom) };
};

const getMockState = () => ({ ...storeState, meetingInfoModel: { value: { meetingName: 'Design Weekly' } } });
const mockDispatch: Mock = vi.fn((action) =>
    typeof action === 'function' ? action(mockDispatch, getMockState, { api: mockApi }) : applyToStore(action)
);
const mockHistory = { push: vi.fn() };

const mockRoom = {
    state: ConnectionState.Disconnected,
    setE2EEEnabled: vi.fn().mockResolvedValue(undefined),
    prepareConnection: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn().mockResolvedValue(undefined),
    on: vi.fn(),
    off: vi.fn(),
};

const createDeferred = <T,>() => {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
    });
    return { promise, resolve, reject };
};

const mockMeetCoreClient = {
    whenReady: vi.fn().mockResolvedValue(undefined),
    leaveMeeting: vi.fn().mockResolvedValue(undefined),
    logUserRejoin: vi.fn().mockResolvedValue(undefined),
    restart: vi.fn().mockResolvedValue(true),
    isMlsUpToDate: vi.fn().mockResolvedValue(true),
};

const createParams = (overrides: Record<string, any> = {}): any => ({
    meetingLinkRef: { current: 'https://meet/link' },
    meetingLinkNameRef: { current: 'meeting-abc' },
    meetingPassword: 'pw',
    displayName: 'Alice',
    decryptionKeyRef: { current: null },
    mlsSetupDone: { current: false },
    accessTokenRef: { current: null },
    keyProvider: { setKeyWithEpoch: vi.fn().mockResolvedValue(undefined) },
    keyRotationScheduler: { schedule: vi.fn().mockResolvedValue(undefined) },
    handleMlsSetup: vi.fn().mockResolvedValue({ key: 'group-key', epoch: 1n }),
    reportMLSRelatedError: vi.fn(),
    connectWithStunFallbackToTurnRelay: vi.fn().mockResolvedValue({ stunFailed: false, connectionAttempts: 2 }),
    cleanupMlsState: vi.fn(),
    allowHealthCheck: vi.fn(),
    disallowHealthCheck: vi.fn(),
    initializeDevices: vi.fn().mockResolvedValue(undefined),
    getParticipants: vi.fn().mockResolvedValue(undefined),
    getQueryParticipantsCount: vi.fn().mockResolvedValue(5),
    reportMeetError: vi.fn(),
    triggerFullReconnectionRef: { current: vi.fn() },
    stopPiP: vi.fn().mockResolvedValue(undefined),
    instantMeetingRef: { current: false },
    joinedRoomLoggedRef: { current: false },
    ...overrides,
});

const baseConnectParams = {
    meetingLinkName: 'meeting-abc',
    meetingPassword: 'pw',
    displayName: 'Alice',
    timeoutMs: 20_000,
    notifyMlsErrors: 'actionable' as const,
};

const getRejoinReasons = () =>
    vi
        .mocked(sendMeetConnectionEvent)
        .mock.calls.filter(([event]) => event === TelemetryMeetConnectionEvents.rejoin_finished)
        .map(([, dimensions]) => (dimensions as { rejoinReason: string }).rejoinReason);

const reportMlsSyncFailed = (handleMlsSetup: Mock, call = -1) => {
    const onSyncFailed: () => void = handleMlsSetup.mock.calls.at(call)![5];
    onSyncFailed();
};

describe.each<{ flag: string; enabledFlags: string[]; connectionPath: ConnectionPath }>([
    { flag: 'off', enabledFlags: [], connectionPath: 'legacy' },
    { flag: 'on', enabledFlags: ['MeetConnectionOwner'], connectionPath: 'class' },
])('useMeetingConnection with MeetConnectionOwner $flag', ({ enabledFlags, connectionPath }) => {
    beforeEach(() => {
        vi.clearAllMocks();
        useRoomContextMock.mockReturnValue(mockRoom);
        useHistoryMock.mockReturnValue(mockHistory);
        useMeetDispatchMock.mockReturnValue(mockDispatch);
        useMeetCoreClientMock.mockReturnValue(mockMeetCoreClient);
        mockGetAccessDetails.mockResolvedValue({ websocketUrl: 'wss://x', accessToken: 'tok' });
        useMeetingAuthenticationMock.mockReturnValue({ getAccessDetails: mockGetAccessDetails });
        mockApi.mockResolvedValue({ Session: null });
        flags.enabled = new Set(enabledFlags);
        mockRoom.state = ConnectionState.Disconnected;
        storeState = {
            deviceManagement: reduceDeviceManagement(undefined, { type: 'init' }),
            meetAppState: initialMeetAppState,
            breakoutRooms: reduceBreakoutRooms(undefined, { type: 'init' }),
            ...waitingRoomState(false, false),
        };
        useMeetSelectorMock.mockImplementation((selector: (state: typeof storeState) => unknown) =>
            selector(storeState)
        );
        useMeetStoreMock.mockReturnValue({ getState: () => storeState, dispatch: mockDispatch });
        mockRoom.setE2EEEnabled.mockResolvedValue(undefined);
        mockRoom.prepareConnection.mockResolvedValue(undefined);
        mockRoom.disconnect.mockResolvedValue(undefined);
        mockMeetCoreClient.restart.mockResolvedValue(true);
        mockMeetCoreClient.whenReady.mockResolvedValue(undefined);
        mockMeetCoreClient.isMlsUpToDate.mockResolvedValue(true);
    });

    afterEach(() => {
        sendMeetingLeft('user');
    });

    describe('connectWithMls', () => {
        it('sets up MLS only once meet-core is ready', async () => {
            const meetCoreReady = createDeferred<void>();
            mockMeetCoreClient.whenReady.mockReturnValue(meetCoreReady.promise);
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            let connectPromise: ReturnType<UseMeetingConnectionResult['connectWithMls']> | undefined;
            await act(async () => {
                connectPromise = result.current.connectWithMls(baseConnectParams);
            });
            expect(params.handleMlsSetup).not.toHaveBeenCalled();

            await act(async () => {
                meetCoreReady.resolve();
                await connectPromise;
            });
            expect(params.handleMlsSetup).toHaveBeenCalledTimes(1);
        });

        it('rejects with the init error without setting up MLS when meet-core failed to initialize', async () => {
            const error = new Error('init failed');
            mockMeetCoreClient.whenReady.mockRejectedValue(error);
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await expect(result.current.connectWithMls(baseConnectParams)).rejects.toBe(error);
            });
            expect(params.handleMlsSetup).not.toHaveBeenCalled();
        });

        it('runs the connect sequence and returns the connection info + participant count', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            let res: any;
            await act(async () => {
                res = await result.current.connectWithMls({ ...baseConnectParams, queryParticipantsCount: true });
            });

            expect(mockGetAccessDetails).toHaveBeenCalledWith(
                expect.objectContaining({ meetingLinkName: 'meeting-abc' })
            );
            expect(params.handleMlsSetup).toHaveBeenCalledWith(
                'meeting-abc',
                'tok',
                'pw',
                false,
                'actionable',
                expect.any(Function)
            );
            expect(params.keyProvider.setKeyWithEpoch).toHaveBeenCalledWith('group-key', 1n);
            expect(mockRoom.setE2EEEnabled).toHaveBeenCalledWith(true);
            expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalledWith('wss://x', 'tok', 20_000);
            expect(params.getParticipants).toHaveBeenCalledWith('meeting-abc');

            expect(res.connectionInfo).toEqual({ stunFailed: false, connectionAttempts: 2 });
            expect(params.accessTokenRef.current).toBe('tok');
            expect(result.current.websocketUrlRef.current).toBe('wss://x');
        });

        it('waits for the participant list but not for the devices to initialize', async () => {
            const participantsFetch = createDeferred<void>();
            const devices = createDeferred<void>();
            const params = createParams({
                getParticipants: vi.fn(() => participantsFetch.promise),
                initializeDevices: vi.fn(() => devices.promise),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            let connectResult: Awaited<ReturnType<UseMeetingConnectionResult['connectWithMls']>> | undefined;
            await act(async () => {
                void result.current.connectWithMls(baseConnectParams).then((res) => {
                    connectResult = res;
                });
            });

            expect(params.initializeDevices).toHaveBeenCalled();
            expect(params.getParticipants).toHaveBeenCalledWith('meeting-abc');
            expect(connectResult).toBeUndefined();

            await act(async () => {
                participantsFetch.resolve();
            });

            expect(connectResult).toBeDefined();

            let deviceInitMs: number | undefined;
            void connectResult!.deviceInitMs.then((ms) => {
                deviceInitMs = ms;
            });
            await act(async () => {
                await Promise.resolve();
            });
            expect(deviceInitMs).toBeUndefined();

            await act(async () => {
                devices.resolve();
            });

            expect(deviceInitMs).toEqual(expect.any(Number));
        });

        it('prepares the LiveKit connection while MLS setup is still running when the flag is on', async () => {
            enableFlags('MeetPrepareLiveKitConnection');
            const mlsSetup = createDeferred<{ key: string; epoch: bigint }>();
            const params = createParams({ handleMlsSetup: vi.fn(() => mlsSetup.promise) });
            const { result } = renderHook(() => useMeetingConnection(params));

            let connecting: Promise<unknown> | undefined;
            await act(async () => {
                connecting = result.current.connectWithMls(baseConnectParams);
            });

            expect(params.handleMlsSetup).toHaveBeenCalled();
            expect(mockRoom.prepareConnection).toHaveBeenCalledWith('wss://x', 'tok');
            expect(params.connectWithStunFallbackToTurnRelay).not.toHaveBeenCalled();

            await act(async () => {
                mlsSetup.resolve({ key: 'group-key', epoch: 1n });
                await connecting;
            });

            expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalledWith('wss://x', 'tok', 20_000);
        });

        it('does not prepare the LiveKit connection when the flag is off', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await result.current.connectWithMls(baseConnectParams);
            });

            expect(mockRoom.prepareConnection).not.toHaveBeenCalled();
            expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalledWith('wss://x', 'tok', 20_000);
        });

        it('requests the participant list only once LiveKit is connected', async () => {
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi.fn(() => new Promise(() => {})),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                void result.current.connectWithMls(baseConnectParams);
            });

            expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalled();
            expect(params.getParticipants).not.toHaveBeenCalled();
        });

        it('uses the seamless key rotation scheduler when the flag is on', async () => {
            enableFlags('MeetSeamlessKeyRotationEnabled');
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await result.current.connectWithMls(baseConnectParams);
            });

            expect(params.keyRotationScheduler.schedule).toHaveBeenCalledWith('group-key', 1n);
            expect(params.keyProvider.setKeyWithEpoch).not.toHaveBeenCalled();
        });

        it('dispatches the participant count to the prejoin loader without passing it to MLS', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await result.current.connectWithMls({ ...baseConnectParams, queryParticipantsCount: true });
                await Promise.resolve();
            });

            expect(params.getQueryParticipantsCount).toHaveBeenCalledWith('meeting-abc');
            expect(mockDispatch).toHaveBeenCalledWith(setPrejoinParticipantCount(5));
            expect(params.handleMlsSetup).toHaveBeenCalledWith(
                'meeting-abc',
                'tok',
                'pw',
                false,
                'actionable',
                expect.any(Function)
            );
        });

        it('does not query the participant count when not requested', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await result.current.connectWithMls(baseConnectParams);
            });

            expect(params.getQueryParticipantsCount).not.toHaveBeenCalled();
            expect(mockDispatch).not.toHaveBeenCalledWith(setPrejoinParticipantCount(5));
            expect(params.handleMlsSetup).toHaveBeenCalledWith(
                'meeting-abc',
                'tok',
                'pw',
                false,
                'actionable',
                expect.any(Function)
            );
        });

        it('forwards the waiting room flag to MLS setup', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await result.current.connectWithMls({ ...baseConnectParams, isWaitingRoom: true });
            });

            expect(params.handleMlsSetup).toHaveBeenCalledWith(
                'meeting-abc',
                'tok',
                'pw',
                true,
                'actionable',
                expect.any(Function)
            );
        });

        it('asks the token request not to notify the given API errors', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await result.current.connectWithMls({ ...baseConnectParams, silencedAccessTokenErrors: [2502] });
            });

            expect(mockGetAccessDetails).toHaveBeenCalledWith(expect.objectContaining({ silence: [2502] }));
        });

        it('throws when MLS setup returns no key', async () => {
            const params = createParams({ handleMlsSetup: vi.fn().mockResolvedValue(undefined) });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await expect(result.current.connectWithMls(baseConnectParams)).rejects.toThrow(
                    'Group key or epoch is missing'
                );
            });
        });

        it('leaves the MLS group and cleans up when the LiveKit connect fails', async () => {
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi.fn().mockRejectedValue(new Error('connect failed')),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await expect(result.current.connectWithMls(baseConnectParams)).rejects.toThrow('connect failed');
            });

            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.cleanupMlsState).toHaveBeenCalledTimes(1);
            expect(params.getParticipants).not.toHaveBeenCalled();
        });
    });

    describe('performFullReconnection', () => {
        it('no-ops when there is no meeting link name', async () => {
            const params = createParams({ meetingLinkNameRef: { current: '' } });
            const { result } = renderHook(() => useMeetingConnection(params));

            let status;
            await act(async () => {
                status = await result.current.performFullReconnection(RejoinReasonInfo.Other);
            });

            expect(status).toBe('skipped');
            expect(mockDispatch).not.toHaveBeenCalledWith(setIsReconnecting(true));
            expect(mockGetAccessDetails).not.toHaveBeenCalled();
            expect(sendMeetConnectionEvent).not.toHaveBeenCalled();
        });

        it('no-ops when a reconnection is already in progress', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));
            mockRoom.disconnect.mockReturnValueOnce(new Promise(() => {}));
            void result.current.performFullReconnection(RejoinReasonInfo.Other);
            mockDispatch.mockClear();

            let status;
            await act(async () => {
                status = await result.current.performFullReconnection(RejoinReasonInfo.Other);
            });

            expect(status).toBe('skipped');
            expect(mockDispatch).not.toHaveBeenCalledWith(setIsReconnecting(true));
            expect(sendMeetConnectionEvent).not.toHaveBeenCalled();
        });

        it('reconnects successfully and restores the joined state', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            let status;
            await act(async () => {
                status = await result.current.performFullReconnection(RejoinReasonInfo.Other);
            });

            expect(status).toBe('joined');
            expect(mockDispatch).toHaveBeenCalledWith(setIsReconnecting(true));
            expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(false));
            expect(mockDispatch).toHaveBeenCalledWith(setMlsRetrying(false));
            expect(mockGetAccessDetails).toHaveBeenCalled();
            expect(mockDispatch).toHaveBeenCalledWith(roomJoined());
            expect(mockDispatch).toHaveBeenCalledWith(setIsReconnecting(false));
            expect(result.current.isReconnecting()).toBe(false);
        });

        it('sends rejoin_finished once with the reason, attempts and duration of an automatic rejoin', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await result.current.performFullReconnection(RejoinReasonInfo.EpochMismatch);
            });

            expect(sendMeetConnectionEvent).toHaveBeenCalledTimes(1);
            expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                TelemetryMeetConnectionEvents.rejoin_finished,
                {
                    rejoinReason: 'EpochMismatch',
                    isManual: false,
                    outcome: 'success',
                    ...noFailure,
                    connectionPath,
                },
                { attempts: 1, durationMs: expect.any(Number) }
            );
        });

        it('sends rejoin_finished as manual for a rejoin from the Connection lost modal', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await result.current.performFullReconnection(RejoinReasonInfo.Other, { manual: true });
            });

            expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                TelemetryMeetConnectionEvents.rejoin_finished,
                { rejoinReason: 'Other', isManual: true, outcome: 'success', ...noFailure, connectionPath },
                { attempts: 1, durationMs: expect.any(Number) }
            );
        });

        describe('in a meeting with the waiting room on', () => {
            const answerMeetingInfo = (...answers: ({ WaitingRoom: number; ManageWaitingRoom: number } | Error)[]) => {
                const queue = [...answers];
                mockDispatch.mockImplementation((action: unknown) => {
                    if (typeof action !== 'function') {
                        return action;
                    }
                    const answer = queue.length > 1 ? queue.shift()! : queue[0];
                    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve({ meetingInfo: answer });
                });
            };

            afterEach(() => {
                mockDispatch.mockReset();
            });

            it('rejoins a host through the full MLS join as the waiting room host, so join requests reach them again', async () => {
                answerMeetingInfo({ WaitingRoom: 1, ManageWaitingRoom: 1 });
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                let status;
                await act(async () => {
                    status = await result.current.performFullReconnection(RejoinReasonInfo.Other);
                });

                expect(status).toBe('joined');
                expect(params.handleMlsSetup).toHaveBeenCalledWith(
                    'meeting-abc',
                    'tok',
                    'pw',
                    true,
                    'actionable',
                    expect.any(Function)
                );
            });

            it.each([
                ['automatic', {}],
                ['from the Connection lost modal', { manual: true }],
            ])(
                'sends an admitted participant back to the prejoin instead of rejoining (%s)',
                async (_name, options) => {
                    answerMeetingInfo({ WaitingRoom: 1, ManageWaitingRoom: 0 });
                    const params = createParams({ mlsSetupDone: { current: true } });
                    const { result } = renderHook(() => useMeetingConnection(params));

                    let status;
                    await act(async () => {
                        status = await result.current.performFullReconnection(RejoinReasonInfo.Other, options);
                    });

                    expect(status).toBe('joined');
                    expect(mockDispatch).not.toHaveBeenCalledWith(roomJoined());
                    expect(mockRoom.disconnect).toHaveBeenCalled();
                    expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalled();
                    expect(params.cleanupMlsState).toHaveBeenCalled();
                    expect(mockGetAccessDetails).not.toHaveBeenCalled();
                    expect(params.handleMlsSetup).not.toHaveBeenCalled();
                    expect(mockDispatch).toHaveBeenCalledWith(
                        hydrateMeetingPolicies({ WaitingRoom: 1, ManageWaitingRoom: 0 } as any)
                    );
                    expect(mockDispatch).toHaveBeenCalledWith(setIsReconnecting(false));
                    expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                    expect(result.current.isReconnecting()).toBe(false);
                }
            );

            it('reports the rejoin as a success when it sends the participant back to the prejoin', async () => {
                enableFlags('MeetClientMetricsLog');
                answerMeetingInfo({ WaitingRoom: 1, ManageWaitingRoom: 0 });
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                await act(async () => {
                    await result.current.performFullReconnection(RejoinReasonInfo.Other);
                });

                expect(mockMeetCoreClient.logUserRejoin).toHaveBeenCalledTimes(1);
                expect(mockMeetCoreClient.logUserRejoin).toHaveBeenCalledWith(
                    expect.any(BigInt),
                    1,
                    RejoinReasonInfo.Other,
                    true
                );
            });

            it('sends rejoin_finished as a readmission and starts no call when it sends the participant back to the prejoin', async () => {
                answerMeetingInfo({ WaitingRoom: 1, ManageWaitingRoom: 0 });
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                await act(async () => {
                    await result.current.performFullReconnection(RejoinReasonInfo.Other);
                });
                sendMeetingLeft('user');

                expect(sendMeetConnectionEvent).toHaveBeenCalledTimes(1);
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.rejoin_finished,
                    {
                        rejoinReason: 'Other',
                        isManual: false,
                        outcome: 'readmission',
                        ...noFailure,
                        connectionPath,
                    },
                    { attempts: 1, durationMs: expect.any(Number) }
                );
            });

            it('ends the call as awaiting readmission when the participant leaves the prejoin it sent them back to', async () => {
                answerMeetingInfo({ WaitingRoom: 1, ManageWaitingRoom: 0 });
                trackCallJoined(connectionPath);
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                await act(async () => {
                    await result.current.performFullReconnection(RejoinReasonInfo.Other);
                });
                sendMeetingLeft('user');

                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.meeting_left,
                    {
                        leaveReason: 'user',
                        hadRejoin: true,
                        connectionState: 'awaiting_readmission',
                        connectionPath,
                    },
                    { rejoins: 1, durationMs: expect.any(Number) }
                );
            });

            it('follows the meeting info read at rejoin time when the host turned the waiting room off in the call', async () => {
                setStoreState({ waitingRoom: true, canManageWaitingRoom: false });
                answerMeetingInfo({ WaitingRoom: 0, ManageWaitingRoom: 0 });
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                let status;
                await act(async () => {
                    status = await result.current.performFullReconnection(RejoinReasonInfo.Other);
                });

                expect(status).toBe('joined');
                expect(params.handleMlsSetup).toHaveBeenCalled();
            });

            it('falls back to the stored waiting room state when the meeting info cannot be read', async () => {
                setStoreState({ waitingRoom: true, canManageWaitingRoom: false });
                answerMeetingInfo(new Error('Unprocessable Content'));
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                let status;
                await act(async () => {
                    status = await result.current.performFullReconnection(RejoinReasonInfo.Other);
                });

                expect(status).toBe('joined');
                expect(mockDispatch).not.toHaveBeenCalledWith(roomJoined());
            });

            it('falls back to the store as it is now, not as it was when the hook last rendered', async () => {
                setStoreState({ waitingRoom: false, canManageWaitingRoom: false });
                answerMeetingInfo(new Error('Unprocessable Content'));
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));
                // An earlier attempt of the run learnt that the host turned the waiting room on
                setStoreState({ waitingRoom: true, canManageWaitingRoom: false });

                let status;
                await act(async () => {
                    status = await result.current.performFullReconnection(RejoinReasonInfo.Other);
                });

                expect(status).toBe('joined');
                expect(mockDispatch).not.toHaveBeenCalledWith(roomJoined());
                expect(params.handleMlsSetup).not.toHaveBeenCalled();
            });

            it('retries the attempt when the meeting info request has no connection, instead of using the stored state', async () => {
                vi.useFakeTimers();
                setStoreState({ waitingRoom: false, canManageWaitingRoom: false });
                answerMeetingInfo(Object.assign(new Error('offline'), { name: 'OfflineError' }), {
                    WaitingRoom: 1,
                    ManageWaitingRoom: 0,
                });
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                let status;
                await act(async () => {
                    const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                    await vi.runAllTimersAsync();
                    status = await run;
                });
                vi.useRealTimers();

                expect(status).toBe('joined');
                expect(mockDispatch).not.toHaveBeenCalledWith(roomJoined());
                expect(mockRoom.disconnect).toHaveBeenCalledTimes(2);
                expect(params.handleMlsSetup).not.toHaveBeenCalled();
            });

            it('waits for the network before sending an admitted participant back to the prejoin', async () => {
                answerMeetingInfo({ WaitingRoom: 1, ManageWaitingRoom: 0 });
                const onLine = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                let run: Promise<unknown> | undefined;
                await act(async () => {
                    run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                    await Promise.resolve();
                });

                expect(mockRoom.disconnect).not.toHaveBeenCalled();
                expect(mockDispatch).not.toHaveBeenCalledWith(setIsReconnecting(false));

                onLine.mockReturnValue(true);
                let status;
                await act(async () => {
                    window.dispatchEvent(new Event('online'));
                    status = await run;
                });

                expect(status).toBe('joined');
                expect(mockDispatch).not.toHaveBeenCalledWith(roomJoined());
                expect(mockDispatch).toHaveBeenCalledWith(setIsReconnecting(false));
                onLine.mockRestore();
            });

            it('leaves the store alone when the run is cancelled while the meeting info loads', async () => {
                let answer!: (value: unknown) => void;
                mockDispatch.mockImplementation((action: unknown) =>
                    typeof action === 'function' ? new Promise((resolve) => (answer = resolve)) : action
                );
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                let run: Promise<unknown> | undefined;
                await act(async () => {
                    run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                    await Promise.resolve();
                });
                await act(async () => {
                    result.current.cancelReconnection();
                    answer({ meetingInfo: { WaitingRoom: 1, ManageWaitingRoom: 0 } });
                    await run;
                });

                expect(mockDispatch).not.toHaveBeenCalledWith(
                    hydrateMeetingPolicies({ WaitingRoom: 1, ManageWaitingRoom: 0 } as any)
                );
            });
        });

        it('rejoins without the waiting room when the meeting has none', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await result.current.performFullReconnection(RejoinReasonInfo.Other);
            });

            expect(params.handleMlsSetup).toHaveBeenCalledWith(
                'meeting-abc',
                'tok',
                'pw',
                false,
                'actionable',
                expect.any(Function)
            );
        });

        it('silences only the meeting-not-found token error, which shows the Meeting ended modal instead', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                await result.current.performFullReconnection(RejoinReasonInfo.Other);
            });

            expect(mockGetAccessDetails).toHaveBeenCalledTimes(1);
            expect(mockGetAccessDetails.mock.calls[0][0].silence).toEqual([API_CUSTOM_ERROR_CODES.NOT_FOUND]);
        });

        it('restores the joined state only once the participant list has landed', async () => {
            let resolveParticipantsFetch!: () => void;
            const params = createParams({
                getParticipants: vi.fn(
                    () =>
                        new Promise<void>((resolve) => {
                            resolveParticipantsFetch = resolve;
                        })
                ),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                void result.current.performFullReconnection(RejoinReasonInfo.Other);
            });

            expect(params.getParticipants).toHaveBeenCalledWith('meeting-abc');
            expect(mockDispatch).not.toHaveBeenCalledWith(roomJoined());

            await act(async () => {
                resolveParticipantsFetch();
            });

            expect(mockDispatch).toHaveBeenCalledWith(roomJoined());
        });

        it('restores the joined state without waiting for the devices', async () => {
            const devices = createDeferred<void>();
            const params = createParams({ initializeDevices: vi.fn(() => devices.promise) });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                void result.current.performFullReconnection(RejoinReasonInfo.Other);
            });

            expect(params.initializeDevices).toHaveBeenCalled();
            expect(mockDispatch).toHaveBeenCalledWith(roomJoined());
        });

        it('marks the reconnection as failed and clears credentials when it throws', async () => {
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi.fn().mockRejectedValue(new Error('connect failed')),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            let status;
            await act(async () => {
                status = await result.current.performFullReconnection(RejoinReasonInfo.Other);
            });

            expect(status).toBe('failed');
            expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(true));
            expect(params.accessTokenRef.current).toBeNull();
            expect(result.current.websocketUrlRef.current).toBeNull();
            expect(result.current.isReconnecting()).toBe(false);
        });

        describe('when leaving the MLS group hangs', () => {
            beforeEach(() => vi.useFakeTimers());
            afterEach(() => vi.useRealTimers());

            it('restarts meet-core and still rejoins after a LiveKit stall', async () => {
                mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(new Promise(() => {}));
                const params = createParams({ mlsSetupDone: { current: true } });
                const { result } = renderHook(() => useMeetingConnection(params));

                await act(async () => {
                    const reconnection = result.current.performFullReconnection(
                        RejoinReasonInfo.LivekitConnectionTimeout
                    );
                    await vi.advanceTimersByTimeAsync(MEET_CORE_STALL_TIMEOUT_MS);
                    await reconnection;
                });

                expect(mockMeetCoreClient.restart).toHaveBeenCalledTimes(1);
                expect(params.reportMeetError).toHaveBeenCalledWith(
                    'Meet core leaveMeeting timed out',
                    expect.anything()
                );
                expect(params.handleMlsSetup).toHaveBeenCalled();
                expect(mockDispatch).toHaveBeenCalledWith(roomJoined());
                expect(result.current.isReconnecting()).toBe(false);
            });

            it.each([
                RejoinReasonInfo.Other,
                RejoinReasonInfo.EpochMismatch,
                RejoinReasonInfo.LivekitStateMismatch,
                RejoinReasonInfo.FetchTimeout,
            ])('restarts meet-core and still rejoins for reason %s', async (reason) => {
                mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(new Promise(() => {}));
                const params = createParams({ mlsSetupDone: { current: true } });
                const { result } = renderHook(() => useMeetingConnection(params));

                let status;
                await act(async () => {
                    const reconnection = result.current.performFullReconnection(reason);
                    await vi.advanceTimersByTimeAsync(MEET_CORE_STALL_TIMEOUT_MS);
                    status = await reconnection;
                });

                expect(status).toBe('joined');
                expect(mockMeetCoreClient.restart).toHaveBeenCalledTimes(1);
                expect(params.handleMlsSetup).toHaveBeenCalled();
            });

            it('restarts meet-core and retries when the leave after a failed LiveKit connect hangs', async () => {
                mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(new Promise(() => {}));
                const params = createParams({
                    connectWithStunFallbackToTurnRelay: vi
                        .fn()
                        .mockRejectedValueOnce(
                            ConnectionError.serverUnreachable('could not establish signal connection')
                        )
                        .mockResolvedValue({ stunFailed: false, connectionAttempts: 1 }),
                });
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(MEET_CORE_STALL_TIMEOUT_MS));

                expect(mockMeetCoreClient.restart).toHaveBeenCalledTimes(1);
                expect(params.reportMeetError).toHaveBeenCalledWith(
                    'Meet core leaveMeeting timed out',
                    expect.anything()
                );

                await act(() => vi.advanceTimersByTimeAsync(REJOIN_RETRY_DELAYS_MS[0]));

                await expect(run).resolves.toBe('joined');
                expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalledTimes(2);
            });
        });

        describe('when joining the MLS group hangs', () => {
            const neverSettles = () => new Promise<never>(() => {});

            beforeEach(() => vi.useFakeTimers());
            afterEach(() => vi.useRealTimers());

            it('abandons the join at the deadline, restarting meet-core, and rejoins on the next attempt', async () => {
                const params = createParams({
                    handleMlsSetup: vi
                        .fn()
                        .mockImplementationOnce(neverSettles)
                        .mockResolvedValue({ key: 'group-key', epoch: 1n }),
                });
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(MEET_CORE_JOIN_TIMEOUT_MS - 1));
                expect(mockMeetCoreClient.restart).not.toHaveBeenCalled();

                await act(() => vi.advanceTimersByTimeAsync(1));
                expect(mockMeetCoreClient.restart).toHaveBeenCalledTimes(1);
                expect(params.reportMeetError).toHaveBeenCalledWith('Meet core joinMeeting timed out', {
                    context: { timeoutMs: MEET_CORE_JOIN_TIMEOUT_MS, restarted: true },
                });

                await act(() => vi.advanceTimersByTimeAsync(REJOIN_RETRY_DELAYS_MS[0]));

                await expect(run).resolves.toBe('joined');
                expect(params.handleMlsSetup).toHaveBeenCalledTimes(2);
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                expect(result.current.isReconnecting()).toBe(false);
            });

            it('gives up a join from the join page at the deadline, restarting meet-core, instead of waiting on it', async () => {
                const params = createParams({ handleMlsSetup: vi.fn(neverSettles) });
                const { result } = renderHook(() => useMeetingConnection(params));

                const connect = result.current.connectWithMls(baseConnectParams);
                const settled = expect(connect).rejects.toMatchObject({
                    name: 'MeetCoreStalledError',
                    restarted: true,
                });
                await act(() => vi.advanceTimersByTimeAsync(MEET_CORE_JOIN_TIMEOUT_MS));

                await settled;
                expect(mockMeetCoreClient.restart).toHaveBeenCalledTimes(1);
            });

            it('fails the rejoin when meet-core cannot restart, even though leaving the group then hangs too', async () => {
                mockMeetCoreClient.restart.mockResolvedValue(false);
                mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(neverSettles());
                const params = createParams();
                params.handleMlsSetup.mockImplementation(() => {
                    params.mlsSetupDone.current = true;
                    return neverSettles();
                });
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(MEET_CORE_JOIN_TIMEOUT_MS + MEET_CORE_STALL_TIMEOUT_MS));

                await expect(run).resolves.toBe('failed');
                expect(params.reportMeetError).toHaveBeenCalledWith('Full reconnection failed', {
                    context: { error: expect.objectContaining({ restarted: false }), attempts: 1 },
                });
                expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(true));
            });

            it('a rejoin cancelled while the join hangs stops waiting and restarts meet-core', async () => {
                const params = createParams({ handleMlsSetup: vi.fn(neverSettles) });
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await vi.waitFor(() => expect(params.handleMlsSetup).toHaveBeenCalled());
                result.current.cancelReconnection();
                expect(mockMeetCoreClient.restart).toHaveBeenCalledTimes(1);
                const dispatchCountAtCancel = mockDispatch.mock.calls.length;

                await expect(run).resolves.toBe('cancelled');
                await act(() => vi.advanceTimersByTimeAsync(MEET_CORE_JOIN_TIMEOUT_MS));
                expect(mockMeetCoreClient.restart).toHaveBeenCalledTimes(1);
                expect(mockDispatch).toHaveBeenCalledTimes(dispatchCountAtCancel);
                expect(params.reportMeetError).not.toHaveBeenCalled();
            });
        });

        describe('MLS join failure notifications', () => {
            it('a rejoin leaves them to the rejoin UI', async () => {
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                await act(() => result.current.performFullReconnection(RejoinReasonInfo.Other));

                expect(params.handleMlsSetup).toHaveBeenCalledWith(
                    'meeting-abc',
                    'tok',
                    'pw',
                    false,
                    'actionable',
                    expect.any(Function)
                );
            });

            it('a connect passes on which ones its caller asks for', async () => {
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                await act(() => result.current.connectWithMls({ ...baseConnectParams, notifyMlsErrors: 'none' }));

                expect(params.handleMlsSetup).toHaveBeenCalledWith(
                    'meeting-abc',
                    'tok',
                    'pw',
                    false,
                    'none',
                    expect.any(Function)
                );
            });
        });

        describe('when a rejoin attempt fails', () => {
            const offlineError = Object.assign(new Error('Offline'), { name: 'OfflineError' });
            const networkError = Object.assign(new Error('Network error'), { name: 'NetworkError' });
            const allRetryDelaysMs = REJOIN_RETRY_DELAYS_MS.reduce((total, delayMs) => total + delayMs, 0);
            let isOnline: boolean;

            beforeEach(() => {
                vi.useFakeTimers();
                isOnline = true;
                vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => isOnline);
                vi.spyOn(Math, 'random').mockReturnValue(1);
                enableFlags('MeetClientMetricsLog');
            });
            afterEach(() => {
                vi.restoreAllMocks();
                vi.useRealTimers();
            });

            it('waits offline without the Connection lost modal, and rejoins once the browser is back online', async () => {
                isOnline = false;
                mockGetAccessDetails.mockRejectedValueOnce(offlineError);
                const params = createParams();
                const { result, unmount } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.EpochMismatch);
                await act(() => vi.advanceTimersByTimeAsync(2 * OFFLINE_RECHECK_MS - 1));

                expect(mockGetAccessDetails).toHaveBeenCalledTimes(1);
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                expect(mockDispatch).not.toHaveBeenCalledWith(setIsReconnecting(false));
                expect(result.current.isReconnecting()).toBe(true);

                isOnline = true;
                act(() => {
                    window.dispatchEvent(new Event('online'));
                });

                await expect(run).resolves.toBe('joined');
                expect(mockGetAccessDetails).toHaveBeenCalledTimes(2);
                expect(mockDispatch).toHaveBeenCalledWith(roomJoined());
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                unmount();
                expect(vi.getTimerCount()).toBe(0);
            });

            it('retries a failed meet-core join and rejoins', async () => {
                const params = createParams({
                    handleMlsSetup: vi
                        .fn()
                        .mockRejectedValueOnce(
                            Object.assign(new Error('MLS setup failed: HttpClientError'), {
                                coreError: MeetCoreErrorEnum.HttpClientError,
                            })
                        )
                        .mockResolvedValue({ key: 'group-key', epoch: 1n }),
                });
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(REJOIN_RETRY_DELAYS_MS[0]));

                await expect(run).resolves.toBe('joined');
                expect(params.handleMlsSetup).toHaveBeenCalledTimes(2);
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
            });

            it('reports the real attempt count to the rejoin telemetry', async () => {
                mockGetAccessDetails.mockRejectedValueOnce(networkError);
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(REJOIN_RETRY_DELAYS_MS[0]));

                await expect(run).resolves.toBe('joined');
                expect(mockMeetCoreClient.logUserRejoin).toHaveBeenCalledTimes(1);
                expect(mockMeetCoreClient.logUserRejoin).toHaveBeenCalledWith(
                    expect.any(BigInt),
                    2,
                    RejoinReasonInfo.Other,
                    true
                );
            });

            it('shows the Connection lost modal and reports the failure once, after the last attempt', async () => {
                mockGetAccessDetails.mockRejectedValue(networkError);
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));
                const attempts = REJOIN_RETRY_DELAYS_MS.length + 1;

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(allRetryDelaysMs - 1));
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                expect(params.reportMeetError).not.toHaveBeenCalledWith('Full reconnection failed', expect.anything());

                await act(() => vi.advanceTimersByTimeAsync(1));

                await expect(run).resolves.toBe('failed');
                expect(mockGetAccessDetails).toHaveBeenCalledTimes(attempts);
                expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(true));
                expect(params.reportMeetError).toHaveBeenCalledTimes(1);
                expect(params.reportMeetError).toHaveBeenCalledWith('Full reconnection failed', {
                    context: { error: networkError, attempts },
                });
                expect(mockMeetCoreClient.logUserRejoin).toHaveBeenCalledWith(
                    expect.any(BigInt),
                    attempts,
                    RejoinReasonInfo.Other,
                    false
                );
                expect(sendMeetConnectionEvent).toHaveBeenCalledTimes(1);
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.rejoin_finished,
                    {
                        rejoinReason: 'Other',
                        isManual: false,
                        outcome: 'failed',
                        failureReason: 'retries_exhausted',
                        errorKind: 'callServiceUnreachable',
                        connectionPath,
                    },
                    { attempts, durationMs: allRetryDelaysMs }
                );
            });

            it('sends rejoin_finished as not retryable, with the kind of error, when an attempt fails with an error not worth retrying', async () => {
                const params = createParams({
                    handleMlsSetup: vi.fn().mockRejectedValue(
                        Object.assign(new Error('MLS setup failed: CheckDeviceClock'), {
                            coreError: MeetCoreErrorEnum.CheckDeviceClock,
                        })
                    ),
                });
                const { result } = renderHook(() => useMeetingConnection(params));

                await expect(result.current.performFullReconnection(RejoinReasonInfo.Other)).resolves.toBe('failed');

                expect(sendMeetConnectionEvent).toHaveBeenCalledTimes(1);
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.rejoin_finished,
                    {
                        rejoinReason: 'Other',
                        isManual: false,
                        outcome: 'failed',
                        failureReason: 'not_retryable',
                        errorKind: 'deviceClock',
                        connectionPath,
                    },
                    { attempts: 1, durationMs: 0 }
                );
            });

            it('ends the call with the connection lost when the person leaves after the rejoin gave up', async () => {
                mockGetAccessDetails.mockRejectedValue(networkError);
                trackCallJoined(connectionPath);
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(allRetryDelaysMs));
                await expect(run).resolves.toBe('failed');
                sendMeetingLeft('user');

                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.meeting_left,
                    {
                        leaveReason: 'user',
                        hadRejoin: true,
                        connectionState: 'connection_lost',
                        connectionPath,
                    },
                    { rejoins: 1, durationMs: allRetryDelaysMs }
                );
            });

            it('shows the Meeting ended screen, without retrying or the Connection lost modal, when the meeting no longer exists', async () => {
                mockGetAccessDetails.mockRejectedValue({
                    name: 'StatusCodeError',
                    status: 422,
                    data: { Code: 2501, Error: 'Meeting does not exist' },
                });
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(allRetryDelaysMs));

                await expect(run).resolves.toBe('failed');
                expect(mockGetAccessDetails).toHaveBeenCalledTimes(1);
                expect(mockDispatch).toHaveBeenCalledWith(setIsReconnecting(false));
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                expect(mockDispatch).toHaveBeenCalledWith(
                    setPreviousMeeting({ link: 'https://meet/link', name: 'Design Weekly' })
                );
                expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
                expect(params.meetingLinkNameRef.current).toBe('');
                expect(params.reportMeetError).not.toHaveBeenCalled();
            });

            describe('restoring the camera and microphone', () => {
                const expectRejoinedDevices = (
                    initializeDevices: Mock,
                    { camera, microphone }: { camera: boolean; microphone: boolean }
                ) =>
                    expect(initializeDevices).toHaveBeenLastCalledWith(
                        expect.objectContaining({ desiredCameraState: camera, desiredMicrophoneState: microphone })
                    );

                it.each([
                    { camera: true, microphone: true },
                    { camera: true, microphone: false },
                    { camera: false, microphone: true },
                    { camera: false, microphone: false },
                ])('turns camera $camera and microphone $microphone as the user wants them', async (wanted) => {
                    applyToStore(setUserCameraIntent(wanted.camera), setUserMicrophoneIntent(wanted.microphone));
                    const params = createParams();
                    const { result } = renderHook(() => useMeetingConnection(params));

                    await expect(
                        result.current.performFullReconnection(RejoinReasonInfo.WebsocketDisconnected)
                    ).resolves.toBe('joined');

                    expectRejoinedDevices(params.initializeDevices, wanted);
                });

                it('turns them as they were set before joining when the user never asked for anything', async () => {
                    applyToStore(setInitialCameraState(true), setInitialAudioState(false));
                    const params = createParams();
                    const { result } = renderHook(() => useMeetingConnection(params));

                    await expect(
                        result.current.performFullReconnection(RejoinReasonInfo.WebsocketDisconnected)
                    ).resolves.toBe('joined');

                    expectRejoinedDevices(params.initializeDevices, { camera: true, microphone: false });
                });

                it('turns them as the join asked for, not as the user wanted them in an earlier meeting', async () => {
                    applyToStore(
                        setUserCameraIntent(false),
                        setUserMicrophoneIntent(false),
                        setInitialCameraState(true),
                        setInitialAudioState(true)
                    );
                    const params = createParams({ initializeDevices: vi.fn(() => createDeferred<void>().promise) });
                    const { result } = renderHook(() => useMeetingConnection(params));

                    await act(() => result.current.connectWithMls(baseConnectParams));
                    await expect(
                        result.current.performFullReconnection(RejoinReasonInfo.WebsocketDisconnected)
                    ).resolves.toBe('joined');

                    expectRejoinedDevices(params.initializeDevices, { camera: true, microphone: true });
                });

                it('turns them as the user wants them once the room is torn down', async () => {
                    applyToStore(setUserCameraIntent(true), setUserMicrophoneIntent(true));
                    const disconnect = createDeferred<void>();
                    mockRoom.disconnect.mockReturnValueOnce(disconnect.promise);
                    const params = createParams();
                    const { result } = renderHook(() => useMeetingConnection(params));

                    const run = result.current.performFullReconnection(RejoinReasonInfo.LivekitConnectionTimeout);
                    await vi.waitFor(() => expect(mockRoom.disconnect).toHaveBeenCalled());
                    applyToStore(setUserMicrophoneIntent(false));
                    disconnect.resolve();

                    await expect(run).resolves.toBe('joined');
                    expect(params.initializeDevices).toHaveBeenCalledTimes(1);
                    expectRejoinedDevices(params.initializeDevices, { camera: true, microphone: false });
                });

                it('turns them on each attempt as the user wants them at that moment', async () => {
                    applyToStore(setUserCameraIntent(true), setUserMicrophoneIntent(true));
                    const params = createParams({
                        connectWithStunFallbackToTurnRelay: vi
                            .fn()
                            .mockRejectedValueOnce(
                                ConnectionError.serverUnreachable('could not establish signal connection')
                            )
                            .mockResolvedValue({ stunFailed: false, connectionAttempts: 1 }),
                    });
                    const { result } = renderHook(() => useMeetingConnection(params));

                    const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                    await vi.waitFor(() => expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalled());
                    applyToStore(setUserCameraIntent(false));
                    await act(() => vi.advanceTimersByTimeAsync(REJOIN_RETRY_DELAYS_MS[0]));

                    await expect(run).resolves.toBe('joined');
                    expect(params.initializeDevices.mock.calls).toEqual([
                        [expect.objectContaining({ desiredCameraState: true, desiredMicrophoneState: true })],
                        [expect.objectContaining({ desiredCameraState: false, desiredMicrophoneState: true })],
                    ]);
                });
            });

            it('a rejoin cancelled while waiting to retry makes no further attempt and changes nothing', async () => {
                mockGetAccessDetails.mockRejectedValueOnce(networkError);
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(1));
                expect(mockGetAccessDetails).toHaveBeenCalledTimes(1);
                result.current.cancelReconnection();
                mockDispatch.mockClear();

                await expect(run).resolves.toBe('cancelled');
                expect(vi.getTimerCount()).toBe(0);
                await act(() => vi.advanceTimersByTimeAsync(allRetryDelaysMs));
                expect(mockGetAccessDetails).toHaveBeenCalledTimes(1);
                expect(mockDispatch).not.toHaveBeenCalled();
                expect(params.reportMeetError).not.toHaveBeenCalled();
                expect(mockMeetCoreClient.logUserRejoin).not.toHaveBeenCalled();
            });

            it('sends rejoin_finished as cancelled for a rejoin cancelled while waiting to retry', async () => {
                mockGetAccessDetails.mockRejectedValueOnce(networkError);
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(1));
                result.current.cancelReconnection();

                await expect(run).resolves.toBe('cancelled');
                expect(sendMeetConnectionEvent).toHaveBeenCalledTimes(1);
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.rejoin_finished,
                    {
                        rejoinReason: 'Other',
                        isManual: false,
                        outcome: 'cancelled',
                        ...noFailure,
                        connectionPath,
                    },
                    { attempts: 1, durationMs: 1 }
                );
            });

            it('sends rejoin_finished only once back online, with the duration the run took', async () => {
                isOnline = false;
                mockGetAccessDetails.mockRejectedValue(offlineError);
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(OFFLINE_GIVE_UP_MS));
                await expect(run).resolves.toBe('failed');
                await act(() => vi.advanceTimersByTimeAsync(MINUTE));
                expect(sendMeetConnectionEvent).not.toHaveBeenCalled();

                isOnline = true;
                window.dispatchEvent(new Event('online'));
                window.dispatchEvent(new Event('online'));

                expect(sendMeetConnectionEvent).toHaveBeenCalledTimes(1);
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.rejoin_finished,
                    {
                        rejoinReason: 'Other',
                        isManual: false,
                        outcome: 'failed',
                        failureReason: 'offline',
                        errorKind: 'offline',
                        connectionPath,
                    },
                    { attempts: OFFLINE_GIVE_UP_MS / OFFLINE_RECHECK_MS, durationMs: OFFLINE_GIVE_UP_MS }
                );
            });

            it('sends rejoin_finished at once for a rejoin that joined while navigator.onLine still reads false', async () => {
                isOnline = false;
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.EpochMismatch);
                await act(() => vi.advanceTimersByTimeAsync(OFFLINE_RECHECK_MS));

                await expect(run).resolves.toBe('joined');
                expect(sendMeetConnectionEvent).toHaveBeenCalledTimes(1);
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.rejoin_finished,
                    {
                        rejoinReason: 'EpochMismatch',
                        isManual: false,
                        outcome: 'success',
                        ...noFailure,
                        connectionPath,
                    },
                    { attempts: 1, durationMs: expect.any(Number) }
                );
            });

            it('sends rejoin_finished as meeting_ended at once, even while navigator.onLine reads false, when the meeting no longer exists', async () => {
                isOnline = false;
                mockGetAccessDetails.mockRejectedValue({
                    name: 'StatusCodeError',
                    status: 422,
                    data: { Code: 2501, Error: 'Meeting does not exist' },
                });
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await act(() => vi.advanceTimersByTimeAsync(OFFLINE_GIVE_UP_MS));

                await expect(run).resolves.toBe('failed');
                expect(sendMeetConnectionEvent).toHaveBeenCalledTimes(1);
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.rejoin_finished,
                    {
                        rejoinReason: 'Other',
                        isManual: false,
                        outcome: 'meeting_ended',
                        ...noFailure,
                        connectionPath,
                    },
                    { attempts: OFFLINE_GIVE_UP_MS / OFFLINE_RECHECK_MS, durationMs: OFFLINE_GIVE_UP_MS }
                );
            });
        });

        describe('when the server keeps disconnecting right after each rejoin', () => {
            const reason = RejoinReasonInfo.LivekitConnectionTimeout;

            const rejoinThreeTimesThirtySecondsApart = async (connection: { current: UseMeetingConnectionResult }) => {
                for (let run = 0; run < 3; run += 1) {
                    await expect(connection.current.performFullReconnection(reason)).resolves.toBe('joined');
                    await act(() => vi.advanceTimersByTimeAsync(30 * SECOND));
                }
            };

            beforeEach(() => {
                vi.useFakeTimers();
                enableFlags('MeetClientMetricsLog');
            });
            afterEach(() => vi.useRealTimers());

            it('a 4th automatic rejoin within 2 minutes shows the Connection lost modal without connecting', async () => {
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));
                await rejoinThreeTimesThirtySecondsApart(result);

                await expect(result.current.performFullReconnection(reason)).resolves.toBe('failed');

                expect(mockGetAccessDetails).toHaveBeenCalledTimes(3);
                expect(params.handleMlsSetup).toHaveBeenCalledTimes(3);
                expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalledTimes(3);
                expect(mockDispatch).toHaveBeenLastCalledWith(setReconnectionFailed(true));
                expect(result.current.isReconnecting()).toBe(false);
                expect(params.accessTokenRef.current).toBeNull();
                expect(result.current.websocketUrlRef.current).toBeNull();
                expect(params.reportMeetError).toHaveBeenCalledTimes(1);
                expect(params.reportMeetError).toHaveBeenCalledWith('Automatic rejoin limit reached', {
                    level: 'warning',
                    context: { runs: 3, windowMs: 2 * MINUTE },
                });
                expect(mockMeetCoreClient.logUserRejoin).toHaveBeenLastCalledWith(expect.any(BigInt), 0, reason, false);
                expect(sendMeetConnectionEvent).toHaveBeenLastCalledWith(
                    TelemetryMeetConnectionEvents.rejoin_finished,
                    {
                        rejoinReason: 'LivekitConnectionTimeout',
                        isManual: false,
                        outcome: 'failed',
                        failureReason: 'automatic_limit',
                        errorKind: 'n/a',
                        connectionPath,
                    },
                    { attempts: 0, durationMs: 0 }
                );
            });

            it('a capped rejoin disconnects the room and leaves meet-core', async () => {
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));
                await rejoinThreeTimesThirtySecondsApart(result);
                params.mlsSetupDone.current = true;
                mockRoom.disconnect.mockClear();
                params.cleanupMlsState.mockClear();

                await expect(result.current.performFullReconnection(reason)).resolves.toBe('failed');

                expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
                expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
                expect(mockRoom.disconnect.mock.invocationCallOrder[0]).toBeLessThan(
                    mockMeetCoreClient.leaveMeeting.mock.invocationCallOrder[0]
                );
                expect(params.mlsSetupDone.current).toBe(false);
                expect(params.cleanupMlsState).toHaveBeenCalled();
                expect(params.handleMlsSetup).toHaveBeenCalledTimes(3);
            });

            it('a capped rejoin cancelled while the room disconnects resolves cancelled and changes nothing afterwards', async () => {
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));
                await rejoinThreeTimesThirtySecondsApart(result);
                params.mlsSetupDone.current = true;
                const pendingDisconnect = createDeferred<void>();
                mockRoom.disconnect.mockReturnValueOnce(pendingDisconnect.promise);

                const run = result.current.performFullReconnection(reason);
                await vi.waitFor(() => expect(mockRoom.disconnect).toHaveBeenCalledTimes(4));
                result.current.cancelReconnection();
                mockDispatch.mockClear();
                mockMeetCoreClient.logUserRejoin.mockClear();
                pendingDisconnect.resolve();

                await expect(run).resolves.toBe('cancelled');
                expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
                expect(params.mlsSetupDone.current).toBe(true);
                expect(mockDispatch).not.toHaveBeenCalled();
                expect(params.reportMeetError).not.toHaveBeenCalled();
                expect(mockMeetCoreClient.logUserRejoin).not.toHaveBeenCalled();
            });

            it('an automatic rejoin more than 2 minutes after the oldest counted one rejoins, and the window slides', async () => {
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));
                await rejoinThreeTimesThirtySecondsApart(result);
                await act(() => vi.advanceTimersByTimeAsync(30 * SECOND + 1));

                await expect(result.current.performFullReconnection(reason)).resolves.toBe('joined');
                await expect(result.current.performFullReconnection(reason)).resolves.toBe('failed');
                expect(mockGetAccessDetails).toHaveBeenCalledTimes(4);
            });

            it('a manual rejoin after the cap rejoins and starts a fresh count without counting itself', async () => {
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));
                await rejoinThreeTimesThirtySecondsApart(result);
                await expect(result.current.performFullReconnection(reason)).resolves.toBe('failed');

                await expect(
                    result.current.performFullReconnection(RejoinReasonInfo.Other, { manual: true })
                ).resolves.toBe('joined');
                await rejoinThreeTimesThirtySecondsApart(result);

                expect(mockGetAccessDetails).toHaveBeenCalledTimes(7);
                await expect(result.current.performFullReconnection(reason)).resolves.toBe('failed');
            });

            it('leaving the meeting with no active run starts a fresh count for the next session', async () => {
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));
                await rejoinThreeTimesThirtySecondsApart(result);
                await expect(result.current.performFullReconnection(reason)).resolves.toBe('failed');

                result.current.cancelReconnection();

                await expect(result.current.performFullReconnection(reason)).resolves.toBe('joined');
                expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalledTimes(4);
            });

            it('a skipped rejoin does not count', async () => {
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));
                const pendingDisconnect = createDeferred<void>();
                mockRoom.disconnect.mockReturnValueOnce(pendingDisconnect.promise);
                const runInProgress = result.current.performFullReconnection(RejoinReasonInfo.Other, { manual: true });
                await expect(result.current.performFullReconnection(reason)).resolves.toBe('skipped');
                pendingDisconnect.resolve();
                await expect(runInProgress).resolves.toBe('joined');

                await rejoinThreeTimesThirtySecondsApart(result);
            });
        });

        describe('meeting_left', () => {
            const expectMeetingLeft = (
                leaveReason: string,
                hadRejoin: boolean,
                connectionState: string,
                rejoins: number
            ) =>
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.meeting_left,
                    { leaveReason, hadRejoin, connectionState, connectionPath },
                    { rejoins, durationMs: expect.any(Number) }
                );

            it('counts each rejoin run of the call, including one still going when the call ends, but not a skipped one', async () => {
                trackCallJoined(connectionPath);
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                await act(() => result.current.performFullReconnection(RejoinReasonInfo.Other));
                const run = result.current.performFullReconnection(RejoinReasonInfo.EpochMismatch);
                await expect(result.current.performFullReconnection(RejoinReasonInfo.Other)).resolves.toBe('skipped');
                sendMeetingLeft('user');
                await act(() => run);

                expectMeetingLeft('user', true, 'reconnecting', 2);
            });

            it('is sent as connected when the person leaves after a rejoin that joined', async () => {
                trackCallJoined(connectionPath);
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                await act(() => result.current.performFullReconnection(RejoinReasonInfo.EpochMismatch));
                sendMeetingLeft('user');

                expectMeetingLeft('user', true, 'connected', 1);
            });

            it('starts the call when a rejoin joins it before any join did, so leaving sends meeting_left', async () => {
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                await act(() => result.current.performFullReconnection(RejoinReasonInfo.EpochMismatch));
                sendMeetingLeft('user');

                expectMeetingLeft('user', false, 'connected', 0);
            });

            it('is sent as meeting_ended, reconnecting, when a rejoin finds the meeting gone', async () => {
                mockGetAccessDetails.mockRejectedValue({
                    name: 'StatusCodeError',
                    status: 422,
                    data: { Code: 2501, Error: 'Meeting does not exist' },
                });
                trackCallJoined(connectionPath);
                const params = createParams();
                const { result } = renderHook(() => useMeetingConnection(params));

                await act(() => result.current.performFullReconnection(RejoinReasonInfo.Other));

                expectMeetingLeft('meeting_ended', true, 'reconnecting', 1);
            });
        });
    });

    describe('cancelReconnection', () => {
        beforeEach(() => {
            enableFlags('MeetClientMetricsLog');
        });

        it.each([
            { step: 'the room disconnects', getPendingCall: () => mockRoom.disconnect },
            { step: 'it leaves the MLS group', getPendingCall: () => mockMeetCoreClient.leaveMeeting },
        ])(
            'a rejoin cancelled while $step resolves cancelled and changes nothing afterwards',
            async ({ getPendingCall }) => {
                const pendingCall = createDeferred<void>();
                getPendingCall().mockReturnValueOnce(pendingCall.promise);
                const params = createParams({ mlsSetupDone: { current: true } });
                const { result } = renderHook(() => useMeetingConnection(params));

                const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await vi.waitFor(() => expect(getPendingCall()).toHaveBeenCalled());
                result.current.cancelReconnection();
                mockDispatch.mockClear();
                mockMeetCoreClient.leaveMeeting.mockClear();
                pendingCall.resolve();

                await expect(run).resolves.toBe('cancelled');
                expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
                expect(params.mlsSetupDone.current).toBe(true);
                expect(params.cleanupMlsState).not.toHaveBeenCalled();
                expect(mockGetAccessDetails).not.toHaveBeenCalled();
                expect(mockDispatch).not.toHaveBeenCalled();
                expect(mockMeetCoreClient.logUserRejoin).not.toHaveBeenCalled();
            }
        );

        it('a rejoin cancelled while fetching the access token keeps the stored credentials', async () => {
            const accessDetails = createDeferred<MeetingAccessDetails>();
            mockGetAccessDetails.mockReturnValueOnce(accessDetails.promise);
            const params = createParams({ accessTokenRef: { current: 'old-token' } });
            const { result } = renderHook(() => useMeetingConnection(params));
            result.current.websocketUrlRef.current = 'wss://old';

            const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
            await vi.waitFor(() => expect(mockGetAccessDetails).toHaveBeenCalled());
            result.current.cancelReconnection();
            accessDetails.resolve({ websocketUrl: 'wss://new', accessToken: 'new-token' });

            await expect(run).resolves.toBe('cancelled');
            expect(params.accessTokenRef.current).toBe('old-token');
            expect(result.current.websocketUrlRef.current).toBe('wss://old');
            expect(params.handleMlsSetup).not.toHaveBeenCalled();
        });

        it('a rejoin cancelled while joining the MLS group does not connect to LiveKit or report anything', async () => {
            const mlsSetup = createDeferred<{ key: string; epoch: bigint }>();
            const params = createParams({ handleMlsSetup: vi.fn().mockReturnValue(mlsSetup.promise) });
            const { result } = renderHook(() => useMeetingConnection(params));

            const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
            await vi.waitFor(() => expect(params.handleMlsSetup).toHaveBeenCalled());
            result.current.cancelReconnection();
            mockDispatch.mockClear();
            mlsSetup.resolve({ key: 'group-key', epoch: 1n });

            await expect(run).resolves.toBe('cancelled');
            expect(params.connectWithStunFallbackToTurnRelay).not.toHaveBeenCalled();
            expect(params.reportMLSRelatedError).not.toHaveBeenCalled();
            expect(mockDispatch).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
            expect(params.reportMeetError).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.logUserRejoin).not.toHaveBeenCalled();
        });

        it('a rejoin whose LiveKit connect fails after the cancel leaves the MLS cleanup to whoever cancelled it', async () => {
            const connect = createDeferred<unknown>();
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi.fn().mockReturnValue(connect.promise),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
            await vi.waitFor(() => expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalled());
            result.current.cancelReconnection();
            params.cleanupMlsState.mockClear();
            params.disallowHealthCheck.mockClear();
            connect.reject(new Error('Client initiated disconnect'));

            await expect(run).resolves.toBe('cancelled');
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
            expect(params.cleanupMlsState).not.toHaveBeenCalled();
            expect(params.disallowHealthCheck).not.toHaveBeenCalled();
            expect(params.reportMeetError).not.toHaveBeenCalled();
        });

        it('a rejoin whose LiveKit connect succeeds after the cancel disconnects the room again', async () => {
            const connect = createDeferred<unknown>();
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi.fn().mockReturnValue(connect.promise),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
            await vi.waitFor(() => expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalled());
            result.current.cancelReconnection();
            mockRoom.disconnect.mockClear();
            connect.resolve({ stunFailed: false, connectionAttempts: 1 });

            await expect(run).resolves.toBe('cancelled');
            expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
            expect(params.getParticipants).not.toHaveBeenCalled();
            expect(mockDispatch).not.toHaveBeenCalledWith(resetParticipantMaps());
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
        });

        it('a cancelled rejoin whose participant fetch settles after a newer join connected leaves that room alone', async () => {
            const participants = createDeferred<void>();
            const params = createParams({ getParticipants: vi.fn().mockReturnValue(participants.promise) });
            const { result } = renderHook(() => useMeetingConnection(params));

            const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
            await vi.waitFor(() => expect(params.getParticipants).toHaveBeenCalled());
            result.current.cancelReconnection();
            mockRoom.disconnect.mockClear();
            mockRoom.state = ConnectionState.Connected;
            participants.resolve();

            await expect(run).resolves.toBe('cancelled');
            expect(mockRoom.disconnect).not.toHaveBeenCalled();
        });

        it('a rejoin cancelled during the teardown after a failure does not show the Connection lost modal and sends rejoin_finished as cancelled', async () => {
            const teardownLeave = createDeferred<void>();
            mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(teardownLeave.promise);
            const params = createParams({ getParticipants: vi.fn().mockRejectedValue(new Error('unavailable')) });
            params.handleMlsSetup.mockImplementation(async () => {
                params.mlsSetupDone.current = true;
                return { key: 'group-key', epoch: 1n };
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
            await vi.waitFor(() => expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalled());
            expect(result.current.isReconnecting()).toBe(true);
            result.current.cancelReconnection();
            mockDispatch.mockClear();
            mockRoom.disconnect.mockClear();
            mockRoom.state = ConnectionState.Connected;
            teardownLeave.resolve();

            await expect(run).resolves.toBe('cancelled');
            expect(mockDispatch).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.logUserRejoin).not.toHaveBeenCalled();
            expect(mockRoom.disconnect).not.toHaveBeenCalled();
            expect(sendMeetConnectionEvent).toHaveBeenCalledTimes(1);
            expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                TelemetryMeetConnectionEvents.rejoin_finished,
                {
                    rejoinReason: 'Other',
                    isManual: false,
                    outcome: 'cancelled',
                    ...noFailure,
                    connectionPath,
                },
                { attempts: 1, durationMs: expect.any(Number) }
            );
        });

        it('ends the rejoin synchronously, and does nothing again or when no rejoin runs', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            result.current.cancelReconnection();
            expect(mockDispatch).not.toHaveBeenCalled();

            const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
            mockDispatch.mockClear();
            result.current.cancelReconnection();

            expect(result.current.isReconnecting()).toBe(false);
            expect(mockDispatch).toHaveBeenCalledTimes(1);
            expect(mockDispatch).toHaveBeenCalledWith(setIsReconnecting(false));

            result.current.cancelReconnection();
            expect(mockDispatch).toHaveBeenCalledTimes(1);
            await expect(run).resolves.toBe('cancelled');
        });

        it('unmounting stops a running rejoin', async () => {
            const params = createParams();
            const { result, unmount } = renderHook(() => useMeetingConnection(params));

            const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
            mockDispatch.mockClear();
            unmount();

            await expect(run).resolves.toBe('cancelled');
            expect(mockGetAccessDetails).not.toHaveBeenCalled();
            expect(mockDispatch).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.logUserRejoin).not.toHaveBeenCalled();
        });

        it('a trigger after a cancel starts a new rejoin, and the cancelled one stays silent', async () => {
            const firstMlsSetup = createDeferred<{ key: string; epoch: bigint }>();
            const params = createParams({
                handleMlsSetup: vi
                    .fn()
                    .mockReturnValueOnce(firstMlsSetup.promise)
                    .mockResolvedValue({ key: 'group-key', epoch: 1n }),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            const cancelledRun = result.current.performFullReconnection(RejoinReasonInfo.Other);
            await vi.waitFor(() => expect(params.handleMlsSetup).toHaveBeenCalled());
            result.current.cancelReconnection();

            await expect(result.current.performFullReconnection(RejoinReasonInfo.Other)).resolves.toBe('joined');
            mockDispatch.mockClear();
            firstMlsSetup.resolve({ key: 'group-key', epoch: 1n });

            await expect(cancelledRun).resolves.toBe('cancelled');
            expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalledTimes(1);
            expect(mockDispatch).not.toHaveBeenCalled();
            expect(result.current.isReconnecting()).toBe(false);
        });
    });

    describe.runIf(connectionPath === 'legacy')('the health check of useConnectionHealthCheck', () => {
        it('is not allowed while LiveKit is still connecting', async () => {
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi.fn(() => new Promise(() => {})),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(async () => {
                void result.current.connectWithMls(baseConnectParams);
            });

            expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalled();
            expect(params.allowHealthCheck).not.toHaveBeenCalled();
        });

        it('is allowed once LiveKit is connected', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.connectWithMls(baseConnectParams));

            expect(params.allowHealthCheck).toHaveBeenCalledTimes(1);
        });

        it('is stopped when the LiveKit connect fails', async () => {
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi.fn().mockRejectedValue(new Error('connect failed')),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => expect(result.current.connectWithMls(baseConnectParams)).rejects.toThrow());

            expect(params.allowHealthCheck).not.toHaveBeenCalled();
            expect(params.disallowHealthCheck).toHaveBeenCalledTimes(1);
        });

        it('is allowed again after a rejoin', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.performFullReconnection(RejoinReasonInfo.Other));

            expect(params.allowHealthCheck).toHaveBeenCalledTimes(1);
        });

        it('is stopped when the run fails after the MLS setup allowed it', async () => {
            const params = createParams({
                getParticipants: vi.fn().mockRejectedValue(new Error('participants failed')),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.performFullReconnection(RejoinReasonInfo.Other));

            expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(true));
            expect(params.disallowHealthCheck.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
                params.handleMlsSetup.mock.invocationCallOrder.at(-1)!
            );
        });

        it('lets triggerFullReconnectionRef start the rejoin', () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            expect(params.triggerFullReconnectionRef.current).toBe(result.current.performFullReconnection);
        });

        it('sends an MLS sync failure through triggerFullReconnectionRef as an epoch mismatch', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));
            await act(() => result.current.connectWithMls(baseConnectParams));
            const triggerFullReconnection = vi.fn();
            params.triggerFullReconnectionRef.current = triggerFullReconnection;

            reportMlsSyncFailed(params.handleMlsSetup);

            expect(triggerFullReconnection).toHaveBeenCalledWith(RejoinReasonInfo.EpochMismatch);
        });
    });

    describe.runIf(connectionPath === 'class')('the health check of the connection', () => {
        beforeEach(() => vi.useFakeTimers());
        afterEach(() => vi.useRealTimers());

        const advanceOneMlsCheck = () => act(() => vi.advanceTimersByTimeAsync(MLS_CHECK_INTERVAL_MS));

        it('polls meet-core only once LiveKit is connected', async () => {
            const liveKitConnect = createDeferred<unknown>();
            const params = createParams({ connectWithStunFallbackToTurnRelay: vi.fn(() => liveKitConnect.promise) });
            const { result } = renderHook(() => useMeetingConnection(params));

            const connect = result.current.connectWithMls(baseConnectParams);
            await advanceOneMlsCheck();
            expect(mockMeetCoreClient.isMlsUpToDate).not.toHaveBeenCalled();

            liveKitConnect.resolve({ stunFailed: false, connectionAttempts: 1 });
            await act(() => connect);
            await advanceOneMlsCheck();
            expect(mockMeetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(1);
            await advanceOneMlsCheck();
            expect(mockMeetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(2);
            expect(params.allowHealthCheck).not.toHaveBeenCalled();
        });

        it('polls nothing when the LiveKit connect fails', async () => {
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi.fn().mockRejectedValue(new Error('connect failed')),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => expect(result.current.connectWithMls(baseConnectParams)).rejects.toThrow());
            await advanceOneMlsCheck();

            expect(mockMeetCoreClient.isMlsUpToDate).not.toHaveBeenCalled();
        });

        it('polls nothing for a connect that outlives the unmount', async () => {
            const liveKitConnect = createDeferred<unknown>();
            const params = createParams({ connectWithStunFallbackToTurnRelay: vi.fn(() => liveKitConnect.promise) });
            const { result, unmount } = renderHook(() => useMeetingConnection(params));

            const connect = result.current.connectWithMls(baseConnectParams);
            await vi.waitFor(() => expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalled());
            unmount();
            liveKitConnect.resolve({ stunFailed: false, connectionAttempts: 1 });
            await act(() => connect);
            await advanceOneMlsCheck();

            expect(mockMeetCoreClient.isMlsUpToDate).not.toHaveBeenCalled();
        });

        it('polls meet-core again after a rejoin', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.performFullReconnection(RejoinReasonInfo.Other));
            await advanceOneMlsCheck();

            expect(mockMeetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(1);
        });

        it('stops polling when the run fails after the MLS setup started it', async () => {
            const params = createParams({
                getParticipants: vi.fn().mockRejectedValue(new Error('participants failed')),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.performFullReconnection(RejoinReasonInfo.Other));
            await advanceOneMlsCheck();

            expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(true));
            expect(mockMeetCoreClient.isMlsUpToDate).not.toHaveBeenCalled();
        });

        it('rejoins as an epoch mismatch when meet-core says MLS is out of date', async () => {
            mockMeetCoreClient.isMlsUpToDate.mockResolvedValueOnce(false);
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));
            await act(() => result.current.connectWithMls(baseConnectParams));

            await advanceOneMlsCheck();

            await vi.waitFor(() => expect(getRejoinReasons()).toEqual(['EpochMismatch']));
        });

        it('rejoins as an epoch mismatch when the MLS sync fails', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));
            await act(() => result.current.connectWithMls(baseConnectParams));

            reportMlsSyncFailed(params.handleMlsSetup);

            await vi.waitFor(() => expect(getRejoinReasons()).toEqual(['EpochMismatch']));
        });

        it('rejoins on an MLS sync failure reported to an earlier join whose MLS setup failed', async () => {
            const params = createParams({
                handleMlsSetup: vi
                    .fn()
                    .mockRejectedValueOnce(new Error('MLS setup failed'))
                    .mockResolvedValue({ key: 'group-key', epoch: 1n }),
            });
            const { result } = renderHook(() => useMeetingConnection(params));
            await act(() => expect(result.current.connectWithMls(baseConnectParams)).rejects.toThrow());
            await act(() => result.current.connectWithMls(baseConnectParams));

            reportMlsSyncFailed(params.handleMlsSetup, 0);

            await vi.waitFor(() => expect(getRejoinReasons()).toEqual(['EpochMismatch']));
        });

        it('ignores an MLS sync failure of a call that was left', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));
            await act(() => result.current.connectWithMls(baseConnectParams));

            await act(() => result.current.leave!({ reason: 'user' }));
            reportMlsSyncFailed(params.handleMlsSetup);
            await advanceOneMlsCheck();

            expect(getRejoinReasons()).toEqual([]);
            expect(result.current.isReconnecting()).toBe(false);
        });

        it('never goes through triggerFullReconnectionRef', async () => {
            const params = createParams();
            const triggerFullReconnection = params.triggerFullReconnectionRef.current;
            const { result } = renderHook(() => useMeetingConnection(params));
            await act(() => result.current.connectWithMls(baseConnectParams));

            reportMlsSyncFailed(params.handleMlsSetup);

            expect(params.triggerFullReconnectionRef.current).toBe(triggerFullReconnection);
            expect(triggerFullReconnection).not.toHaveBeenCalled();
            await vi.waitFor(() => expect(getRejoinReasons()).toEqual(['EpochMismatch']));
        });

        it('polls meet-core again after a room switch', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom('meeting-abc-ABC123'));
            await advanceOneMlsCheck();

            expect(mockMeetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(1);
        });

        it('keeps polling meet-core and rejoining on MLS sync failures when a room switch stays in the current room', async () => {
            mockRoom.state = ConnectionState.Connected;
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));
            await act(() => result.current.connectWithMls(baseConnectParams));
            mockGetAccessDetails.mockRejectedValueOnce(refused);

            await act(() => result.current.switchRoom('meeting-abc-ABC123'));
            await advanceOneMlsCheck();
            expect(mockMeetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(1);

            reportMlsSyncFailed(params.handleMlsSetup);
            await vi.waitFor(() => expect(getRejoinReasons()).toEqual(['EpochMismatch']));
        });

        it('stops polling when a room switch fails after the MLS setup started it', async () => {
            const params = createParams({
                getParticipants: vi.fn().mockRejectedValue(new Error('participants failed')),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom('meeting-abc-ABC123'));
            await advanceOneMlsCheck();

            expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(true));
            expect(mockMeetCoreClient.isMlsUpToDate).not.toHaveBeenCalled();
        });

        it('is the only one to poll meet-core while useConnectionHealthCheck is mounted next to it', async () => {
            const params = createParams();
            const { result } = renderHook(() => {
                const { allowHealthCheck, disallowHealthCheck } = useConnectionHealthCheck({
                    mlsGroupStateRef: { current: null },
                    onMlsFailed: () => params.triggerFullReconnectionRef.current(RejoinReasonInfo.EpochMismatch),
                });
                return useMeetingConnection({ ...params, allowHealthCheck, disallowHealthCheck });
            });

            await act(() => result.current.connectWithMls(baseConnectParams));
            await advanceOneMlsCheck();
            expect(mockMeetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(1);

            await advanceOneMlsCheck();
            expect(mockMeetCoreClient.isMlsUpToDate).toHaveBeenCalledTimes(2);
        });
    });

    describe.runIf(connectionPath === 'class')('leave', () => {
        beforeEach(() => vi.useFakeTimers());
        afterEach(() => vi.useRealTimers());

        const meetingGoneError = {
            name: 'StatusCodeError',
            status: 422,
            data: { Code: 2501, Error: 'Meeting does not exist' },
        };

        const settlePendingWork = () => act(() => vi.advanceTimersByTimeAsync(0));

        const createParamsTrackingMls = (overrides: Record<string, unknown> = {}) => {
            const mlsSetupDone = { current: false };
            return createParams({
                mlsSetupDone,
                handleMlsSetup: vi.fn(async () => {
                    mlsSetupDone.current = true;
                    return { key: 'group-key', epoch: 1n };
                }),
                cleanupMlsState: vi.fn(() => {
                    mlsSetupDone.current = false;
                }),
                ...overrides,
            });
        };

        const renderJoinedCall = async () => {
            const params = createParamsTrackingMls();
            const { result, unmount } = renderHook(() => useMeetingConnection(params));
            await act(() => result.current.connectWithMls(baseConnectParams));
            vi.clearAllMocks();
            const leave = (options: LeaveOptions) => result.current.leave!(options);
            return { params, result, unmount, leave };
        };

        const getUpsellModalTypes = () =>
            mockDispatch.mock.calls
                .map(([action]) => action)
                .filter((action) => setUpsellModalType.match(action))
                .map((action) => action.payload);

        it.each<{ name: string; options: LeaveOptions; screen: UpsellModalTypes | undefined }>([
            { name: 'user', options: { reason: 'user' }, screen: undefined },
            { name: 'pageHide', options: { reason: 'pageHide' }, screen: undefined },
            { name: 'meetingEnded', options: { reason: 'meetingEnded' }, screen: UpsellModalTypes.MeetingEnded },
            {
                name: 'serverDisconnected with ROOM_DELETED',
                options: { reason: 'serverDisconnected', disconnectReason: DisconnectReason.ROOM_DELETED },
                screen: UpsellModalTypes.MeetingEnded,
            },
            {
                name: 'serverDisconnected with PARTICIPANT_REMOVED',
                options: { reason: 'serverDisconnected', disconnectReason: DisconnectReason.PARTICIPANT_REMOVED },
                screen: UpsellModalTypes.RemovedFromMeeting,
            },
            {
                name: 'serverDisconnected with DUPLICATE_IDENTITY',
                options: { reason: 'serverDisconnected', disconnectReason: DisconnectReason.DUPLICATE_IDENTITY },
                screen: undefined,
            },
        ])(
            '$name disconnects the room, leaves meet-core, marks the call left and stops picture-in-picture',
            async ({ options, screen }) => {
                const { params, leave } = await renderJoinedCall();

                await act(() => leave(options));
                await settlePendingWork();

                expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
                expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
                expect(params.meetingLinkNameRef.current).toBe('');
                expect(params.instantMeetingRef.current).toBe(false);
                expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
                expect(params.stopPiP).toHaveBeenCalledTimes(1);
                expect(getUpsellModalTypes()).toEqual(screen === undefined ? [] : [screen]);
                expect(mockHistory.push.mock.calls).toEqual(screen === undefined ? [] : [['/dashboard']]);
                expect(params.reportMeetError).not.toHaveBeenCalled();
            }
        );

        it('leftJoinPage disconnects the room and leaves meet-core without cleaning the MLS state, marking the call left or restarting meet-core', async () => {
            const { params, leave } = await renderJoinedCall();
            mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(new Promise(() => {}));

            void leave({ reason: 'leftJoinPage' });
            await act(() => vi.advanceTimersByTimeAsync(MEET_CORE_STALL_TIMEOUT_MS));

            expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(mockMeetCoreClient.restart).not.toHaveBeenCalled();
            expect(params.cleanupMlsState).not.toHaveBeenCalled();
            expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));
            expect(params.stopPiP).not.toHaveBeenCalled();
            expect(params.reportMeetError).not.toHaveBeenCalled();
        });

        it('sends the time-limit host to the dashboard when its leave marks the call left as client initiated', async () => {
            const { leave } = await renderJoinedCall();
            storeState = {
                ...storeState,
                meetAppState: meetAppStateReducer.meetAppState(
                    storeState.meetAppState,
                    setIsHostEndingAtTimeLimit(true)
                ),
            };

            await act(() => leave({ reason: 'user' }));
            await settlePendingWork();

            expect(mockHistory.push.mock.calls).toEqual([['/dashboard']]);
            expect(mockDispatch).toHaveBeenCalledWith(setIsHostEndingAtTimeLimit(false));
            expect(getUpsellModalTypes()).toEqual([]);
        });

        it('disconnects the room without leaving meet-core when the MLS group was not joined', async () => {
            const params = createParamsTrackingMls();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.leave!({ reason: 'user' }));

            expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
        });

        it.each<{ name: string; options: LeaveOptions; error: MeetCoreErrorEnum; isReported: boolean }>([
            { name: 'user', options: { reason: 'user' }, error: MeetCoreErrorEnum.HttpClientError, isReported: true },
            {
                name: 'pageHide',
                options: { reason: 'pageHide' },
                error: MeetCoreErrorEnum.HttpClientError,
                isReported: true,
            },
            {
                name: 'meetingEnded',
                options: { reason: 'meetingEnded' },
                error: MeetCoreErrorEnum.HttpClientError,
                isReported: false,
            },
            {
                name: 'serverDisconnected',
                options: { reason: 'serverDisconnected', disconnectReason: DisconnectReason.PARTICIPANT_REMOVED },
                error: MeetCoreErrorEnum.WebSocketError,
                isReported: false,
            },
            {
                name: 'user',
                options: { reason: 'user' },
                error: MeetCoreErrorEnum.ParticipantNotFound,
                isReported: false,
            },
            { name: 'user', options: { reason: 'user' }, error: MeetCoreErrorEnum.WebSocketError, isReported: false },
            {
                name: 'pageHide',
                options: { reason: 'pageHide' },
                error: MeetCoreErrorEnum.ParticipantNotFound,
                isReported: false,
            },
        ])(
            'a $name leave failing with meet-core error $error is reported: $isReported',
            async ({ options, error, isReported }) => {
                const { params, leave } = await renderJoinedCall();
                mockMeetCoreClient.leaveMeeting.mockRejectedValueOnce(error);

                await act(() => leave(options));
                await settlePendingWork();

                expect(params.reportMeetError.mock.calls).toEqual(
                    isReported ? [['Failed to leave meeting', { context: { error, leaveReason: options.reason } }]] : []
                );
                expect(mockMeetCoreClient.restart).not.toHaveBeenCalled();
                expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
            }
        );

        it('on pageHide starts leaving the room and meet-core in the same call, and marks the call left without waiting for them', async () => {
            const { params, leave } = await renderJoinedCall();
            mockRoom.disconnect.mockReturnValueOnce(new Promise(() => {}));
            mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(new Promise(() => {}));

            const leaving = leave({ reason: 'pageHide' });

            expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
            expect(params.stopPiP).toHaveBeenCalledTimes(1);
            await expect(leaving).resolves.toBeUndefined();
        });

        it('for any other reason leaves meet-core once the room is disconnected, and marks the call left after both', async () => {
            const { leave } = await renderJoinedCall();
            const roomDisconnect = createDeferred<void>();
            const meetCoreLeave = createDeferred<void>();
            mockRoom.disconnect.mockReturnValueOnce(roomDisconnect.promise);
            mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(meetCoreLeave.promise);

            const leaving = leave({ reason: 'user' });
            await settlePendingWork();
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();

            roomDisconnect.resolve();
            await settlePendingWork();
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));

            meetCoreLeave.resolve();
            await act(() => leaving);
            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
        });

        it('restarts meet-core once, reported with the leave reason, when the meet-core leave hangs', async () => {
            const { params, leave } = await renderJoinedCall();
            mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(new Promise(() => {}));

            const leaving = leave({ reason: 'meetingEnded' });
            await act(() => vi.advanceTimersByTimeAsync(MEET_CORE_STALL_TIMEOUT_MS));
            await act(() => leaving);

            expect(mockMeetCoreClient.restart).toHaveBeenCalledTimes(1);
            expect(params.reportMeetError).toHaveBeenCalledWith('Meet core leaveMeeting timed out', {
                context: { leaveReason: 'meetingEnded', timeoutMs: MEET_CORE_STALL_TIMEOUT_MS, restarted: true },
            });
            expect(getUpsellModalTypes()).toEqual([UpsellModalTypes.MeetingEnded]);
        });

        it.each<{ name: string; options: LeaveOptions; meetCoreLeave: () => Promise<void> }>([
            { name: 'a user leave', options: { reason: 'user' }, meetCoreLeave: () => Promise.resolve() },
            {
                name: 'a meetingEnded leave',
                options: { reason: 'meetingEnded' },
                meetCoreLeave: () => Promise.resolve(),
            },
            {
                name: 'a meetingEnded leave whose socket was already closed',
                options: { reason: 'meetingEnded' },
                meetCoreLeave: () => Promise.reject(MeetCoreErrorEnum.WebSocketError),
            },
            {
                name: 'a user leave that fails',
                options: { reason: 'user' },
                meetCoreLeave: () => Promise.reject(MeetCoreErrorEnum.HttpClientError),
            },
        ])('does not restart meet-core after $name that settles in time', async ({ options, meetCoreLeave }) => {
            const { leave } = await renderJoinedCall();
            mockMeetCoreClient.leaveMeeting.mockImplementationOnce(meetCoreLeave);

            await act(() => leave(options));
            await act(() => vi.advanceTimersByTimeAsync(MEET_CORE_STALL_TIMEOUT_MS));

            expect(mockMeetCoreClient.restart).not.toHaveBeenCalled();
        });

        it('does nothing again when called while it runs', async () => {
            const { params, leave } = await renderJoinedCall();
            const roomDisconnect = createDeferred<void>();
            mockRoom.disconnect.mockReturnValueOnce(roomDisconnect.promise);

            const firstLeave = leave({ reason: 'user' });
            const secondLeave = leave({ reason: 'meetingEnded' });
            roomDisconnect.resolve();
            await act(() => Promise.all([firstLeave, secondLeave]));

            expect(secondLeave).toBe(firstLeave);
            expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.stopPiP).toHaveBeenCalledTimes(1);
            expect(getUpsellModalTypes()).toEqual([]);
        });

        it('does nothing again when called after it finished', async () => {
            const { params, leave } = await renderJoinedCall();

            await act(() => leave({ reason: 'user' }));
            await act(() => leave({ reason: 'meetingEnded' }));

            expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.stopPiP).toHaveBeenCalledTimes(1);
            expect(getUpsellModalTypes()).toEqual([]);
        });

        it('leaves again after a new join', async () => {
            const { params, result, leave } = await renderJoinedCall();

            await act(() => leave({ reason: 'user' }));
            await act(() => result.current.connectWithMls(baseConnectParams));
            await act(() => leave({ reason: 'user' }));

            expect(mockRoom.disconnect).toHaveBeenCalledTimes(2);
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(2);
            expect(params.stopPiP).toHaveBeenCalledTimes(2);
        });

        it('does not mark the call left when the meet-core leave finishes after the unmount', async () => {
            const { params, unmount, leave } = await renderJoinedCall();
            const meetCoreLeave = createDeferred<void>();
            mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(meetCoreLeave.promise);

            const leaving = leave({ reason: 'user' });
            await settlePendingWork();
            unmount();
            meetCoreLeave.resolve();
            await act(() => leaving);

            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));
            expect(params.stopPiP).not.toHaveBeenCalled();
        });

        it('does not mark the next call left when its join starts before the meet-core leave finishes', async () => {
            const { params, result, leave } = await renderJoinedCall();
            const meetCoreLeave = createDeferred<void>();
            mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(meetCoreLeave.promise);

            const leaving = leave({ reason: 'user' });
            await settlePendingWork();
            await act(() => result.current.connectWithMls(baseConnectParams));
            mockDispatch.mockClear();
            meetCoreLeave.resolve();
            await act(() => leaving);

            expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));
            expect(params.stopPiP).not.toHaveBeenCalled();

            await act(() => leave({ reason: 'user' }));

            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
            expect(params.stopPiP).toHaveBeenCalledTimes(1);
        });

        it('stops polling meet-core and cleans up the MLS state', async () => {
            const { params, leave } = await renderJoinedCall();

            await act(() => leave({ reason: 'user' }));
            await act(() => vi.advanceTimersByTimeAsync(2 * MLS_CHECK_INTERVAL_MS));

            expect(mockMeetCoreClient.isMlsUpToDate).not.toHaveBeenCalled();
            expect(params.cleanupMlsState).toHaveBeenCalledTimes(1);
            expect(params.mlsSetupDone.current).toBe(false);
        });

        it('cancels a running rejoin, which then does not rejoin', async () => {
            const { result, leave } = await renderJoinedCall();
            const rejoinRoomDisconnect = createDeferred<void>();
            mockRoom.disconnect.mockReturnValueOnce(rejoinRoomDisconnect.promise);

            const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
            await act(() => leave({ reason: 'user' }));
            rejoinRoomDisconnect.resolve();

            await expect(run).resolves.toBe('cancelled');
            expect(result.current.isReconnecting()).toBe(false);
            expect(mockDispatch).toHaveBeenCalledWith(setIsReconnecting(false));
            expect(mockGetAccessDetails).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
        });

        it('is what a rejoin finding the meeting gone uses: one meet-core leave, the Meeting ended screen and picture-in-picture stopped', async () => {
            const params = createParamsTrackingMls({ getParticipants: vi.fn().mockRejectedValue(meetingGoneError) });
            const { result } = renderHook(() => useMeetingConnection(params));

            const run = result.current.performFullReconnection(RejoinReasonInfo.Other);
            await settlePendingWork();

            await expect(run).resolves.toBe('failed');
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(getUpsellModalTypes()).toEqual([UpsellModalTypes.MeetingEnded]);
            expect(mockHistory.push.mock.calls).toEqual([['/dashboard']]);
            expect(params.stopPiP).toHaveBeenCalledTimes(1);
            expect(result.current.isReconnecting()).toBe(false);
            expect(mockDispatch).toHaveBeenCalledWith(setIsReconnecting(false));
            expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
            expect(params.reportMeetError).not.toHaveBeenCalled();

            await act(() => vi.advanceTimersByTimeAsync(2 * MLS_CHECK_INTERVAL_MS));
            expect(mockMeetCoreClient.isMlsUpToDate).not.toHaveBeenCalled();
        });

        it('a rejoin finding the meeting gone stays reconnecting until its leave has marked the call left', async () => {
            const params = createParamsTrackingMls({ getParticipants: vi.fn().mockRejectedValue(meetingGoneError) });
            const { result } = renderHook(() => useMeetingConnection(params));
            const meetCoreLeave = createDeferred<void>();
            mockMeetCoreClient.leaveMeeting.mockReturnValueOnce(meetCoreLeave.promise);

            void result.current.performFullReconnection(RejoinReasonInfo.Other);
            await settlePendingWork();
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(mockDispatch).not.toHaveBeenCalledWith(setIsReconnecting(false));

            meetCoreLeave.resolve();
            await settlePendingWork();
            const reconnectingAndJoinedRoomActions = mockDispatch.mock.calls
                .map(([action]) => action)
                .filter((action) => setIsReconnecting.match(action) || setJoinedRoom.match(action));
            expect(reconnectingAndJoinedRoomActions).toEqual([
                setIsReconnecting(true),
                setJoinedRoom(false),
                setIsReconnecting(false),
            ]);
        });
    });

    describe('switchRoom', () => {
        // Names Slim-API could give, as the session read after a removal drops any other
        const BREAKOUT_ROOM = 'ABCDEFGHJK-0A1B2C';
        const OTHER_BREAKOUT_ROOM = 'ABCDEFGHJK-3D4E5F';

        const renderInBreakoutRoom = async (overrides: Record<string, any> = {}) => {
            const params = createParams({ mlsSetupDone: { current: true }, ...overrides });
            const { result } = renderHook(() => useMeetingConnection(params));
            await act(() => result.current.switchRoom(BREAKOUT_ROOM));
            vi.clearAllMocks();
            return { params, result };
        };

        const expectRoomLeftBefore = (screenAction: UnknownAction & { payload: unknown }, { disconnects = 1 } = {}) => {
            const screenCall = mockDispatch.mock.calls.findIndex(
                ([action]) => action?.type === screenAction.type && action.payload === screenAction.payload
            );
            expect(screenCall).not.toBe(-1);
            expect(mockRoom.disconnect).toHaveBeenCalledTimes(disconnects);
            expect(mockRoom.disconnect.mock.invocationCallOrder[0]).toBeLessThan(
                mockDispatch.mock.invocationCallOrder[screenCall]
            );
        };

        beforeEach(() => {
            mockRoom.state = ConnectionState.Connected;
        });

        it('leaves the main room and joins the breakout room with a breakout token, its MLS group and the devices the user wants', async () => {
            applyToStore(setUserCameraIntent(true), setUserMicrophoneIntent(false));
            const params = createParams({ mlsSetupDone: { current: true } });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom(BREAKOUT_ROOM));

            expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(mockDispatch).toHaveBeenCalledWith(resetChatAndReactions());
            expect(mockGetAccessDetails).toHaveBeenCalledWith(
                expect.objectContaining({ meetingLinkName: 'meeting-abc', target: { breakoutRoomName: BREAKOUT_ROOM } })
            );
            expect(params.handleMlsSetup).toHaveBeenCalledWith(
                BREAKOUT_ROOM,
                'tok',
                'pw',
                false,
                'actionable',
                expect.any(Function)
            );
            expect(mockDispatch).toHaveBeenCalledWith(resetParticipantMaps());
            expect(params.initializeDevices).toHaveBeenCalledWith(
                expect.objectContaining({ desiredCameraState: true, desiredMicrophoneState: false })
            );
            expect(getCurrentRoomName()).toBe(BREAKOUT_ROOM);
            expect(result.current.isReconnecting()).toBe(false);
            expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
            if (connectionPath === 'legacy') {
                expect(params.disallowHealthCheck).toHaveBeenCalled();
                expect(params.allowHealthCheck.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
                    params.disallowHealthCheck.mock.invocationCallOrder.at(-1)!
                );
            }
            expect(mockDispatch).not.toHaveBeenCalledWith(setIsReconnecting(true));
            expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
        });

        it('returns to the main room with a ReturnToMain token and joins the main MLS group', async () => {
            const { params, result } = await renderInBreakoutRoom();

            await act(() => result.current.switchRoom(null));

            expect(mockGetAccessDetails).toHaveBeenCalledWith(
                expect.objectContaining({ meetingLinkName: 'meeting-abc', target: { returnToMain: true } })
            );
            expect(params.handleMlsSetup).toHaveBeenCalledWith(
                'meeting-abc',
                'tok',
                'pw',
                false,
                'actionable',
                expect.any(Function)
            );
            expect(getCurrentRoomName()).toBeNull();
        });

        it('returns an admitted participant to the main room without the waiting room, and a host as its host', async () => {
            setStoreState({ waitingRoom: true, canManageWaitingRoom: false });
            const participant = await renderInBreakoutRoom();
            await act(() => participant.result.current.switchRoom(null));
            expect(participant.params.handleMlsSetup).toHaveBeenCalledWith(
                'meeting-abc',
                'tok',
                'pw',
                false,
                'actionable',
                expect.any(Function)
            );

            setStoreState({ waitingRoom: true, canManageWaitingRoom: true });
            const host = await renderInBreakoutRoom();
            await act(() => host.result.current.switchRoom(null));
            expect(host.params.handleMlsSetup).toHaveBeenCalledWith(
                'meeting-abc',
                'tok',
                'pw',
                true,
                'actionable',
                expect.any(Function)
            );
        });

        it('tells the store the room it moves to and when the move is over, so the UI can cover it', async () => {
            const params = createParams({ mlsSetupDone: { current: true } });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom(BREAKOUT_ROOM));

            const switchActions = mockDispatch.mock.calls
                .map(([action]) => action)
                .filter((action) =>
                    [breakoutSwitchStarted.type, currentBreakoutRoomChanged.type, breakoutSwitchFinished.type].includes(
                        action?.type
                    )
                );
            expect(switchActions).toEqual([
                breakoutSwitchStarted(BREAKOUT_ROOM),
                currentBreakoutRoomChanged(BREAKOUT_ROOM),
                breakoutSwitchFinished(),
            ]);
        });

        it('tells the store it ended in the main room when the breakout room could not be joined', async () => {
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi
                    .fn()
                    .mockRejectedValueOnce(new Error('connect failed'))
                    .mockResolvedValue({ stunFailed: false, connectionAttempts: 1 }),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom(BREAKOUT_ROOM));

            expect(mockDispatch).toHaveBeenCalledWith(currentBreakoutRoomChanged(null));
            expect(mockDispatch).toHaveBeenLastCalledWith(breakoutSwitchFinished());
        });

        it('does nothing when already in the target room', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom(null));

            expect(mockRoom.disconnect).not.toHaveBeenCalled();
            expect(mockGetAccessDetails).not.toHaveBeenCalled();
        });

        it('does nothing while a rejoin runs, and a rejoin waits for a running switch', async () => {
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));
            mockRoom.disconnect.mockReturnValueOnce(new Promise(() => {}));
            void result.current.performFullReconnection(RejoinReasonInfo.Other);

            await act(() => result.current.switchRoom(BREAKOUT_ROOM));
            expect(mockGetAccessDetails).not.toHaveBeenCalled();

            act(() => result.current.cancelReconnection());
            const mlsSetup = createDeferred<{ key: string; epoch: bigint }>();
            params.handleMlsSetup.mockReturnValueOnce(mlsSetup.promise);
            const switching = result.current.switchRoom(BREAKOUT_ROOM);
            await vi.waitFor(() => expect(params.handleMlsSetup).toHaveBeenCalled());

            await expect(result.current.performFullReconnection(RejoinReasonInfo.Other)).resolves.toBe('skipped');

            await act(async () => {
                mlsSetup.resolve({ key: 'group-key', epoch: 1n });
                await switching;
            });
            expect(getCurrentRoomName()).toBe(BREAKOUT_ROOM);
        });

        it('starts a switch asked for when a rejoin that joined dispatches its end, as the breakout controller does', async () => {
            const dispatchToStore = mockDispatch.getMockImplementation()!;
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));
            let switching: Promise<void> | undefined;
            mockDispatch.mockImplementation((action: unknown) => {
                if (setIsReconnecting.match(action) && !action.payload) {
                    switching ??= result.current.switchRoom(BREAKOUT_ROOM);
                }
                return dispatchToStore(action);
            });

            try {
                await act(async () => {
                    expect(await result.current.performFullReconnection(RejoinReasonInfo.Other)).toBe('joined');
                    await switching;
                });
            } finally {
                mockDispatch.mockImplementation(dispatchToStore);
            }

            expect(mockDispatch).toHaveBeenCalledWith(breakoutSwitchStarted(BREAKOUT_ROOM));
            expect(getCurrentRoomName()).toBe(BREAKOUT_ROOM);
        });

        it('keeps a participant in the main room of a meeting with a waiting room when the breakout room refuses the token', async () => {
            setStoreState({ waitingRoom: true, canManageWaitingRoom: false });
            mockGetAccessDetails.mockRejectedValueOnce(refused);
            const params = createParams({ mlsSetupDone: { current: true } });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom(BREAKOUT_ROOM));

            expect(mockGetAccessDetails).toHaveBeenCalledTimes(1);
            expect(mockRoom.disconnect).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
            expect(mockDispatch).not.toHaveBeenCalledWith(resetChatAndReactions());
            expect(params.handleMlsSetup).not.toHaveBeenCalled();
            expect(getCurrentRoomName()).toBeNull();
            expect(mockDispatch).toHaveBeenCalledWith(breakoutRoomLeft(BREAKOUT_ROOM));
            expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
            expect(mockDispatch).not.toHaveBeenCalledWith(setJoinedRoom(false));
            expect(mockDispatch).toHaveBeenLastCalledWith(breakoutSwitchFinished());
            if (connectionPath === 'legacy') {
                expect(params.allowHealthCheck.mock.invocationCallOrder.at(-1)).toBeGreaterThan(
                    params.disallowHealthCheck.mock.invocationCallOrder.at(-1)!
                );
            }
            expect(params.reportMeetError).toHaveBeenCalledWith(
                expect.any(String),
                expect.objectContaining({ level: 'warning' })
            );
            expect(result.current.isReconnecting()).toBe(false);
        });

        it('a switch to another breakout room that refuses the token leaves the participant in their breakout room and marks the refused room left', async () => {
            const { params, result } = await renderInBreakoutRoom();
            mockGetAccessDetails.mockRejectedValueOnce(refused);

            await act(() => result.current.switchRoom(OTHER_BREAKOUT_ROOM));

            expect(mockGetAccessDetails).toHaveBeenCalledTimes(1);
            expect(mockRoom.disconnect).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
            expect(params.handleMlsSetup).not.toHaveBeenCalled();
            expect(getCurrentRoomName()).toBe(BREAKOUT_ROOM);
            expect(mockDispatch).toHaveBeenCalledWith(breakoutRoomLeft(OTHER_BREAKOUT_ROOM));
            expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
        });

        it('leaves the room and meet-core before showing the Connection lost modal when the breakout token request has no connection', async () => {
            mockGetAccessDetails.mockRejectedValueOnce(Object.assign(new Error('Offline'), { name: 'OfflineError' }));
            const params = createParams({ mlsSetupDone: { current: true } });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom(BREAKOUT_ROOM));

            expectRoomLeftBefore(setReconnectionFailed(true));
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.handleMlsSetup).not.toHaveBeenCalled();
            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
        });

        it('leaves the breakout room before showing the Connection lost modal when the main room refuses the token', async () => {
            const { result } = await renderInBreakoutRoom();
            mockGetAccessDetails.mockRejectedValueOnce(refused);

            await act(() => result.current.switchRoom(null));

            expectRoomLeftBefore(setReconnectionFailed(true));
            expect(mockDispatch).not.toHaveBeenCalledWith(breakoutRoomLeft(BREAKOUT_ROOM));
            expect(mockDispatch).not.toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.RemovedFromMeeting));
        });

        describe('after a removal from the breakout room', () => {
            const notActiveParticipant = {
                name: 'StatusCodeError',
                status: 422,
                data: {
                    Code: API_CUSTOM_ERROR_CODES.PERMISSION_DENIED,
                    Error: 'You must be an active participant of the meeting',
                },
            };

            it('ends the call as removed from the meeting, after leaving the room and meet-core, when the main room refuses the participant', async () => {
                trackCallJoined(connectionPath);
                const { params, result } = await renderInBreakoutRoom();
                params.mlsSetupDone.current = true;
                mockGetAccessDetails.mockRejectedValueOnce(notActiveParticipant);

                await act(() => result.current.switchRoom(null, { afterRemoval: true }));

                expect(mockGetAccessDetails).toHaveBeenCalledWith(
                    expect.objectContaining({
                        target: { returnToMain: true },
                        silence: expect.arrayContaining([API_CUSTOM_ERROR_CODES.PERMISSION_DENIED]),
                    })
                );
                expectRoomLeftBefore(setUpsellModalType(UpsellModalTypes.RemovedFromMeeting), {
                    disconnects: connectionPath === 'class' ? 2 : 1,
                });
                expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
                expect(params.meetingLinkNameRef.current).toBe('');
                expect(params.accessTokenRef.current).toBeNull();
                expect(params.cleanupMlsState).toHaveBeenCalled();
                expect(params.allowHealthCheck).not.toHaveBeenCalled();
                expect(result.current.isReconnecting()).toBe(false);
                expect(params.reportMeetError).not.toHaveBeenCalled();
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.meeting_left,
                    expect.objectContaining({ leaveReason: 'removed' }),
                    expect.anything()
                );
            });

            it('returns the participant to the main room when the main room accepts them, as they were only moved', async () => {
                const { params, result } = await renderInBreakoutRoom();

                await act(() => result.current.switchRoom(null, { afterRemoval: true }));

                expect(params.handleMlsSetup).toHaveBeenCalledWith(
                    'meeting-abc',
                    'tok',
                    'pw',
                    false,
                    'actionable',
                    expect.any(Function)
                );
                expect(getCurrentRoomName()).toBeNull();
                expect(mockDispatch).not.toHaveBeenCalledWith(
                    expect.objectContaining({ type: setUpsellModalType.type })
                );
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
            });

            it('shows the Connection lost modal when the main room cannot be reached', async () => {
                const { params, result } = await renderInBreakoutRoom();
                mockGetAccessDetails.mockRejectedValueOnce(
                    Object.assign(new Error('Offline'), { name: 'OfflineError' })
                );

                await act(() => result.current.switchRoom(null, { afterRemoval: true }));

                expectRoomLeftBefore(setReconnectionFailed(true));
                expect(mockDispatch).not.toHaveBeenCalledWith(
                    expect.objectContaining({ type: setUpsellModalType.type })
                );
                expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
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

            const renderInBreakoutRoomWithKey = () =>
                renderInBreakoutRoom({ decryptionKeyRef: { current: decryptionKey } });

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

            const getRequestedTargets = () => mockGetAccessDetails.mock.calls.map(([{ target }]) => target);
            const getSessionReads = () => mockApi.mock.calls.filter(([{ url }]) => url.endsWith('/breakouts'));

            it('joins the breakout room the session read after the removal names, as they were moved there', async () => {
                const { params, result } = await renderInBreakoutRoomWithKey();
                mockApi.mockResolvedValueOnce(sessionResponse(OTHER_BREAKOUT_ROOM));

                await act(() => result.current.switchRoom(null, { afterRemoval: true }));

                expect(mockApi).toHaveBeenCalledWith({
                    method: 'get',
                    url: 'meet/v1/meetings/links/meeting-abc/breakouts',
                    silence: true,
                });
                expect(getRequestedTargets()).toEqual([{ breakoutRoomName: OTHER_BREAKOUT_ROOM }]);
                expect(params.handleMlsSetup).toHaveBeenCalledWith(
                    OTHER_BREAKOUT_ROOM,
                    'tok',
                    'pw',
                    false,
                    'actionable',
                    expect.any(Function)
                );
                expect(getCurrentRoomName()).toBe(OTHER_BREAKOUT_ROOM);
                expect(storeState.breakoutRooms.session?.myRoomName).toBe(OTHER_BREAKOUT_ROOM);
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                expect(mockDispatch).toHaveBeenLastCalledWith(breakoutSwitchFinished());
                expect(result.current.isReconnecting()).toBe(false);
            });

            it.each<[string, () => void]>([
                [
                    'names the room they were removed from',
                    () => mockApi.mockResolvedValueOnce(sessionResponse(BREAKOUT_ROOM)),
                ],
                ['names no room', () => mockApi.mockResolvedValueOnce(sessionResponse(null))],
                ['has no session', () => mockApi.mockResolvedValueOnce({ Session: null })],
                [
                    'cannot be parsed',
                    () => mockApi.mockResolvedValueOnce({ Session: { MyRoomName: OTHER_BREAKOUT_ROOM } }),
                ],
                [
                    'fails',
                    () => mockApi.mockRejectedValueOnce(Object.assign(new Error('Offline'), { name: 'OfflineError' })),
                ],
            ])(
                'returns them to the main room with a ReturnToMain token when the session read after the removal %s',
                async (_name, answerSessionRead) => {
                    const { result } = await renderInBreakoutRoomWithKey();
                    answerSessionRead();

                    await act(() => result.current.switchRoom(null, { afterRemoval: true }));

                    expect(getSessionReads()).toHaveLength(1);
                    expect(getRequestedTargets()).toEqual([{ returnToMain: true }]);
                    expect(getCurrentRoomName()).toBeNull();
                    expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                }
            );

            it('returns them to the main room with a ReturnToMain token when the breakout room they were moved to refuses them', async () => {
                const { params, result } = await renderInBreakoutRoomWithKey();
                mockApi.mockResolvedValueOnce(sessionResponse(OTHER_BREAKOUT_ROOM));
                mockGetAccessDetails.mockRejectedValueOnce(refused);

                await act(() => result.current.switchRoom(null, { afterRemoval: true }));

                expect(getRequestedTargets()).toEqual([
                    { breakoutRoomName: OTHER_BREAKOUT_ROOM },
                    { returnToMain: true },
                ]);
                expect(params.handleMlsSetup).toHaveBeenLastCalledWith(
                    'meeting-abc',
                    'tok',
                    'pw',
                    false,
                    'actionable',
                    expect.any(Function)
                );
                expect(getCurrentRoomName()).toBeNull();
                expect(mockDispatch).toHaveBeenCalledWith(breakoutRoomLeft(OTHER_BREAKOUT_ROOM));
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                expect(mockDispatch).not.toHaveBeenCalledWith(
                    expect.objectContaining({ type: setUpsellModalType.type })
                );
            });

            it('ends the call as removed from the meeting, with the refusal of the main room silenced, when the breakout room they were moved to and then the main room refuse them', async () => {
                const { params, result } = await renderInBreakoutRoomWithKey();
                mockApi.mockResolvedValueOnce(sessionResponse(OTHER_BREAKOUT_ROOM));
                mockGetAccessDetails.mockRejectedValueOnce(refused).mockRejectedValueOnce(notActiveParticipant);

                await act(() => result.current.switchRoom(null, { afterRemoval: true }));

                expect(mockGetAccessDetails).toHaveBeenLastCalledWith(
                    expect.objectContaining({
                        target: { returnToMain: true },
                        silence: expect.arrayContaining([API_CUSTOM_ERROR_CODES.PERMISSION_DENIED]),
                    })
                );
                expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.RemovedFromMeeting));
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                expect(params.meetingLinkNameRef.current).toBe('');
            });

            it('reads no session for a switch that does not follow a removal', async () => {
                const { result } = await renderInBreakoutRoomWithKey();

                await act(() => result.current.switchRoom(null));

                expect(getSessionReads()).toEqual([]);
                expect(getRequestedTargets()).toEqual([{ returnToMain: true }]);
            });
        });

        it('leaves the room and shows the Meeting ended screen when the breakout token request finds the meeting gone', async () => {
            mockGetAccessDetails.mockRejectedValueOnce({
                name: 'StatusCodeError',
                status: 422,
                data: { Code: 2501, Error: 'Meeting does not exist' },
            });
            const params = createParams({ mlsSetupDone: { current: true } });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom(BREAKOUT_ROOM));

            expectRoomLeftBefore(setUpsellModalType(UpsellModalTypes.MeetingEnded), {
                disconnects: connectionPath === 'class' ? 2 : 1,
            });
            expect(params.meetingLinkNameRef.current).toBe('');
            expect(mockDispatch).not.toHaveBeenCalledWith(breakoutRoomLeft(BREAKOUT_ROOM));
            expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
        });

        it('leaves the room and shows the Connection lost modal, instead of staying, when the room disconnected while the breakout room refused the token', async () => {
            mockGetAccessDetails.mockImplementationOnce(async () => {
                mockRoom.state = ConnectionState.Disconnected;
                throw refused;
            });
            const params = createParams({ mlsSetupDone: { current: true } });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom(BREAKOUT_ROOM));

            expectRoomLeftBefore(setReconnectionFailed(true));
            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
            expect(mockDispatch).not.toHaveBeenCalledWith(breakoutRoomLeft(BREAKOUT_ROOM));
        });

        it.each([ConnectionState.Reconnecting, ConnectionState.SignalReconnecting])(
            'stays in the room LiveKit is recovering (%s) when the breakout room refuses the token',
            async (state) => {
                mockGetAccessDetails.mockImplementationOnce(async () => {
                    mockRoom.state = state;
                    throw refused;
                });
                const params = createParams({ mlsSetupDone: { current: true } });
                const { result } = renderHook(() => useMeetingConnection(params));

                await act(() => result.current.switchRoom(BREAKOUT_ROOM));

                expect(mockRoom.disconnect).not.toHaveBeenCalled();
                expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
                expect(mockDispatch).toHaveBeenCalledWith(breakoutRoomLeft(BREAKOUT_ROOM));
            }
        );

        it('asks for a breakout room token without notifying its refusals, and for a main room token without notifying only a meeting not found', async () => {
            const breakoutRefusals = new Set([
                API_CUSTOM_ERROR_CODES.NOT_FOUND,
                API_CUSTOM_ERROR_CODES.PERMISSION_DENIED,
                API_CUSTOM_ERROR_CODES.INVALID_REQUIREMENT,
                API_CUSTOM_ERROR_CODES.NOT_ALLOWED,
            ]);
            const { result } = await renderInBreakoutRoom();
            await act(() => result.current.performFullReconnection(RejoinReasonInfo.Other));
            await act(() => result.current.switchRoom(null));
            await act(() => result.current.switchRoom(OTHER_BREAKOUT_ROOM));

            const requests = mockGetAccessDetails.mock.calls.map(([{ target, silence }]) => ({
                target,
                silence: new Set(silence),
            }));
            expect(requests).toEqual([
                { target: { breakoutRoomName: BREAKOUT_ROOM }, silence: breakoutRefusals },
                { target: { returnToMain: true }, silence: new Set([API_CUSTOM_ERROR_CODES.NOT_FOUND]) },
                { target: { breakoutRoomName: OTHER_BREAKOUT_ROOM }, silence: breakoutRefusals },
            ]);
        });

        it('returns to the main room with a ReturnToMain token when the breakout room gave a token but could not be joined', async () => {
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi
                    .fn()
                    .mockRejectedValueOnce(new Error('connect failed'))
                    .mockResolvedValue({ stunFailed: false, connectionAttempts: 1 }),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom(BREAKOUT_ROOM));

            expect(mockGetAccessDetails.mock.calls[1][0].target).toEqual({ returnToMain: true });
            expect(params.handleMlsSetup).toHaveBeenLastCalledWith(
                'meeting-abc',
                'tok',
                'pw',
                false,
                'actionable',
                expect.any(Function)
            );
            expect(getCurrentRoomName()).toBeNull();
            expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
        });

        it('shows the Connection lost modal when the main room cannot be joined either', async () => {
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi.fn().mockRejectedValue(new Error('connect failed')),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom(OTHER_BREAKOUT_ROOM));

            expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalledTimes(2);
            expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(true));
            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
            expect(params.accessTokenRef.current).toBeNull();
            expect(result.current.isReconnecting()).toBe(false);
        });

        it('ends the call as connection lost, without a rejoin_finished event, when a switch fails', async () => {
            trackCallJoined(connectionPath);
            const params = createParams({
                connectWithStunFallbackToTurnRelay: vi.fn().mockRejectedValue(new Error('connect failed')),
            });
            const { result } = renderHook(() => useMeetingConnection(params));

            await act(() => result.current.switchRoom(OTHER_BREAKOUT_ROOM));
            sendMeetingLeft('user');

            expect(sendMeetConnectionEvent).toHaveBeenCalledTimes(1);
            expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                TelemetryMeetConnectionEvents.meeting_left,
                { leaveReason: 'user', hadRejoin: false, connectionState: 'connection_lost', connectionPath },
                { rejoins: 0, durationMs: expect.any(Number) }
            );
        });

        it('a rejoin in a breakout room reconnects to that breakout room, which has no waiting room', async () => {
            setStoreState({ waitingRoom: true, canManageWaitingRoom: false });
            const { params, result } = await renderInBreakoutRoom();

            await expect(result.current.performFullReconnection(RejoinReasonInfo.Other)).resolves.toBe('joined');

            expect(mockGetAccessDetails).toHaveBeenCalledWith(
                expect.objectContaining({ target: { breakoutRoomName: BREAKOUT_ROOM } })
            );
            expect(params.handleMlsSetup).toHaveBeenCalledWith(
                BREAKOUT_ROOM,
                'tok',
                'pw',
                false,
                'actionable',
                expect.any(Function)
            );
            expect(mockDispatch).toHaveBeenCalledWith(roomJoined());
        });

        describe('a rejoin that gives up the breakout room for the main room', () => {
            beforeEach(() => vi.useFakeTimers());
            afterEach(() => vi.useRealTimers());

            it('stops polling meet-core from leaving the breakout room until the main room is connected', async () => {
                const mainRoomLiveKitConnect = createDeferred<unknown>();
                const params = createParams({ mlsSetupDone: { current: true } });
                const { result } = renderHook(() => {
                    const { allowHealthCheck, disallowHealthCheck } = useConnectionHealthCheck({
                        mlsGroupStateRef: { current: null },
                        onMlsFailed: () => params.triggerFullReconnectionRef.current(RejoinReasonInfo.EpochMismatch),
                    });
                    return useMeetingConnection({ ...params, allowHealthCheck, disallowHealthCheck });
                });
                await act(() => result.current.switchRoom(BREAKOUT_ROOM));
                params.getParticipants.mockRejectedValueOnce(new Error('participants failed'));
                params.connectWithStunFallbackToTurnRelay
                    .mockResolvedValueOnce({ stunFailed: false, connectionAttempts: 1 })
                    .mockReturnValueOnce(mainRoomLiveKitConnect.promise);

                const rejoin = result.current.performFullReconnection(RejoinReasonInfo.Other);
                await vi.waitFor(() => expect(params.connectWithStunFallbackToTurnRelay).toHaveBeenCalledTimes(3));
                expect(mockGetAccessDetails).toHaveBeenLastCalledWith(
                    expect.objectContaining({ target: { returnToMain: true } })
                );
                mockMeetCoreClient.isMlsUpToDate.mockClear();
                await act(() => vi.advanceTimersByTimeAsync(2 * MLS_CHECK_INTERVAL_MS));
                expect(mockMeetCoreClient.isMlsUpToDate).not.toHaveBeenCalled();

                mainRoomLiveKitConnect.resolve({ stunFailed: false, connectionAttempts: 1 });
                await act(async () => expect(await rejoin).toBe('joined'));
                await act(() => vi.advanceTimersByTimeAsync(MLS_CHECK_INTERVAL_MS));
                expect(mockMeetCoreClient.isMlsUpToDate).toHaveBeenCalled();
            });
        });

        it('a switch cancelled by leaving the meeting does not connect anywhere', async () => {
            const accessDetails = createDeferred<MeetingAccessDetails>();
            mockGetAccessDetails.mockReturnValueOnce(accessDetails.promise);
            const params = createParams();
            const { result } = renderHook(() => useMeetingConnection(params));

            const switching = result.current.switchRoom(BREAKOUT_ROOM);
            await vi.waitFor(() => expect(mockGetAccessDetails).toHaveBeenCalled());
            result.current.cancelReconnection();
            accessDetails.resolve({ websocketUrl: 'wss://x', accessToken: 'tok' });
            await switching;

            expect(mockRoom.disconnect).not.toHaveBeenCalled();
            expect(params.handleMlsSetup).not.toHaveBeenCalled();
            expect(mockGetAccessDetails).toHaveBeenCalledTimes(1);
            expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
            expect(result.current.isReconnecting()).toBe(false);
            expect(mockDispatch).toHaveBeenCalledWith(breakoutSwitchFinished());
        });

        describe.runIf(connectionPath === 'class')('with a leave', () => {
            it('a leave starting while the switch leaves its room still marks the call left once, as the switch connects through the private connect and is no new join', async () => {
                const { params, result } = await renderInBreakoutRoom();
                let leaving: Promise<void> | undefined;
                params.cleanupMlsState.mockImplementationOnce(() => {
                    leaving = result.current.leave!({ reason: 'user' });
                });

                await act(() => result.current.switchRoom(OTHER_BREAKOUT_ROOM));
                await act(() => leaving!);
                await act(() => result.current.leave!({ reason: 'user' }));

                expect(params.stopPiP).toHaveBeenCalledTimes(1);
                expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
            });

            it('ends the call through leave when the main room refuses a participant removed from the meeting, so a later leave does nothing again', async () => {
                const { params, result } = await renderInBreakoutRoom();
                mockGetAccessDetails.mockRejectedValueOnce({
                    name: 'StatusCodeError',
                    status: 422,
                    data: { Code: API_CUSTOM_ERROR_CODES.PERMISSION_DENIED, Error: 'Not an active participant' },
                });

                await act(() => result.current.switchRoom(null, { afterRemoval: true }));
                const disconnectsAfterSwitch = mockRoom.disconnect.mock.calls.length;
                await act(() => result.current.leave!({ reason: 'user' }));

                expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.RemovedFromMeeting));
                expect(params.stopPiP).toHaveBeenCalledTimes(1);
                expect(mockRoom.disconnect).toHaveBeenCalledTimes(disconnectsAfterSwitch);
                expect(mockDispatch).not.toHaveBeenCalledWith(setReconnectionFailed(true));
            });

            it('does not start while a leave runs', async () => {
                const { result } = await renderInBreakoutRoom();
                const roomDisconnect = createDeferred<void>();
                mockRoom.disconnect.mockReturnValueOnce(roomDisconnect.promise);

                const leaving = result.current.leave!({ reason: 'user' });
                await act(() => result.current.switchRoom(OTHER_BREAKOUT_ROOM));
                roomDisconnect.resolve();
                await act(() => leaving);

                expect(mockGetAccessDetails).not.toHaveBeenCalled();
                expect(mockDispatch).not.toHaveBeenCalledWith(breakoutSwitchStarted(OTHER_BREAKOUT_ROOM));
                expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
            });
        });
    });
    describe('room target, by state and event', () => {
        const ROOM_A = 'meeting-abc-ABC123';
        const ROOM_B = 'meeting-abc-DEF456';

        type TokenTarget = { breakoutRoomName?: string; returnToMain?: boolean } | undefined;
        type TokenAnswer = 'served' | 'refused' | 'notFound' | 'offline';

        const roomNotFound = {
            name: 'StatusCodeError',
            status: 422,
            data: { Code: API_CUSTOM_ERROR_CODES.INVALID_REQUIREMENT, Error: 'Room does not exist' },
        };
        const meetingNotFound = {
            name: 'StatusCodeError',
            status: 422,
            data: { Code: API_CUSTOM_ERROR_CODES.NOT_FOUND, Error: 'Meeting does not exist' },
        };
        const offline = Object.assign(new Error('Network error'), { name: 'NetworkError' });

        beforeEach(() => {
            vi.useFakeTimers();
            mockRoom.state = ConnectionState.Connected;
        });
        afterEach(() => {
            vi.useRealTimers();
        });

        const answerTokens = (answers: { breakout?: TokenAnswer; main?: TokenAnswer }) =>
            mockGetAccessDetails.mockImplementation(async ({ target }: { target?: TokenTarget }) => {
                const answer = (target?.breakoutRoomName ? answers.breakout : answers.main) ?? 'served';
                if (answer === 'refused') {
                    throw refused;
                }
                if (answer === 'notFound') {
                    throw target?.breakoutRoomName ? roomNotFound : meetingNotFound;
                }
                if (answer === 'offline') {
                    throw offline;
                }
                return { websocketUrl: 'wss://x', accessToken: 'tok' };
            });

        const render = async (stateName: string) => {
            const params = createParams({ mlsSetupDone: { current: true } });
            const { result } = renderHook(() => useMeetingConnection(params));
            if (stateName === 'in breakout A') {
                await act(() => result.current.switchRoom(ROOM_A));
            }
            if (stateName === 'connection failed after giving up A') {
                params.connectWithStunFallbackToTurnRelay.mockRejectedValueOnce(new Error('connect failed'));
                answerTokens({ main: 'offline' });
                await act(() => result.current.switchRoom(ROOM_A));
                expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(true));
            }
            if (stateName === 'connection failed returning from A to a main room with a waiting room') {
                await act(() => result.current.switchRoom(ROOM_A));
                setStoreState({ waitingRoom: true, canManageWaitingRoom: false });
                params.connectWithStunFallbackToTurnRelay.mockRejectedValueOnce(new Error('connect failed'));
                await act(() => result.current.switchRoom(null));
                expect(mockDispatch).toHaveBeenCalledWith(setReconnectionFailed(true));
            }
            vi.clearAllMocks();
            mockGetAccessDetails.mockResolvedValue({ websocketUrl: 'wss://x', accessToken: 'tok' });
            return { params, result };
        };

        const events: Record<
            string,
            {
                answers: { breakout?: TokenAnswer; main?: TokenAnswer };
                failsOnce?: { liveKitConnect?: unknown; mlsSetup?: unknown };
                run: (connection: UseMeetingConnectionResult) => Promise<unknown>;
            }
        > = {
            'switch to A': { answers: {}, run: (connection) => connection.switchRoom(ROOM_A) },
            'switch to A, A refused': {
                answers: { breakout: 'refused' },
                run: (connection) => connection.switchRoom(ROOM_A),
            },
            'switch to A, A not found': {
                answers: { breakout: 'notFound' },
                run: (connection) => connection.switchRoom(ROOM_A),
            },
            'switch to A, offline': {
                answers: { breakout: 'offline' },
                run: (connection) => connection.switchRoom(ROOM_A),
            },
            'switch to A, LiveKit unreachable': {
                answers: {},
                failsOnce: {
                    liveKitConnect: ConnectionError.serverUnreachable('could not establish signal connection'),
                },
                run: (connection) => connection.switchRoom(ROOM_A),
            },
            'switch to B, B refused': {
                answers: { breakout: 'refused' },
                run: (connection) => connection.switchRoom(ROOM_B),
            },
            'switch to main': { answers: {}, run: (connection) => connection.switchRoom(null) },
            'LiveKit disconnect': {
                answers: {},
                run: (connection) => connection.performFullReconnection(RejoinReasonInfo.Other),
            },
            'LiveKit disconnect, LiveKit unreachable once': {
                answers: {},
                failsOnce: {
                    liveKitConnect: ConnectionError.serverUnreachable('could not establish signal connection'),
                },
                run: (connection) => connection.performFullReconnection(RejoinReasonInfo.Other),
            },
            'LiveKit disconnect, LiveKit timeout once': {
                answers: {},
                failsOnce: { liveKitConnect: ConnectionError.timeout('room connection has timed out') },
                run: (connection) => connection.performFullReconnection(RejoinReasonInfo.Other),
            },
            'LiveKit disconnect, meet-core network timeout once': {
                answers: {},
                failsOnce: {
                    mlsSetup: Object.assign(new Error('MLS setup failed: NetworkTimeout'), {
                        coreError: MeetCoreErrorEnum.NetworkTimeout,
                    }),
                },
                run: (connection) => connection.performFullReconnection(RejoinReasonInfo.Other),
            },
            'LiveKit disconnect, A refused': {
                answers: { breakout: 'refused' },
                run: (connection) => connection.performFullReconnection(RejoinReasonInfo.Other),
            },
            'LiveKit disconnect, A not found': {
                answers: { breakout: 'notFound' },
                run: (connection) => connection.performFullReconnection(RejoinReasonInfo.Other),
            },
            'LiveKit disconnect, offline': {
                answers: { breakout: 'offline', main: 'offline' },
                run: (connection) => connection.performFullReconnection(RejoinReasonInfo.Other),
            },
            'LiveKit disconnect, A and main refused': {
                answers: { breakout: 'refused', main: 'refused' },
                run: (connection) => connection.performFullReconnection(RejoinReasonInfo.Other),
            },
            'LiveKit disconnect, main not found': {
                answers: { main: 'notFound' },
                run: (connection) => connection.performFullReconnection(RejoinReasonInfo.Other),
            },
            'manual Rejoin': {
                answers: {},
                run: (connection) => connection.performFullReconnection(RejoinReasonInfo.Other, { manual: true }),
            },
        };

        const MAIN = undefined;
        const BREAKOUT_A = { breakoutRoomName: ROOM_A };
        const BREAKOUT_B = { breakoutRoomName: ROOM_B };
        const RETURN_TO_MAIN = { returnToMain: true };

        it.each<
            [
                string,
                string,
                TokenTarget[],
                string | null,
                string[],
                'in the room' | 'prejoin' | 'Connection lost' | 'Meeting ended',
            ]
        >([
            ['in main', 'switch to A', [BREAKOUT_A], ROOM_A, [], 'in the room'],
            ['in main', 'switch to A, LiveKit unreachable', [BREAKOUT_A], ROOM_A, [], 'Connection lost'],
            ['in main', 'switch to A, A refused', [BREAKOUT_A], null, [ROOM_A], 'in the room'],
            ['in main', 'switch to A, A not found', [BREAKOUT_A], null, [ROOM_A], 'in the room'],
            ['in main', 'switch to A, offline', [BREAKOUT_A], null, [], 'Connection lost'],
            ['in main', 'LiveKit disconnect', [MAIN], null, [], 'in the room'],
            ['in main', 'LiveKit disconnect, main not found', [MAIN], null, [], 'Meeting ended'],
            ['in breakout A', 'switch to B, B refused', [BREAKOUT_B], ROOM_A, [ROOM_B], 'in the room'],
            ['in breakout A', 'switch to main', [RETURN_TO_MAIN], null, [], 'in the room'],
            ['in breakout A', 'LiveKit disconnect', [BREAKOUT_A], ROOM_A, [], 'in the room'],
            [
                'in breakout A',
                'LiveKit disconnect, LiveKit unreachable once',
                [BREAKOUT_A, BREAKOUT_A],
                ROOM_A,
                [],
                'in the room',
            ],
            [
                'in breakout A',
                'LiveKit disconnect, LiveKit timeout once',
                [BREAKOUT_A, BREAKOUT_A],
                ROOM_A,
                [],
                'in the room',
            ],
            [
                'in breakout A',
                'LiveKit disconnect, meet-core network timeout once',
                [BREAKOUT_A, BREAKOUT_A],
                ROOM_A,
                [],
                'in the room',
            ],
            [
                'in breakout A',
                'LiveKit disconnect, A refused',
                [BREAKOUT_A, RETURN_TO_MAIN],
                null,
                [ROOM_A],
                'in the room',
            ],
            [
                'in breakout A',
                'LiveKit disconnect, A not found',
                [BREAKOUT_A, RETURN_TO_MAIN],
                null,
                [ROOM_A],
                'in the room',
            ],
            [
                'in breakout A',
                'LiveKit disconnect, offline',
                Array(1 + REJOIN_RETRY_DELAYS_MS.length).fill(BREAKOUT_A),
                ROOM_A,
                [],
                'Connection lost',
            ],
            [
                'in breakout A',
                'LiveKit disconnect, A and main refused',
                [BREAKOUT_A, RETURN_TO_MAIN],
                null,
                [ROOM_A],
                'Connection lost',
            ],
            ['connection failed after giving up A', 'manual Rejoin', [RETURN_TO_MAIN], null, [], 'in the room'],
            [
                'connection failed returning from A to a main room with a waiting room',
                'manual Rejoin',
                [RETURN_TO_MAIN],
                null,
                [],
                'in the room',
            ],
        ])(
            '%s, then %s: asks for tokens %j, ends in %s',
            async (stateName, eventName, expectedTargets, expectedRoomName, expectedRoomsLeft, expectedScreen) => {
                const { params, result } = await render(stateName);
                const event = events[eventName];
                answerTokens(event.answers);
                if (event.failsOnce?.liveKitConnect) {
                    params.connectWithStunFallbackToTurnRelay.mockRejectedValueOnce(event.failsOnce.liveKitConnect);
                }
                if (event.failsOnce?.mlsSetup) {
                    params.handleMlsSetup.mockRejectedValueOnce(event.failsOnce.mlsSetup);
                }

                let isSettled = false;
                const running = event.run(result.current).finally(() => {
                    isSettled = true;
                });
                // Not runAllTimers: the health check of the connected room re-arms its timer forever
                while (!isSettled) {
                    await act(() => vi.advanceTimersToNextTimerAsync());
                }
                const outcome = await running;

                expect(mockGetAccessDetails.mock.calls.map(([{ target }]) => target)).toEqual(expectedTargets);
                expect(getCurrentRoomName()).toBe(expectedRoomName);
                expect(
                    mockDispatch.mock.calls
                        .map(([action]) => action)
                        .filter((action) => action?.type === breakoutRoomLeft.type)
                        .map((action) => action.payload)
                ).toEqual(expectedRoomsLeft);
                const isMeetingEnded = mockDispatch.mock.calls.some(
                    ([action]) => action?.type === setUpsellModalType(UpsellModalTypes.MeetingEnded).type
                );
                const isConnectionLost = mockDispatch.mock.calls.some(
                    ([action]) => action?.type === setReconnectionFailed.type && action.payload === true
                );
                const isPrejoin =
                    outcome === 'joined' &&
                    !mockDispatch.mock.calls.some(([action]) => action?.type === roomJoined.type);
                expect({ isMeetingEnded, isConnectionLost, isPrejoin }).toEqual({
                    isMeetingEnded: expectedScreen === 'Meeting ended',
                    isConnectionLost: expectedScreen === 'Connection lost',
                    isPrejoin: expectedScreen === 'prejoin',
                });
                expect(params.meetingLinkNameRef.current).toBe(isMeetingEnded ? '' : 'meeting-abc');
            }
        );

        it('a rejoin that falls back from a breakout room to a main room with a waiting room returns there admitted, without the prejoin', async () => {
            const { params, result } = await render('in breakout A');
            setStoreState({ waitingRoom: true, canManageWaitingRoom: false });
            answerTokens({ breakout: 'refused' });

            await act(() => result.current.performFullReconnection(RejoinReasonInfo.Other));

            expect(params.handleMlsSetup).toHaveBeenLastCalledWith(
                'meeting-abc',
                'tok',
                'pw',
                false,
                'actionable',
                expect.any(Function)
            );
            expect(mockDispatch).toHaveBeenCalledWith(roomJoined());
        });
    });
});
