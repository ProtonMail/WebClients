import { MeetCoreErrorEnum } from '@proton-meet/proton-meet-core';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ConnectionError, Room, RoomEvent } from 'livekit-client';
import type { Mock } from 'vitest';

import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { setJoiningInProgress } from '@proton/meet/store/slices/connectionSlice';
import { setIsHostEndingAtTimeLimit } from '@proton/meet/store/slices/meetAppStateSlice';
import {
    meetingInfoThunk,
    refreshMeetingInfoThunk,
    selectMeetingInfoModel,
} from '@proton/meet/store/slices/meetingInfoModel';
import { setJoinError } from '@proton/meet/store/slices/uiStateSlice';
import type { ConnectionPath } from '@proton/meet/telemetry/events';
import { TelemetryMeetConnectionEvents, sendMeetConnectionEvent } from '@proton/meet/telemetry/meetTelemetry';
import { getMeetingLink } from '@proton/meet/utils/getMeetingLink';
import { CacheType } from '@proton/redux-utilities/interface';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { createTimeoutError } from '@proton/shared/lib/fetch/ApiError';

import { JOIN_RETRY_DELAYS_MS } from '../../meetingConnection/rejoinAttempts';
import { sendMeetingLeft, trackCallJoined, trackRejoinRun } from '../../telemetry/meetingLeft';
import { markAccessTokenError } from '../../utils/accessTokenError';
import { MEET_CORE_STALL_TIMEOUT_MS, MeetCoreStalledError } from '../../wasm/meetCoreStallRecovery';
import { useMeetingAuthentication } from '../srp/useMeetingAuthentication';
import { useJoinFlow } from './useJoinFlow';

const mocks = vi.hoisted(() => ({
    room: undefined as unknown as Room,
    historyPush: vi.fn(),
    createInstantMeeting: vi.fn(),
    beginWaitingRoomJoin: vi.fn(),
    useWaitingRoom: vi.fn(),
    notifyError: vi.fn(),
    getSessionKey: vi.fn(),
    enabledFlags: new Set<string>(),
    isWebRtcSupported: vi.fn(() => true),
    meetCoreClient: {
        whenReady: vi.fn(),
        logStartToJoinRoom: vi.fn(),
        logJoinedRoomFailed: vi.fn(),
        leaveMeeting: vi.fn(),
        prepareMlsSessionForWaitingRoom: vi.fn(),
        refreshWaitingRoomGuestSessionForJoinRequest: vi.fn(),
        restart: vi.fn(),
    },
}));

vi.mock('react-router-dom', () => ({ useHistory: () => ({ push: mocks.historyPush }), useLocation: () => ({}) }));
vi.mock('@livekit/components-react', () => ({ useRoomContext: () => mocks.room }));
vi.mock('@proton/components/hooks/useAuthentication', () => ({
    default: () => ({ hasSession: () => false, getUID: () => undefined }),
}));
vi.mock('@proton/meet/hooks/useCreateInstantMeeting', () => ({
    useCreateInstantMeeting: () => mocks.createInstantMeeting,
}));
vi.mock('@proton/meet/store/hooks', () => ({ useMeetDispatch: vi.fn(), useMeetSelector: vi.fn() }));
vi.mock('@proton/meet/store/slices/meetingInfoModel', () => ({
    meetingInfoThunk: vi.fn((options) => ({ type: 'meetingInfoThunk', options })),
    refreshMeetingInfoThunk: vi.fn((options) => ({ type: 'refreshMeetingInfoThunk', options })),
    selectMeetingInfoModel: vi.fn(),
}));
vi.mock('../../utils/isWebRtcSupported', () => ({ isWebRtcSupported: mocks.isWebRtcSupported }));
vi.mock('@proton/meet/utils/cryptoUtils', () => ({
    deriveEncryptionKeyFromSessionKey: async () => ({}),
    encryptDisplayNameWithKey: async () => 'encrypted-name',
}));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: (name: string) => mocks.enabledFlags.has(name) }));
vi.mock('../../contexts/MeetCoreClientContext', () => ({ useMeetCoreClient: () => mocks.meetCoreClient }));
vi.mock('../srp/useMeetingAuthentication', () => ({ useMeetingAuthentication: vi.fn() }));
vi.mock('../useNotifyError', () => ({ useNotifyError: () => mocks.notifyError }));
vi.mock('./useSessionKey', () => ({
    useSessionKey: () => ({ getSessionKey: mocks.getSessionKey, getSessionKeyBase64: vi.fn() }),
}));
vi.mock('./waitingRoom/useWaitingRoom', () => ({ useWaitingRoom: mocks.useWaitingRoom }));
vi.mock('../../telemetry/joinPerformance', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    trackJoinSucceeded: vi.fn(),
}));
vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    sendMeetConnectionEvent: vi.fn(),
}));

const useMeetDispatchMock = useMeetDispatch as unknown as Mock;
const useMeetSelectorMock = useMeetSelector as unknown as Mock;
const useMeetingAuthenticationMock = useMeetingAuthentication as unknown as Mock;

const meetingInfo = { WaitingRoom: 1, ManageWaitingRoom: 0 };
const handshakeInfo = { SRPSession: 'srp-session' };

const mockInitHandshake = vi.fn();
const mockRefresh = vi.fn();
const mockMeetingInfo = vi.fn();
const mockConnectWithMls = vi.fn();
const mockGetAccessDetails = vi.fn();
const dispatch = vi.fn();

const createParams = (connectionPath: ConnectionPath, leave: Mock | null): any => ({
    urlMeetingLinkName: 'meeting-abc',
    urlMeetingPassword: 'pw',
    isInstantJoin: false,
    setDisplayName: vi.fn(),
    connectWithMls: mockConnectWithMls,
    websocketUrlRef: { current: null },
    decryptionKeyRef: { current: null },
    accessTokenRef: { current: null },
    meetingLinkRef: { current: null },
    meetingLinkNameRef: { current: '' },
    joinedRoomLoggedRef: { current: false },
    isUsingTurnRelay: false,
    reportMeetError: vi.fn(),
    displayName: 'Alice',
    cleanupMlsState: vi.fn(),
    disallowHealthCheck: vi.fn(),
    leave,
    joinTelemetryDimensions: { joinSource: 'link', meetingType: 'scheduled' },
    connectionPath,
});

const renderJoinFlow = (
    prejoinMeetingLinkName?: string,
    connectionPath: ConnectionPath = 'legacy',
    leave: Mock | null = null
) => {
    useMeetSelectorMock.mockImplementation((selector) => {
        if (selector === selectMeetingInfoModel) {
            return { value: prejoinMeetingLinkName ? { meetingLinkName: prejoinMeetingLinkName } : undefined };
        }
        return {};
    });
    const params = createParams(connectionPath, leave);
    return { ...renderHook(() => useJoinFlow(params)), params };
};

const guestSentToWaitingRoom = { handled: true };

const apiError = (status: number, code: number, serverMessage = 'error') =>
    Object.assign(new Error('api error'), { status, data: { Code: code, Error: serverMessage } });

const spendJoinRetries = async <T,>(join: () => Promise<T>) => {
    vi.useFakeTimers();
    try {
        let joined: T | undefined;
        await act(async () => {
            const joining = join();
            await vi.runAllTimersAsync();
            joined = await joining;
        });
        return joined;
    } finally {
        vi.useRealTimers();
    }
};

const expectOneJoinFinished = (dimensions: { isAfterAdmission: boolean; outcome: string; errorKind: string }) => {
    expect(sendMeetConnectionEvent).toHaveBeenCalledTimes(1);
    expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
        TelemetryMeetConnectionEvents.join_finished,
        { joinSource: 'link', connectionPath: 'legacy', ...dimensions },
        { durationMs: expect.any(Number) }
    );
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    mocks.room = new Room();
    mocks.beginWaitingRoomJoin.mockResolvedValue(guestSentToWaitingRoom);
    mockInitHandshake.mockResolvedValue(handshakeInfo);
    mockRefresh.mockResolvedValue({ meetingInfo });
    mockMeetingInfo.mockResolvedValue({ meetingInfo });
    mocks.useWaitingRoom.mockReturnValue({ beginJoin: mocks.beginWaitingRoomJoin, providerProps: {} });
    mocks.enabledFlags.clear();
    mocks.isWebRtcSupported.mockReturnValue(true);
    mocks.getSessionKey.mockResolvedValue(undefined);
    mocks.meetCoreClient.whenReady.mockResolvedValue(undefined);
    mocks.meetCoreClient.logStartToJoinRoom.mockResolvedValue(undefined);
    mocks.meetCoreClient.logJoinedRoomFailed.mockResolvedValue(undefined);
    mocks.meetCoreClient.leaveMeeting.mockResolvedValue(undefined);
    vi.spyOn(mocks.room, 'disconnect').mockResolvedValue(undefined);
    mockGetAccessDetails.mockResolvedValue({ accessToken: 'access-token', websocketUrl: 'wss://example.test' });
    useMeetingAuthenticationMock.mockReturnValue({
        initHandshake: mockInitHandshake,
        getAccessDetails: mockGetAccessDetails,
    });
    dispatch.mockImplementation((action: { type: string }) => {
        if (action.type === 'refreshMeetingInfoThunk') {
            return mockRefresh();
        }
        if (action.type === 'meetingInfoThunk') {
            return mockMeetingInfo();
        }
        return action;
    });
    useMeetDispatchMock.mockReturnValue(dispatch);
});

afterEach(() => {
    sendMeetingLeft('user');
});

describe('useJoinFlow joinMeeting meeting session', () => {
    it('reuses the session the prejoin opened for the same meeting, without a new handshake', async () => {
        const { result } = renderJoinFlow('meeting-abc');

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(refreshMeetingInfoThunk).toHaveBeenCalledWith({
            meetingLinkName: 'meeting-abc',
            meetingPassword: 'pw',
            silence: true,
        });
        expect(mockInitHandshake).not.toHaveBeenCalled();
        expect(meetingInfoThunk).not.toHaveBeenCalled();
    });

    it.each([
        ['the meeting grant is gone', apiError(422, API_CUSTOM_ERROR_CODES.PERMISSION_DENIED)],
        ['the session is no longer valid', apiError(401, 401)],
    ])('runs a fresh handshake when %s', async (_, error) => {
        mockRefresh.mockRejectedValue(error);
        const { result } = renderJoinFlow('meeting-abc');

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(mockInitHandshake).toHaveBeenCalledWith('meeting-abc');
        expect(meetingInfoThunk).toHaveBeenCalledWith(
            expect.objectContaining({ meetingLinkName: 'meeting-abc', handshakeInfo, cache: CacheType.None })
        );
    });

    it('does not run a new handshake when reading the meeting fails for another reason', async () => {
        mockRefresh.mockRejectedValue(apiError(400, 2501));
        const { result } = renderJoinFlow('meeting-abc');

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(mockInitHandshake).not.toHaveBeenCalled();
        expect(meetingInfoThunk).not.toHaveBeenCalled();
    });

    it('runs the handshake when the prejoin has not loaded this meeting', async () => {
        const { result } = renderJoinFlow('another-meeting');

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(refreshMeetingInfoThunk).not.toHaveBeenCalled();
        expect(mockInitHandshake).toHaveBeenCalledWith('meeting-abc');
        expect(meetingInfoThunk).toHaveBeenCalledWith(
            expect.objectContaining({ handshakeInfo, cache: CacheType.None })
        );
    });

    it('asks the API layer not to notify any error of reading the meeting for the join', async () => {
        const { result } = renderJoinFlow('another-meeting');

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(meetingInfoThunk).toHaveBeenCalledWith(expect.objectContaining({ silence: true }));
    });

    it('asks the API layer not to notify any error of reading the instant meeting it starts', async () => {
        mocks.createInstantMeeting.mockResolvedValue({ meetingLinkName: 'instant-abc', passwordBase: 'instant-pw' });
        mockConnectWithMls.mockResolvedValue({});
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinInstantMeeting('Alice');
        });

        expect(meetingInfoThunk).toHaveBeenCalledWith(
            expect.objectContaining({ meetingLinkName: 'instant-abc', silence: true })
        );
    });

    it('clears a host time-limit ending left from the previous meeting', async () => {
        const { result } = renderJoinFlow('meeting-abc');

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setIsHostEndingAtTimeLimit(false));
    });
});

describe('useJoinFlow with a meet-core call that never settles', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        mocks.meetCoreClient.logStartToJoinRoom.mockReturnValue(new Promise(() => {}));
        mocks.meetCoreClient.restart.mockResolvedValue(true);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('restarts meet-core and goes on with the join', async () => {
        const { result, params } = renderJoinFlow('meeting-abc');

        void result.current.joinMeeting('Alice');
        await act(() => vi.advanceTimersByTimeAsync(MEET_CORE_STALL_TIMEOUT_MS));

        expect(mocks.meetCoreClient.restart).toHaveBeenCalledTimes(1);
        expect(params.reportMeetError).toHaveBeenCalledWith(
            'Meet core logStartToJoinRoom timed out',
            expect.anything()
        );
        expect(mocks.beginWaitingRoomJoin).toHaveBeenCalledWith('meeting-abc', expect.anything());
    });

    it('shows the connection failure when meet-core cannot be restarted', async () => {
        mocks.meetCoreClient.restart.mockResolvedValue(false);
        const { result } = renderJoinFlow('meeting-abc');

        void result.current.joinMeeting('Alice');
        await act(() => vi.advanceTimersByTimeAsync(MEET_CORE_STALL_TIMEOUT_MS));

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionServiceUnreachable'));
        expect(mocks.beginWaitingRoomJoin).not.toHaveBeenCalled();
    });

    it.each(['joinMeeting', 'joinInstantMeeting'] as const)(
        'sends join_finished as failed with callServiceUnreachable when %s finds meet-core stuck',
        async (join) => {
            mocks.meetCoreClient.restart.mockResolvedValue(false);
            const { result } = renderJoinFlow('meeting-abc');

            void result.current[join]('Alice');
            await act(() => vi.advanceTimersByTimeAsync(MEET_CORE_STALL_TIMEOUT_MS));

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'failed', errorKind: 'callServiceUnreachable' });
        }
    );
});

describe('useJoinFlow joining a locked meeting', () => {
    it('shows only that the meeting is locked, with the token request asked not to notify any error', async () => {
        mocks.beginWaitingRoomJoin.mockResolvedValue({ handled: false, isWaitingRoomHostJoin: false });
        const { result } = renderJoinFlow('meeting-abc');
        mockGetAccessDetails.mockRejectedValue(apiError(422, 2502));

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(mockGetAccessDetails).toHaveBeenCalledWith(
            expect.objectContaining({ meetingLinkName: 'meeting-abc', silence: true })
        );
        expect(mockConnectWithMls).not.toHaveBeenCalled();
        expect(dispatch).toHaveBeenCalledWith(setJoinError('meetingLocked'));
        expect(mocks.notifyError).not.toHaveBeenCalled();
    });

    it('shows that the meeting is locked when the token refuses the join after admission', async () => {
        mockGetAccessDetails.mockRejectedValue(apiError(422, 2502));
        renderJoinFlow();

        await act(async () => {
            await mocks.useWaitingRoom.mock.lastCall![0].joinAfterAdmission('meeting-abc');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('meetingLocked'));
        expect(mocks.notifyError).not.toHaveBeenCalled();
    });
});

describe('useJoinFlow in a browser without WebRTC', () => {
    it.each(['joinMeeting', 'joinInstantMeeting'] as const)(
        'shows that the browser is not supported and stops %s before connecting',
        async (join) => {
            mocks.isWebRtcSupported.mockReturnValue(false);
            const { result, params } = renderJoinFlow('meeting-abc');

            await act(async () => {
                await expect(result.current[join]('Alice')).rejects.toThrow('Your browser does not support WebRTC');
            });

            expect(dispatch).toHaveBeenCalledWith(setJoinError('webRtcUnsupported'));
            expect(params.connectWithMls).not.toHaveBeenCalled();
            expect(mocks.createInstantMeeting).not.toHaveBeenCalled();
        }
    );
});

describe('useJoinFlow joining a not allowed meeting', () => {
    it('shows that the meeting is not allowed and asks the token request not to notify it as well', async () => {
        mocks.beginWaitingRoomJoin.mockResolvedValue({ handled: false, isWaitingRoomHostJoin: false });
        const { result } = renderJoinFlow('meeting-abc');
        const error = apiError(422, 2011);
        markAccessTokenError(error);
        mockGetAccessDetails.mockRejectedValue(error);

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(mockGetAccessDetails).toHaveBeenCalledWith(
            expect.objectContaining({ meetingLinkName: 'meeting-abc', silence: true })
        );
        expect(dispatch).toHaveBeenCalledWith(setJoinError('meetingNotAllowed'));
    });

    it('shows that the meeting is not allowed when the token refuses the join after admission', async () => {
        const error = apiError(422, 2011);
        markAccessTokenError(error);
        mockGetAccessDetails.mockRejectedValue(error);
        renderJoinFlow();

        await act(async () => {
            await mocks.useWaitingRoom.mock.lastCall![0].joinAfterAdmission('meeting-abc');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('meetingNotAllowed'));
        expect(mocks.notifyError).not.toHaveBeenCalled();
    });

    it('shows that joining failed when another request of the join is not allowed', async () => {
        mocks.beginWaitingRoomJoin.mockResolvedValue({ handled: false, isWaitingRoomHostJoin: false });
        const { result, params } = renderJoinFlow('meeting-abc');
        params.connectWithMls.mockRejectedValue(apiError(422, 2011));

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('joinFailed'));
        expect(dispatch).not.toHaveBeenCalledWith(setJoinError('meetingNotAllowed'));
    });
});

describe('useJoinFlow join failures', () => {
    const mlsSetupError = (coreError: MeetCoreErrorEnum) =>
        Object.assign(new Error('MLS setup failed'), { userNotified: false, coreError });

    beforeEach(() => {
        mocks.beginWaitingRoomJoin.mockResolvedValue({ handled: false, isWaitingRoomHostJoin: false });
    });

    it('stops a failed join before reading the started meeting, and shows that joining failed', async () => {
        mockConnectWithMls.mockRejectedValue(new Error('Group key or epoch is missing'));
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('joinFailed'));
        expect(refreshMeetingInfoThunk).not.toHaveBeenCalled();
    });

    it('keeps the meeting link of a failed join, for when the rejoin completes it in the background', async () => {
        mockConnectWithMls.mockRejectedValue(new Error('Connection timeout after 20000ms'));
        const { result, params } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionServiceUnreachable'));
        expect(params.meetingLinkRef.current).toBe(getMeetingLink('meeting-abc', 'pw'));
    });

    it('asks the connection not to notify MLS errors itself, since the join shows them', async () => {
        mockConnectWithMls.mockRejectedValue(mlsSetupError(MeetCoreErrorEnum.MaxRetriesReached));
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(mockConnectWithMls).toHaveBeenCalledWith(expect.objectContaining({ notifyMlsErrors: 'none' }));
    });

    it('shows that joining failed once meet-core stalled past the join deadline', async () => {
        mockConnectWithMls.mockRejectedValue(new MeetCoreStalledError('joinMeeting', true));
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('joinFailed'));
    });

    it.each([
        {
            failure: 'connecting to LiveKit timed out',
            error: ConnectionError.timeout('signal connection timed out while waiting for the first message'),
            joinError: 'connectionServiceUnreachable',
        },
        {
            failure: 'the meeting runs an older MLS version',
            error: mlsSetupError(MeetCoreErrorEnum.MlsServerVersionNotSupported),
            joinError: 'meetingOutdated',
        },
        {
            failure: 'the device clock is off',
            error: mlsSetupError(MeetCoreErrorEnum.CheckDeviceClock),
            joinError: 'deviceClock',
        },
    ] as const)('shows $joinError when $failure', async ({ error, joinError }) => {
        mockConnectWithMls.mockRejectedValue(error);
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError(joinError));
    });

    it('shows that media is blocked when the peer connection fails after the signal connected', async () => {
        mockConnectWithMls.mockImplementation(async () => {
            mocks.room.emit(RoomEvent.SignalConnected);
            throw ConnectionError.internal('could not establish pc connection');
        });
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionMediaBlocked'));
    });

    it('shows that the browser is offline when it went offline during the join', async () => {
        mockConnectWithMls.mockImplementation(async () => {
            window.dispatchEvent(new Event('offline'));
            throw new Error('Group key or epoch is missing');
        });
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionOffline'));
    });

    it('shows that the browser is offline when reading the meeting for the join fails offline', async () => {
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        mockMeetingInfo.mockRejectedValue(new Error('Failed to fetch'));
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionOffline'));
        expect(mockConnectWithMls).not.toHaveBeenCalled();
    });

    it('shows that Proton Meet cannot be reached when reading the meeting for the join times out', async () => {
        mockMeetingInfo.mockRejectedValue(createTimeoutError({}));
        const { result } = renderJoinFlow();

        await spendJoinRetries(() => result.current.joinMeeting('Alice'));

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionServiceUnreachable'));
        expect(mockConnectWithMls).not.toHaveBeenCalled();
    });

    it('does not carry the connection of a failed join into the next one', async () => {
        mockConnectWithMls.mockImplementationOnce(async () => {
            window.dispatchEvent(new Event('offline'));
            mocks.room.emit(RoomEvent.SignalConnected);
            throw ConnectionError.timeout('signal connection timed out');
        });
        const { result } = renderJoinFlow();
        await act(async () => {
            await result.current.joinMeeting('Alice');
        });
        dispatch.mockClear();

        mockConnectWithMls.mockRejectedValueOnce(ConnectionError.timeout('signal connection timed out'));
        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionServiceUnreachable'));
    });

    it('shows that the browser is offline when starting an instant meeting fails offline', async () => {
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        mocks.createInstantMeeting.mockRejectedValue(new Error('Failed to fetch'));
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinInstantMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionOffline'));
    });

    it('does not report a join that failed offline', async () => {
        mockConnectWithMls.mockImplementation(async () => {
            window.dispatchEvent(new Event('offline'));
            throw new Error('Group key or epoch is missing');
        });
        const { result, params } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionOffline'));
        expect(params.reportMeetError).not.toHaveBeenCalled();
    });

    it.each([
        {
            failure: 'the signal server is unreachable',
            connect: async () => {
                throw ConnectionError.serverUnreachable('could not establish signal connection');
            },
            joinError: 'connectionServiceUnreachable',
        },
        {
            failure: 'the peer connection fails after the signal connected',
            connect: async () => {
                mocks.room.emit(RoomEvent.SignalConnected);
                throw ConnectionError.internal('could not establish pc connection');
            },
            joinError: 'connectionMediaBlocked',
        },
    ] as const)('shows $joinError when starting an instant meeting and $failure', async ({ connect, joinError }) => {
        mocks.createInstantMeeting.mockResolvedValue({ meetingLinkName: 'instant-abc', passwordBase: 'instant-pw' });
        mockConnectWithMls.mockImplementation(connect);
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinInstantMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError(joinError));
        expect(mocks.historyPush).not.toHaveBeenCalled();
    });

    it('shows the wrong password when the meeting info for the join rejects it', async () => {
        mockMeetingInfo.mockRejectedValue(apiError(422, 2026));
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('wrongPassword'));
        expect(mockConnectWithMls).not.toHaveBeenCalled();
    });

    it('stops a failed start of an instant meeting before opening its link, and shows that starting failed', async () => {
        mocks.createInstantMeeting.mockResolvedValue({ meetingLinkName: 'instant-abc', passwordBase: 'instant-pw' });
        mockConnectWithMls.mockRejectedValue(new Error('Group key or epoch is missing'));
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinInstantMeeting('Alice');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('startFailed'));
        expect(refreshMeetingInfoThunk).not.toHaveBeenCalled();
        expect(mocks.historyPush).not.toHaveBeenCalled();
    });

    it('releases the join lock after a failed join', async () => {
        mockConnectWithMls.mockRejectedValue(new Error('Group key or epoch is missing'));
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });
        await act(async () => {
            await result.current.joinMeeting('Alice');
        });

        expect(mockConnectWithMls).toHaveBeenCalledTimes(2);
    });

    it('ignores a second join while the first one is still connecting', async () => {
        mockConnectWithMls.mockReturnValue(new Promise(() => {}));
        const { result } = renderJoinFlow();

        await act(async () => {
            void result.current.joinMeeting('Alice');
            void result.current.joinMeeting('Alice');
        });

        await waitFor(() => expect(mockConnectWithMls).toHaveBeenCalled());
        expect(mockConnectWithMls).toHaveBeenCalledTimes(1);
    });

    it('shows the join failure without waiting for meet-core to log it', async () => {
        mocks.enabledFlags.add('MeetClientMetricsLog');
        mocks.meetCoreClient.logJoinedRoomFailed.mockReturnValue(new Promise(() => {}));
        mockConnectWithMls.mockRejectedValue(new Error('Group key or epoch is missing'));
        const { result } = renderJoinFlow();

        await act(async () => {
            void result.current.joinMeeting('Alice');
        });

        await waitFor(() => expect(mocks.meetCoreClient.logJoinedRoomFailed).toHaveBeenCalled());
        expect(dispatch).toHaveBeenCalledWith(setJoinError('joinFailed'));
    });
});

describe('useJoinFlow retrying a failed join step', () => {
    const accessDetails = { accessToken: 'access-token', websocketUrl: 'wss://example.test' };
    const getWaitingRoomParams = () => mocks.useWaitingRoom.mock.lastCall![0];
    const getJoinErrors = () =>
        dispatch.mock.calls.filter(([action]) => action.type === setJoinError.type).map(([action]) => action);

    beforeEach(() => {
        mocks.beginWaitingRoomJoin.mockResolvedValue({ handled: false, isWaitingRoomHostJoin: false });
        mockConnectWithMls.mockResolvedValue({});
    });

    it('joins on the next attempt when the access token request answers 503', async () => {
        mockGetAccessDetails.mockRejectedValueOnce(apiError(503, 0, '')).mockResolvedValue(accessDetails);
        const { result } = renderJoinFlow();

        await spendJoinRetries(() => result.current.joinMeeting('Alice'));

        expect(mockGetAccessDetails).toHaveBeenCalledTimes(2);
        expect(mockConnectWithMls).toHaveBeenCalledTimes(1);
        expect(mockConnectWithMls).toHaveBeenCalledWith(expect.objectContaining({ accessDetails }));
        expect(getJoinErrors()).toEqual([]);
        expectOneJoinFinished({ isAfterAdmission: false, outcome: 'success', errorKind: 'n/a' });
    });

    it('shows the join error once and never connects when every access token request answers 503', async () => {
        mockGetAccessDetails.mockRejectedValue(apiError(503, 0, ''));
        const { result } = renderJoinFlow();

        await spendJoinRetries(() => result.current.joinMeeting('Alice'));

        expect(mockGetAccessDetails).toHaveBeenCalledTimes(JOIN_RETRY_DELAYS_MS.length + 1);
        expect(mockConnectWithMls).not.toHaveBeenCalled();
        expect(getJoinErrors()).toHaveLength(1);
    });

    it('does not retry connecting, even when the call server is unreachable', async () => {
        mockConnectWithMls.mockRejectedValue(ConnectionError.serverUnreachable('could not establish signal'));
        const { result } = renderJoinFlow();

        await spendJoinRetries(() => result.current.joinMeeting('Alice'));

        expect(mockGetAccessDetails).toHaveBeenCalledTimes(1);
        expect(mockConnectWithMls).toHaveBeenCalledTimes(1);
        expect(getJoinErrors()).toEqual([setJoinError('connectionServiceUnreachable')]);
    });

    it('joins an admitted guest with the access details of their session, without a new token request', async () => {
        mocks.getSessionKey.mockResolvedValue('session-key');
        renderJoinFlow();
        await act(async () => {
            await getWaitingRoomParams().prepareGuestSession('meeting-abc');
        });
        mockGetAccessDetails.mockClear();

        await act(async () => {
            await getWaitingRoomParams().joinAfterAdmission('meeting-abc');
        });

        expect(mockGetAccessDetails).not.toHaveBeenCalled();
        expect(mockConnectWithMls).toHaveBeenCalledWith(expect.objectContaining({ accessDetails }));
    });

    it('ends cancelled with no join error when the person leaves the join page while waiting to retry', async () => {
        mockGetAccessDetails.mockRejectedValueOnce(apiError(503, 0, '')).mockResolvedValue(accessDetails);
        const { result, unmount } = renderJoinFlow();

        vi.useFakeTimers();
        try {
            const joining = result.current.joinMeeting('Alice');
            await act(() => vi.advanceTimersByTimeAsync(JOIN_RETRY_DELAYS_MS[0] / 4));
            expect(mockGetAccessDetails).toHaveBeenCalledTimes(1);
            unmount();
            await vi.runAllTimersAsync();
            await joining;
        } finally {
            vi.useRealTimers();
        }

        expect(mockGetAccessDetails).toHaveBeenCalledTimes(1);
        expect(mockConnectWithMls).not.toHaveBeenCalled();
        expect(getJoinErrors()).toEqual([]);
        expect(mocks.notifyError).not.toHaveBeenCalled();
        expectOneJoinFinished({ isAfterAdmission: false, outcome: 'cancelled', errorKind: 'n/a' });
    });

    it.each([
        ['a 503', apiError(503, 0, '')],
        ['a network error', new Error('Failed to fetch')],
        ['a gateway timeout', apiError(504, 0, '')],
        ['a 500', apiError(500, 0, '')],
    ])('never creates a second instant meeting after %s, as the first may exist', async (_, error) => {
        mocks.createInstantMeeting.mockRejectedValue(error);
        const { result } = renderJoinFlow();

        await spendJoinRetries(() => result.current.joinInstantMeeting('Alice'));

        expect(mocks.createInstantMeeting).toHaveBeenCalledTimes(1);
        expect(getJoinErrors()).toHaveLength(1);
    });

    it('prepares the guest session on the next attempt when its token request answers 503', async () => {
        mocks.getSessionKey.mockResolvedValue('session-key');
        mockGetAccessDetails.mockRejectedValueOnce(apiError(503, 0, '')).mockResolvedValue(accessDetails);
        renderJoinFlow();

        const prepared = await spendJoinRetries(() => getWaitingRoomParams().prepareGuestSession('meeting-abc'));

        expect(prepared).toBe(true);
        expect(mockGetAccessDetails).toHaveBeenCalledTimes(2);
        expect(mocks.meetCoreClient.prepareMlsSessionForWaitingRoom).toHaveBeenCalledTimes(1);
        expect(mocks.notifyError).not.toHaveBeenCalled();
    });

    it('reports the guest session as not prepared when the guest left the join page during its retried preparation', async () => {
        let finishTokenRequest = (_: typeof accessDetails) => {};
        mocks.getSessionKey.mockResolvedValue('session-key');
        mockGetAccessDetails.mockRejectedValueOnce(apiError(503, 0, '')).mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    finishTokenRequest = resolve;
                })
        );
        const { unmount } = renderJoinFlow();

        vi.useFakeTimers();
        let prepared: boolean | undefined;
        try {
            const preparing = getWaitingRoomParams().prepareGuestSession('meeting-abc');
            await act(() => vi.runAllTimersAsync());
            expect(mockGetAccessDetails).toHaveBeenCalledTimes(2);
            unmount();
            finishTokenRequest(accessDetails);
            prepared = await preparing;
        } finally {
            vi.useRealTimers();
        }

        expect(prepared).toBe(false);
        expect(mocks.notifyError).not.toHaveBeenCalled();
    });
});

describe('useJoinFlow waiting room', () => {
    const getWaitingRoomParams = () => mocks.useWaitingRoom.mock.lastCall![0];

    beforeEach(() => {
        mocks.getSessionKey.mockResolvedValue('session-key');
    });

    it('reads the meeting again once admitted, since its expiration time only exists once it started', async () => {
        mockConnectWithMls.mockResolvedValue({});
        renderJoinFlow();

        await act(async () => {
            await getWaitingRoomParams().joinAfterAdmission('meeting-abc');
        });

        expect(refreshMeetingInfoThunk).toHaveBeenCalledWith({ meetingLinkName: 'meeting-abc', meetingPassword: 'pw' });
    });

    it('does not read the meeting again when the join after admission fails', async () => {
        mockConnectWithMls.mockRejectedValue(new Error('Group key or epoch is missing'));
        renderJoinFlow();

        await act(async () => {
            await getWaitingRoomParams().joinAfterAdmission('meeting-abc');
        });

        expect(refreshMeetingInfoThunk).not.toHaveBeenCalled();
    });

    it('notifies a generic failure of the join after admission instead of offering a new join', async () => {
        mockConnectWithMls.mockRejectedValue(new Error('Group key or epoch is missing'));
        renderJoinFlow();

        await act(async () => {
            await getWaitingRoomParams().joinAfterAdmission('meeting-abc');
        });

        expect(mockConnectWithMls).toHaveBeenCalledWith(expect.objectContaining({ notifyMlsErrors: 'actionable' }));
        expect(mocks.notifyError).toHaveBeenCalledWith('Failed to join meeting. Please try again.');
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: setJoinError.type }));
    });

    it('notifies the server message of a request that failed the join after admission', async () => {
        mockConnectWithMls.mockRejectedValue(apiError(422, 2001, 'The meeting is full'));
        renderJoinFlow();

        await act(async () => {
            await getWaitingRoomParams().joinAfterAdmission('meeting-abc');
        });

        expect(mocks.notifyError).toHaveBeenCalledWith('The meeting is full');
        expect(mocks.notifyError).toHaveBeenCalledWith('Failed to join meeting. Please try again.');
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: setJoinError.type }));
    });

    it.each([
        ['servers are unreachable', apiError(503, 0, '')],
        ['the session is gone', apiError(401, 0, '')],
        [
            'the person cancelled the human verification',
            Object.assign(apiError(422, 9001, 'Human verification required'), { cancel: true }),
        ],
    ])(
        'notifies only the generic failure of the join after admission when %s, as the API layer would',
        async (_, error) => {
            mockConnectWithMls.mockRejectedValue(error);
            renderJoinFlow();

            await act(async () => {
                await getWaitingRoomParams().joinAfterAdmission('meeting-abc');
            });

            expect(mocks.notifyError).toHaveBeenCalledTimes(1);
            expect(mocks.notifyError).toHaveBeenCalledWith('Failed to join meeting. Please try again.');
        }
    );

    it('notifies only the generic failure of the guest session when servers are unreachable', async () => {
        mockGetAccessDetails.mockRejectedValue(apiError(503, 0, ''));
        renderJoinFlow();

        await spendJoinRetries(() => getWaitingRoomParams().prepareGuestSession('meeting-abc'));

        expect(mocks.notifyError).toHaveBeenCalledTimes(1);
        expect(mocks.notifyError).toHaveBeenCalledWith('Failed to join meeting. Please try again.');
    });

    it.each(['prepareGuestSession', 'refreshGuestSession'])(
        'asks the API layer not to notify the guest token errors of %s, and notifies their server message',
        async (sessionStep) => {
            mockGetAccessDetails.mockRejectedValue(apiError(422, 2001, 'The meeting is full'));
            renderJoinFlow();

            await act(async () => {
                await getWaitingRoomParams()[sessionStep]('meeting-abc');
            });

            expect(mockGetAccessDetails).toHaveBeenCalledWith(expect.objectContaining({ silence: true }));
            expect(mocks.notifyError).toHaveBeenCalledWith('The meeting is full');
            expect(mocks.notifyError).toHaveBeenCalledWith('Failed to join meeting. Please try again.');
        }
    );

    it('shows only that the browser is offline when the MLS setup of the join after admission fails offline', async () => {
        mockConnectWithMls.mockImplementation(async () => {
            window.dispatchEvent(new Event('offline'));
            throw Object.assign(new Error('MLS setup failed: MaxRetriesReached'), {
                userNotified: false,
                coreError: MeetCoreErrorEnum.MaxRetriesReached,
            });
        });
        renderJoinFlow();

        await act(async () => {
            await getWaitingRoomParams().joinAfterAdmission('meeting-abc');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionOffline'));
        expect(mocks.notifyError).not.toHaveBeenCalled();
    });

    it.each([
        ['a connection timeout', new Error('Connection timeout after 20000ms')],
        ['a LiveKit connection timeout', ConnectionError.timeout('signal connection timed out')],
    ])('shows that the call service is unreachable for %s of the join after admission', async (_, error) => {
        mockConnectWithMls.mockRejectedValue(error);
        renderJoinFlow();

        await act(async () => {
            await getWaitingRoomParams().joinAfterAdmission('meeting-abc');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionServiceUnreachable'));
        expect(mocks.notifyError).not.toHaveBeenCalled();
    });

    it('shows that media is blocked when the join after admission times out after the signal connected', async () => {
        mockConnectWithMls.mockImplementation(async () => {
            mocks.room.emit(RoomEvent.SignalConnected);
            throw new Error('Connection timeout after 20000ms');
        });
        renderJoinFlow();

        await act(async () => {
            await getWaitingRoomParams().joinAfterAdmission('meeting-abc');
        });

        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionMediaBlocked'));
        expect(mocks.notifyError).not.toHaveBeenCalled();
    });

    it.each(['prepareGuestSession', 'refreshGuestSession'])(
        'shows the wrong password when %s is rejected for it',
        async (sessionStep) => {
            mockGetAccessDetails.mockRejectedValue(apiError(422, 2026));
            renderJoinFlow();

            let succeeded: boolean | undefined;
            await act(async () => {
                succeeded = await getWaitingRoomParams()[sessionStep]('meeting-abc');
            });

            expect(succeeded).toBe(false);
            expect(dispatch).toHaveBeenCalledWith(setJoinError('wrongPassword'));
            expect(mocks.notifyError).not.toHaveBeenCalled();
        }
    );

    it('shows that the browser is offline when preparing the guest session fails offline', async () => {
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        mocks.meetCoreClient.prepareMlsSessionForWaitingRoom.mockRejectedValue(new Error('Failed to fetch'));
        renderJoinFlow();

        let succeeded: boolean | undefined;
        await act(async () => {
            succeeded = await getWaitingRoomParams().prepareGuestSession('meeting-abc');
        });

        expect(succeeded).toBe(false);
        expect(dispatch).toHaveBeenCalledWith(setJoinError('connectionOffline'));
        expect(mocks.notifyError).not.toHaveBeenCalled();
    });

    it.each([
        [true, 1],
        [false, 0],
    ])(
        'reports a failed guest session preparation only when the browser is online (online: %s)',
        async (onLine, reports) => {
            vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(onLine);
            mocks.meetCoreClient.prepareMlsSessionForWaitingRoom.mockRejectedValue(new Error('Failed to fetch'));
            const { params } = renderJoinFlow();

            await act(async () => {
                await getWaitingRoomParams().prepareGuestSession('meeting-abc');
            });

            expect(params.reportMeetError).toHaveBeenCalledTimes(reports);
        }
    );
});

describe('useJoinFlow joinInstantMeeting', () => {
    it('does not create the meeting when meet-core failed to initialize, and unblocks the join', async () => {
        const error = new Error('init failed');
        mocks.meetCoreClient.whenReady.mockRejectedValue(error);
        const { result, params } = renderJoinFlow();

        await act(async () => {
            await result.current.joinInstantMeeting('Alice');
        });

        expect(mocks.createInstantMeeting).not.toHaveBeenCalled();
        expect(mocks.meetCoreClient.logStartToJoinRoom).not.toHaveBeenCalled();
        expect(params.reportMeetError).not.toHaveBeenCalled();
        expect(dispatch).toHaveBeenCalledWith(setJoiningInProgress(false));
        expect(dispatch).toHaveBeenCalledWith(setJoinError('startFailed'));

        await act(async () => {
            await result.current.joinInstantMeeting('Alice');
        });
        expect(mocks.meetCoreClient.whenReady).toHaveBeenCalledTimes(2);
    });

    it('creates the meeting once meet-core is ready', async () => {
        mocks.createInstantMeeting.mockRejectedValue(new Error('create failed'));
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinInstantMeeting('Alice');
        });

        expect(mocks.createInstantMeeting).toHaveBeenCalledTimes(1);
        expect(mocks.meetCoreClient.whenReady.mock.invocationCallOrder[0]).toBeLessThan(
            mocks.createInstantMeeting.mock.invocationCallOrder[0]
        );
    });
});

describe('useJoinFlow leaving the join page while an instant meeting starts', () => {
    const instantMeeting = { meetingLinkName: 'instant-abc', passwordBase: 'instant-pw' };

    const leaveWhilePending = async (step: Mock, settle: (pending: PromiseWithResolvers<unknown>) => void) => {
        const pending = Promise.withResolvers<unknown>();
        step.mockReturnValue(pending.promise);
        const { result, unmount } = renderJoinFlow();

        const starting = result.current.joinInstantMeeting('Alice');
        await waitFor(() => expect(step).toHaveBeenCalled());
        unmount();
        settle(pending);
        await starting;
    };

    beforeEach(() => {
        mocks.createInstantMeeting.mockResolvedValue(instantMeeting);
        mockConnectWithMls.mockResolvedValue({});
    });

    it('does not create the meeting when the host left while meet-core got ready', async () => {
        await leaveWhilePending(mocks.meetCoreClient.whenReady, ({ resolve }) => resolve(undefined));

        expect(mocks.createInstantMeeting).not.toHaveBeenCalled();
        expect(mocks.historyPush).not.toHaveBeenCalled();
    });

    it('does not join the meeting when the host left while it was created', async () => {
        await leaveWhilePending(mocks.createInstantMeeting, ({ resolve }) => resolve(instantMeeting));

        expect(mockConnectWithMls).not.toHaveBeenCalled();
        expect(mocks.historyPush).not.toHaveBeenCalled();
    });

    it('leaves the meeting when the host left while connecting to it', async () => {
        await leaveWhilePending(mockConnectWithMls, ({ resolve }) => resolve({}));

        expect(mocks.room.disconnect).toHaveBeenCalled();
        expect(mocks.meetCoreClient.leaveMeeting).toHaveBeenCalled();
        expect(mocks.historyPush).not.toHaveBeenCalled();
    });

    it('leaves through the meeting connection when it owns the call and the host left while connecting', async () => {
        const leave = vi.fn().mockResolvedValue(undefined);
        const connecting = Promise.withResolvers<unknown>();
        mockConnectWithMls.mockReturnValue(connecting.promise);
        const { result, unmount } = renderJoinFlow(undefined, 'class', leave);

        const starting = result.current.joinInstantMeeting('Alice');
        await waitFor(() => expect(mockConnectWithMls).toHaveBeenCalled());
        unmount();
        connecting.resolve({});
        await starting;

        expect(leave).toHaveBeenCalledTimes(1);
        expect(leave).toHaveBeenCalledWith({ reason: 'leftJoinPage' });
        expect(mocks.room.disconnect).not.toHaveBeenCalled();
        expect(mocks.meetCoreClient.leaveMeeting).not.toHaveBeenCalled();
        expect(mocks.historyPush).not.toHaveBeenCalled();
    });

    it('shows no error when connecting fails after the host left', async () => {
        await leaveWhilePending(mockConnectWithMls, ({ reject }) => reject(new Error('connect failed')));

        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: setJoinError.type }));
        expect(mocks.notifyError).not.toHaveBeenCalled();
    });
});

const instantMeeting = { meetingLinkName: 'instant-abc', passwordBase: 'instant-pw' };
const joinAfterAdmission = () => mocks.useWaitingRoom.mock.lastCall![0].joinAfterAdmission('meeting-abc');

const leaveWhilePending = async (
    step: Mock,
    settle: (pending: PromiseWithResolvers<unknown>) => void,
    join: (result: { current: ReturnType<typeof useJoinFlow> }) => Promise<void>
) => {
    const pending = Promise.withResolvers<unknown>();
    step.mockReturnValue(pending.promise);
    const { result, unmount } = renderJoinFlow();

    const joining = join(result);
    await waitFor(() => expect(step).toHaveBeenCalled());
    unmount();
    settle(pending);
    await joining;
};

const mockSuccessfulJoins = () => {
    mocks.beginWaitingRoomJoin.mockResolvedValue({ handled: false, isWaitingRoomHostJoin: false });
    mocks.createInstantMeeting.mockResolvedValue(instantMeeting);
    mockConnectWithMls.mockResolvedValue({});
};

describe('useJoinFlow join_finished telemetry', () => {
    beforeEach(mockSuccessfulJoins);

    describe('for joinMeeting', () => {
        it('sends success once the person joined', async () => {
            const { result } = renderJoinFlow();

            await act(async () => {
                await result.current.joinMeeting('Alice');
            });

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'success', errorKind: 'n/a' });
        });

        it('sends the connection path the call was mounted with', async () => {
            const { result } = renderJoinFlow(undefined, 'class');

            await act(async () => {
                await result.current.joinMeeting('Alice');
            });

            expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                TelemetryMeetConnectionEvents.join_finished,
                expect.objectContaining({ connectionPath: 'class' }),
                { durationMs: expect.any(Number) }
            );
        });

        it('sends failed with the kind of the error when reading the meeting fails', async () => {
            mockMeetingInfo.mockRejectedValue(apiError(422, 2026));
            const { result } = renderJoinFlow();

            await act(async () => {
                await result.current.joinMeeting('Alice');
            });

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'failed', errorKind: 'wrongPassword' });
        });

        it('sends failed with the kind of the error when connecting fails', async () => {
            mockConnectWithMls.mockRejectedValue(apiError(422, 2502));
            const { result } = renderJoinFlow();

            await act(async () => {
                await result.current.joinMeeting('Alice');
            });

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'failed', errorKind: 'meetingLocked' });
        });

        it('sends waiting_room when the guest is sent to the waiting room', async () => {
            mocks.beginWaitingRoomJoin.mockResolvedValue(guestSentToWaitingRoom);
            const { result } = renderJoinFlow();

            await act(async () => {
                await result.current.joinMeeting('Alice');
            });

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'waiting_room', errorKind: 'n/a' });
        });

        it.each([
            ['connected', ({ resolve }: PromiseWithResolvers<unknown>) => resolve({})],
            ['failed to connect', ({ reject }: PromiseWithResolvers<unknown>) => reject(new Error('connect failed'))],
        ])('sends cancelled when the person left the join page and the connection then %s', async (_, settle) => {
            await leaveWhilePending(mockConnectWithMls, settle, (result) => result.current.joinMeeting('Alice'));

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'cancelled', errorKind: 'n/a' });
        });

        it('sends nothing for a second join while the first one is still connecting', async () => {
            const connecting = Promise.withResolvers<unknown>();
            mockConnectWithMls.mockReturnValue(connecting.promise);
            const { result } = renderJoinFlow();

            await act(async () => {
                const first = result.current.joinMeeting('Alice');
                await result.current.joinMeeting('Alice');
                connecting.resolve({});
                await first;
            });

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'success', errorKind: 'n/a' });
        });
    });

    describe('for joinInstantMeeting', () => {
        it('sends success once the host joined the meeting it started', async () => {
            const { result } = renderJoinFlow();

            await act(async () => {
                await result.current.joinInstantMeeting('Alice');
            });

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'success', errorKind: 'n/a' });
        });

        it('sends failed with unknown when meet-core failed to initialize', async () => {
            mocks.meetCoreClient.whenReady.mockRejectedValue(new Error('init failed'));
            const { result } = renderJoinFlow();

            await act(async () => {
                await result.current.joinInstantMeeting('Alice');
            });

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'failed', errorKind: 'unknown' });
        });

        it('sends failed with the kind of the error when creating the meeting fails', async () => {
            vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
            mocks.createInstantMeeting.mockRejectedValue(new Error('Failed to fetch'));
            const { result } = renderJoinFlow();

            await act(async () => {
                await result.current.joinInstantMeeting('Alice');
            });

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'failed', errorKind: 'offline' });
        });

        it('sends failed with the kind of the error when connecting fails', async () => {
            mockConnectWithMls.mockRejectedValue(ConnectionError.serverUnreachable('could not establish signal'));
            const { result } = renderJoinFlow();

            await act(async () => {
                await result.current.joinInstantMeeting('Alice');
            });

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'failed', errorKind: 'callServiceUnreachable' });
        });

        it.each([
            ['meet-core got ready', mocks.meetCoreClient.whenReady, undefined],
            ['the meeting was created', mocks.createInstantMeeting, instantMeeting],
            ['connecting to the meeting', mockConnectWithMls, {}],
        ])('sends cancelled when the host left while %s', async (_, step, value) => {
            await leaveWhilePending(
                step,
                ({ resolve }) => resolve(value),
                (result) => result.current.joinInstantMeeting('Alice')
            );

            expectOneJoinFinished({ isAfterAdmission: false, outcome: 'cancelled', errorKind: 'n/a' });
        });

        it('sends success when the host left once joined, while the meeting was read again', async () => {
            await leaveWhilePending(
                mockRefresh,
                ({ resolve }) => resolve({ meetingInfo }),
                (result) => result.current.joinInstantMeeting('Alice')
            );

            expect(mocks.room.disconnect).toHaveBeenCalled();
            expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                TelemetryMeetConnectionEvents.join_finished,
                {
                    joinSource: 'link',
                    connectionPath: 'legacy',
                    isAfterAdmission: false,
                    outcome: 'success',
                    errorKind: 'n/a',
                },
                { durationMs: expect.any(Number) }
            );
        });
    });

    describe('for joinAfterAdmission', () => {
        it('sends success with isAfterAdmission once the admitted guest joined', async () => {
            renderJoinFlow();

            await act(async () => {
                await joinAfterAdmission();
            });

            expectOneJoinFinished({ isAfterAdmission: true, outcome: 'success', errorKind: 'n/a' });
        });

        it('sends failed with the kind of the error and isAfterAdmission when connecting fails', async () => {
            mockConnectWithMls.mockRejectedValue(apiError(422, 2502));
            renderJoinFlow();

            await act(async () => {
                await joinAfterAdmission();
            });

            expectOneJoinFinished({ isAfterAdmission: true, outcome: 'failed', errorKind: 'meetingLocked' });
        });

        it('sends cancelled with isAfterAdmission when the guest left the join page while connecting', async () => {
            await leaveWhilePending(mockConnectWithMls, ({ resolve }) => resolve({}), joinAfterAdmission);

            expectOneJoinFinished({ isAfterAdmission: true, outcome: 'cancelled', errorKind: 'n/a' });
        });
    });
});

describe('useJoinFlow meeting_left', () => {
    const getMeetingLeftReasons = () =>
        vi
            .mocked(sendMeetConnectionEvent)
            .mock.calls.filter(([event]) => event === TelemetryMeetConnectionEvents.meeting_left)
            .map(([, dimensions]) => (dimensions as { leaveReason: string }).leaveReason);

    beforeEach(mockSuccessfulJoins);

    afterEach(() => {
        vi.useRealTimers();
    });

    it.each([
        ['joinMeeting', (result: { current: ReturnType<typeof useJoinFlow> }) => result.current.joinMeeting('Alice')],
        [
            'joinInstantMeeting',
            (result: { current: ReturnType<typeof useJoinFlow> }) => result.current.joinInstantMeeting('Alice'),
        ],
        ['joinAfterAdmission', () => joinAfterAdmission()],
    ])('starts the call once %s joined', async (_name, join) => {
        const { result } = renderJoinFlow();

        await act(async () => {
            await join(result);
        });
        sendMeetingLeft('user');

        expect(getMeetingLeftReasons()).toEqual(['user']);
    });

    it('starts the call with the connection path the call was mounted with', async () => {
        const { result } = renderJoinFlow(undefined, 'class');

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });
        sendMeetingLeft('user');

        expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
            TelemetryMeetConnectionEvents.meeting_left,
            expect.objectContaining({ connectionPath: 'class' }),
            expect.any(Object)
        );
    });

    it('does not start a call when the join fails', async () => {
        mockConnectWithMls.mockRejectedValue(apiError(422, 2502));
        const { result } = renderJoinFlow();

        await act(async () => {
            await result.current.joinMeeting('Alice');
        });
        sendMeetingLeft('user');

        expect(getMeetingLeftReasons()).toEqual([]);
    });

    it('is sent as user when the host left the join page once joined, while the meeting was read again', async () => {
        await leaveWhilePending(
            mockRefresh,
            ({ resolve }) => resolve({ meetingInfo }),
            (result) => result.current.joinInstantMeeting('Alice')
        );

        expect(getMeetingLeftReasons()).toEqual(['user']);
    });

    it('is sent as user once when the join page goes away during a call, and the next call starts fresh', async () => {
        vi.useFakeTimers({ now: 1_000_000, toFake: ['Date'] });
        const firstJoinPage = renderJoinFlow();
        await act(async () => {
            await firstJoinPage.result.current.joinMeeting('Alice');
        });
        trackRejoinRun();
        vi.setSystemTime(1_000_000 + 60_000);

        firstJoinPage.unmount();

        expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
            TelemetryMeetConnectionEvents.meeting_left,
            { leaveReason: 'user', hadRejoin: true, connectionState: 'reconnecting', connectionPath: 'legacy' },
            { rejoins: 1, durationMs: 60_000 }
        );
        expect(getMeetingLeftReasons()).toEqual(['user']);
        vi.mocked(sendMeetConnectionEvent).mockClear();

        const nextJoinPage = renderJoinFlow();
        await act(async () => {
            await nextJoinPage.result.current.joinMeeting('Alice');
        });
        vi.setSystemTime(1_000_000 + 65_000);
        sendMeetingLeft('removed');

        expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
            TelemetryMeetConnectionEvents.meeting_left,
            { leaveReason: 'removed', hadRejoin: false, connectionState: 'connected', connectionPath: 'legacy' },
            { rejoins: 0, durationMs: 5_000 }
        );
    });

    it('is sent as meeting_ended when a join from the readmission prejoin finds the meeting gone', async () => {
        trackCallJoined('legacy');
        mockMeetingInfo.mockRejectedValue(apiError(422, 2501, 'Meeting does not exist'));
        const joinPage = renderJoinFlow();

        await act(async () => {
            await joinPage.result.current.joinMeeting('Alice');
        });
        expect(mocks.historyPush).toHaveBeenCalledWith('/dashboard');
        joinPage.unmount();

        expect(getMeetingLeftReasons()).toEqual(['meeting_ended']);
    });
});
