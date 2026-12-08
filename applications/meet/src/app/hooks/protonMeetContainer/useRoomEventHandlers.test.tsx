import { useHistory } from 'react-router-dom';

import { useRoomContext } from '@livekit/components-react';
import { RejoinReasonInfo } from '@proton-meet/proton-meet-core';
import { act, renderHook } from '@testing-library/react';
import { ConnectionState, DisconnectReason, RoomEvent } from 'livekit-client';
import type { Mock } from 'vitest';

import { useApi } from '@proton/app-context/useApi';
import { requestMeetingInfo } from '@proton/meet/api/meetSrpRequests';
import { useMeetDispatch, useMeetStore } from '@proton/meet/store/hooks';
import { setIsReconnecting, setJoinedRoom } from '@proton/meet/store/slices/connectionSlice';
import {
    setMeetingEndedReason,
    setPreviousMeeting,
    setUpsellModalType,
} from '@proton/meet/store/slices/meetAppStateSlice';
import { TelemetryMeetConnectionEvents, sendMeetConnectionEvent } from '@proton/meet/telemetry/meetTelemetry';
import { MeetingEndedReasons, UpsellModalTypes } from '@proton/meet/types/types';
import { SECOND } from '@proton/shared/lib/constants';
import { ApiError } from '@proton/shared/lib/fetch/ApiError';
import { useFlag } from '@proton/unleash/useFlag';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { sendMeetingLeft, trackCallJoined, trackRejoinRun } from '../../telemetry/meetingLeft';
import { LIVEKIT_RECONNECT_STALL_TIMEOUT_MS, ROOM_DELETED_TOPIC, useRoomEventHandlers } from './useRoomEventHandlers';

vi.mock('@livekit/components-react', () => ({ useRoomContext: vi.fn() }));
vi.mock('react-router-dom', () => ({ useHistory: vi.fn() }));
vi.mock('@proton/meet/store/hooks', () => ({ useMeetDispatch: vi.fn(), useMeetStore: vi.fn() }));
vi.mock('../../contexts/MeetCoreClientContext', () => ({ useMeetCoreClient: vi.fn() }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: vi.fn() }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: vi.fn() }));
vi.mock('@proton/meet/api/meetSrpRequests', () => ({ requestMeetingInfo: vi.fn() }));
vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    sendMeetConnectionEvent: vi.fn(),
}));

const useRoomContextMock = useRoomContext as unknown as Mock;
const useHistoryMock = useHistory as unknown as Mock;
const useMeetDispatchMock = useMeetDispatch as unknown as Mock;
const useMeetStoreMock = useMeetStore as unknown as Mock;
const useMeetCoreClientMock = useMeetCoreClient as unknown as Mock;
const useFlagMock = useFlag as unknown as Mock;
const useApiMock = useApi as unknown as Mock;
const requestMeetingInfoMock = requestMeetingInfo as unknown as Mock;

const mockApi = vi.fn();
const mockRoom = { on: vi.fn(), off: vi.fn(), disconnect: vi.fn() };
const mockHistory = { push: vi.fn() };
const defaultMockState = {
    participants: { localParticipantIdentity: 'host', participantsMap: { host: { IsHost: true } } },
    meetingInfoModel: { value: { meetingName: 'Design Weekly' } },
};
let mockState: Record<string, unknown> = defaultMockState;
const getMockState = () => mockState;
const mockDispatch: Mock = vi.fn((action) =>
    typeof action === 'function' ? action(mockDispatch, getMockState, undefined) : action
);
const mockStore = { getState: getMockState };
const mockMeetCoreClient = { leaveMeeting: vi.fn().mockResolvedValue(undefined) };

const createParams = (overrides: Record<string, any> = {}) => ({
    joinedRoom: true,
    disallowHealthCheck: vi.fn(),
    cleanupMlsState: vi.fn(),
    stopPiP: vi.fn().mockResolvedValue(undefined),
    joinedRoomLoggedRef: { current: true },
    instantMeetingRef: { current: true },
    mlsSetupDone: { current: true },
    isReconnecting: () => false,
    isExpiringRef: { current: false },
    meetingLinkRef: { current: 'https://meet/link' },
    meetingLinkNameRef: { current: 'meeting-abc' },
    triggerFullReconnectionRef: { current: vi.fn() },
    cancelReconnection: vi.fn(),
    reportMeetError: vi.fn(),
    ...overrides,
});

const getHandler = (event: RoomEvent): ((...args: any[]) => void) => {
    const call = mockRoom.on.mock.calls.find(([registeredEvent]) => registeredEvent === event);
    return call?.[1];
};

const getMeetingLeftReasons = () =>
    vi
        .mocked(sendMeetConnectionEvent)
        .mock.calls.filter(([event]) => event === TelemetryMeetConnectionEvents.meeting_left)
        .map(([, dimensions]) => (dimensions as { leaveReason: string }).leaveReason);

describe('useRoomEventHandlers', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockState = defaultMockState;
        useRoomContextMock.mockReturnValue(mockRoom);
        useHistoryMock.mockReturnValue(mockHistory);
        useMeetDispatchMock.mockReturnValue(mockDispatch);
        useMeetStoreMock.mockReturnValue(mockStore);
        useMeetCoreClientMock.mockReturnValue(mockMeetCoreClient);
        useFlagMock.mockReturnValue(false);
        useApiMock.mockReturnValue(mockApi);
        mockRoom.disconnect.mockResolvedValue(undefined);
    });

    afterEach(() => {
        sendMeetingLeft('user');
    });

    it('does not register listeners while not joined', () => {
        renderHook(() => useRoomEventHandlers(createParams({ joinedRoom: false })));

        expect(mockRoom.on).not.toHaveBeenCalled();
    });

    it('registers listeners while joined and removes them on cleanup', () => {
        const { unmount } = renderHook(() => useRoomEventHandlers(createParams()));

        expect(mockRoom.on).toHaveBeenCalledWith(RoomEvent.ConnectionStateChanged, expect.any(Function));
        expect(mockRoom.on).toHaveBeenCalledWith(RoomEvent.Disconnected, expect.any(Function));

        unmount();

        expect(mockRoom.off).toHaveBeenCalledWith(RoomEvent.Disconnected, expect.any(Function));
        expect(mockRoom.off).toHaveBeenCalledWith(RoomEvent.ConnectionStateChanged, expect.any(Function));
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
        ])('reason %s starts a rejoin that keeps the meeting and reports the reason', (name, reason) => {
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            act(() => getHandler(RoomEvent.Disconnected)(reason));

            expect(mockDispatch).toHaveBeenCalledWith(setIsReconnecting(true));
            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
            expect(params.triggerFullReconnectionRef.current).toHaveBeenCalledTimes(1);
            expect(params.triggerFullReconnectionRef.current).toHaveBeenCalledWith(
                RejoinReasonInfo.WebsocketDisconnected
            );
            expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
            expect(params.cleanupMlsState).not.toHaveBeenCalled();
            expect(params.mlsSetupDone.current).toBe(true);
            expect(params.reportMeetError).toHaveBeenCalledWith('Room disconnected unexpectedly, rejoining', {
                level: 'warning',
                context: { reason: name },
            });
            expect(mockHistory.push).not.toHaveBeenCalled();
        });

        it('STATE_MISMATCH rejoins with its own reason, no report, and leaves the MLS session for the rejoin to close', () => {
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            act(() => getHandler(RoomEvent.Disconnected)(DisconnectReason.STATE_MISMATCH));

            expect(params.triggerFullReconnectionRef.current).toHaveBeenCalledWith(
                RejoinReasonInfo.LivekitStateMismatch
            );
            expect(params.reportMeetError).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
            expect(params.cleanupMlsState).not.toHaveBeenCalled();
            expect(params.mlsSetupDone.current).toBe(true);
        });

        it.each(
            [
                DisconnectReason.ROOM_DELETED,
                DisconnectReason.PARTICIPANT_REMOVED,
                DisconnectReason.DUPLICATE_IDENTITY,
                DisconnectReason.ROOM_CLOSED,
                DisconnectReason.CLIENT_INITIATED,
            ].map((reason) => [DisconnectReason[reason], reason])
        )('%s tears down without rejoining', (_name, reason) => {
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            act(() => getHandler(RoomEvent.Disconnected)(reason));

            expect(params.triggerFullReconnectionRef.current).not.toHaveBeenCalled();
            expect(mockDispatch).not.toHaveBeenCalledWith(setIsReconnecting(true));
            expect(mockDispatch).toHaveBeenCalledWith(setJoinedRoom(false));
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.cleanupMlsState).toHaveBeenCalledTimes(1);
            expect(params.mlsSetupDone.current).toBe(false);
        });

        it('on ROOM_DELETED cleans up, saves the meeting, sets the meeting-ended upsell and navigates to the dashboard', () => {
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            act(() => getHandler(RoomEvent.Disconnected)(DisconnectReason.ROOM_DELETED));

            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.cleanupMlsState).toHaveBeenCalledTimes(1);
            expect(mockDispatch).toHaveBeenCalledWith(
                setPreviousMeeting({ link: 'https://meet/link', name: 'Design Weekly' })
            );
            expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
            expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
            expect(params.meetingLinkNameRef.current).toBe('');
        });

        it('on PARTICIPANT_REMOVED saves the meeting, sets the removed upsell and navigates', () => {
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            act(() => getHandler(RoomEvent.Disconnected)(DisconnectReason.PARTICIPANT_REMOVED));

            expect(mockDispatch).toHaveBeenCalledWith(
                setPreviousMeeting({ link: 'https://meet/link', name: 'Design Weekly' })
            );
            expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.RemovedFromMeeting));
            expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
        });

        it('tears down and reports a duplicate identity disconnect without rejoining or navigating', () => {
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            act(() => getHandler(RoomEvent.Disconnected)(DisconnectReason.DUPLICATE_IDENTITY));

            expect(params.triggerFullReconnectionRef.current).not.toHaveBeenCalled();
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.cleanupMlsState).toHaveBeenCalledTimes(1);
            expect(params.reportMeetError).toHaveBeenCalledWith('Room disconnected unexpectedly', {
                context: { error: 'DUPLICATE_IDENTITY' },
            });
            expect(mockHistory.push).not.toHaveBeenCalled();
        });

        it('skips leaveMeeting while a full reconnection is active', () => {
            const params = createParams({ isReconnecting: () => true });
            renderHook(() => useRoomEventHandlers(params));

            act(() => getHandler(RoomEvent.Disconnected)(DisconnectReason.CLIENT_INITIATED));

            expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
        });

        it('keeps the meeting link name on a client-initiated disconnect', () => {
            const params = createParams({ isReconnecting: () => true });
            renderHook(() => useRoomEventHandlers(params));

            act(() => getHandler(RoomEvent.Disconnected)(DisconnectReason.CLIENT_INITIATED));

            expect(params.meetingLinkNameRef.current).toBe('meeting-abc');
            expect(params.cancelReconnection).not.toHaveBeenCalled();
        });

        it.each(
            [
                DisconnectReason.ROOM_DELETED,
                DisconnectReason.PARTICIPANT_REMOVED,
                DisconnectReason.DUPLICATE_IDENTITY,
                DisconnectReason.ROOM_CLOSED,
            ].map((reason) => [DisconnectReason[reason], reason])
        )('on %s during a rejoin leaves the meeting after cancelling the run', (_name, reason) => {
            const isReconnectingRef = { current: true };
            const params = createParams({
                isReconnecting: () => isReconnectingRef.current,
                cancelReconnection: vi.fn(() => {
                    isReconnectingRef.current = false;
                }),
            });
            renderHook(() => useRoomEventHandlers(params));

            act(() => getHandler(RoomEvent.Disconnected)(reason));

            expect(params.cancelReconnection).toHaveBeenCalledTimes(1);
            expect(params.meetingLinkNameRef.current).toBe('');
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
        });

        it('clears the meeting link name on a duplicate identity disconnect', () => {
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            act(() => getHandler(RoomEvent.Disconnected)(DisconnectReason.DUPLICATE_IDENTITY));

            expect(params.meetingLinkNameRef.current).toBe('');
        });

        it('does not save the meeting or set the meeting-ended upsell when the meeting is expiring', () => {
            const params = createParams({ isExpiringRef: { current: true } });
            renderHook(() => useRoomEventHandlers(params));

            act(() => getHandler(RoomEvent.Disconnected)(DisconnectReason.ROOM_DELETED));

            expect(mockDispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: setPreviousMeeting.type }));
            expect(mockDispatch).not.toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
            expect(params.isExpiringRef.current).toBe(false);
            expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
        });

        describe('when the server ends the meeting for its time limit', () => {
            const endMeetingForTimeLimit = () => {
                act(() =>
                    getHandler(RoomEvent.DataReceived)(
                        new TextEncoder().encode(MeetingEndedReasons.TimeLimitExceeded),
                        undefined,
                        undefined,
                        ROOM_DELETED_TOPIC
                    )
                );
                act(() => getHandler(RoomEvent.Disconnected)(DisconnectReason.ROOM_DELETED));
            };

            beforeEach(() => {
                useFlagMock.mockImplementation((name: string) => name === 'MeetUpsell');
            });

            it('shows the host the meeting-ended modal and no upsell while MeetUpsell is off', () => {
                useFlagMock.mockReturnValue(false);
                renderHook(() => useRoomEventHandlers(createParams()));

                endMeetingForTimeLimit();

                expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
                expect(mockDispatch).not.toHaveBeenCalledWith(
                    setUpsellModalType(UpsellModalTypes.MeetingExpiredHostFree)
                );
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
            });

            it('shows the free host expiry upsell to the guest who started the instant meeting', () => {
                mockState = {
                    ...defaultMockState,
                    participants: {
                        localParticipantIdentity: 'guest',
                        participantsMap: { guest: {} },
                        isGuestAdmin: true,
                    },
                };
                renderHook(() => useRoomEventHandlers(createParams()));

                endMeetingForTimeLimit();

                expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingExpiredHostFree));
                expect(mockDispatch).not.toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
            });

            it('shows the paid host expiry modal to a host with paid Meet', () => {
                mockState = { ...defaultMockState, user: { value: { hasPaidMeet: true } } };
                renderHook(() => useRoomEventHandlers(createParams()));

                endMeetingForTimeLimit();

                expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingExpiredHostPaid));
                expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
            });

            it('shows a participant the meeting-ended modal', () => {
                mockState = {
                    ...defaultMockState,
                    participants: { localParticipantIdentity: 'guest', participantsMap: { guest: {} } },
                };
                renderHook(() => useRoomEventHandlers(createParams()));

                endMeetingForTimeLimit();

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
                trackCallJoined('legacy');
                renderHook(() => useRoomEventHandlers(createParams()));

                act(() => getHandler(RoomEvent.Disconnected)(reason));

                expect(getMeetingLeftReasons()).toEqual([leaveReason]);
                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.meeting_left,
                    { leaveReason, hadRejoin: false, connectionState: 'connected', connectionPath: 'legacy' },
                    { rejoins: 0, durationMs: expect.any(Number) }
                );
            }
        );

        it.each(meetingEndingDisconnects)(
            'sends meeting_left for a %s disconnect during a rejoin run as %s, reconnecting',
            (_name, leaveReason, reason) => {
                trackCallJoined('legacy');
                trackRejoinRun();
                const isReconnectingRef = { current: true };
                const params = createParams({
                    isReconnecting: () => isReconnectingRef.current,
                    cancelReconnection: vi.fn(() => {
                        isReconnectingRef.current = false;
                    }),
                });
                renderHook(() => useRoomEventHandlers(params));

                act(() => getHandler(RoomEvent.Disconnected)(reason));

                expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
                    TelemetryMeetConnectionEvents.meeting_left,
                    { leaveReason, hadRejoin: true, connectionState: 'reconnecting', connectionPath: 'legacy' },
                    { rejoins: 1, durationMs: expect.any(Number) }
                );
            }
        );

        it('does not send meeting_left for a CLIENT_INITIATED disconnect, as the leave that caused it sends it', () => {
            trackCallJoined('legacy');
            renderHook(() => useRoomEventHandlers(createParams()));

            act(() => getHandler(RoomEvent.Disconnected)(DisconnectReason.CLIENT_INITIATED));

            expect(getMeetingLeftReasons()).toEqual([]);
        });

        it.each<[string, DisconnectReason | undefined]>([
            ['none', undefined],
            ['SERVER_SHUTDOWN', DisconnectReason.SERVER_SHUTDOWN],
        ])('does not send meeting_left for a %s disconnect, which rejoins', (_name, reason) => {
            trackCallJoined('legacy');
            renderHook(() => useRoomEventHandlers(createParams()));

            act(() => getHandler(RoomEvent.Disconnected)(reason));

            expect(getMeetingLeftReasons()).toEqual([]);
        });
    });

    describe('Reconnected handler', () => {
        const meetingGoneError = {
            name: 'StatusCodeError',
            status: 422,
            data: { Code: 2501, Error: 'Meeting does not exist' },
        };
        const isDisconnectedListenerRemoved = () =>
            mockRoom.off.mock.calls.some(([event]) => event === RoomEvent.Disconnected);

        beforeEach(() => {
            mockRoom.disconnect.mockImplementation(async () => {
                if (!isDisconnectedListenerRemoved()) {
                    getHandler(RoomEvent.Disconnected)(DisconnectReason.CLIENT_INITIATED);
                }
            });
        });

        it('ends the meeting once, as when the server deletes the room, when the meeting no longer exists', async () => {
            requestMeetingInfoMock.mockRejectedValue(meetingGoneError);
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            await act(() => getHandler(RoomEvent.Reconnected)());

            expect(requestMeetingInfoMock).toHaveBeenCalledWith(mockApi, 'meeting-abc', [2501]);
            expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
            expect(params.cancelReconnection).toHaveBeenCalledTimes(1);
            expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
            expect(params.cleanupMlsState).toHaveBeenCalledTimes(1);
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
            trackCallJoined('legacy');
            renderHook(() => useRoomEventHandlers(createParams()));

            await act(() => getHandler(RoomEvent.Reconnected)());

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
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            await act(() => getHandler(RoomEvent.Reconnected)());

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
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            await act(() => getHandler(RoomEvent.Reconnected)());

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
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            await act(() => getHandler(RoomEvent.Reconnected)());

            expect(params.reportMeetError).not.toHaveBeenCalled();
        });

        it('does nothing when the meeting was left while its info was requested', async () => {
            let rejectMeetingInfo!: (error: unknown) => void;
            requestMeetingInfoMock.mockReturnValue(
                new Promise((_resolve, reject) => {
                    rejectMeetingInfo = reject;
                })
            );
            const params = createParams();
            renderHook(() => useRoomEventHandlers(params));

            const reconnected = getHandler(RoomEvent.Reconnected)();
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
            renderHook(() => useRoomEventHandlers(createParams()));

            act(() =>
                getHandler(RoomEvent.DataReceived)(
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
            renderHook(() => useRoomEventHandlers(createParams()));
            mockDispatch.mockClear();

            act(() =>
                getHandler(RoomEvent.DataReceived)(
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
            const { result } = renderHook(() => useRoomEventHandlers(createParams()));
            const handler = getHandler(RoomEvent.ConnectionStateChanged);

            act(() => handler(ConnectionState.Reconnecting));
            expect(result.current.liveKitConnectionState).toBe(ConnectionState.Reconnecting);

            act(() => handler(ConnectionState.Connected));
            expect(result.current.liveKitConnectionState).toBe(ConnectionState.Connected);
        });

        it('clears the LiveKit connection state when the room disconnects', () => {
            const { result } = renderHook(() => useRoomEventHandlers(createParams()));

            act(() => getHandler(RoomEvent.ConnectionStateChanged)(ConnectionState.Reconnecting));
            act(() => getHandler(RoomEvent.Disconnected)(DisconnectReason.CLIENT_INITIATED));

            expect(result.current.liveKitConnectionState).toBeNull();
        });

        describe('reconnect stall watchdog', () => {
            const advanceTimers = (ms: number) => {
                act(() => {
                    vi.advanceTimersByTime(ms);
                });
            };

            it('triggers a full reconnection when LiveKit stays reconnecting past the timeout', () => {
                const params = createParams();
                renderHook(() => useRoomEventHandlers(params));
                const handler = getHandler(RoomEvent.ConnectionStateChanged);

                act(() => handler(ConnectionState.SignalReconnecting));
                advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS - 1);
                expect(params.triggerFullReconnectionRef.current).not.toHaveBeenCalled();

                advanceTimers(1);
                expect(params.triggerFullReconnectionRef.current).toHaveBeenCalledWith(
                    RejoinReasonInfo.LivekitConnectionTimeout
                );
                expect(params.reportMeetError).toHaveBeenCalledWith(
                    'LiveKit reconnection stalled, triggering full reconnection',
                    expect.anything()
                );
            });

            it('keeps the timeout running across Reconnecting and SignalReconnecting flips', () => {
                const params = createParams();
                renderHook(() => useRoomEventHandlers(params));
                const handler = getHandler(RoomEvent.ConnectionStateChanged);

                act(() => handler(ConnectionState.SignalReconnecting));
                advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS / 2);
                act(() => handler(ConnectionState.Reconnecting));
                act(() => handler(ConnectionState.SignalReconnecting));
                advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS / 2);

                expect(params.triggerFullReconnectionRef.current).toHaveBeenCalledTimes(1);
            });

            it('still triggers when LiveKit drops again right after reconnecting', () => {
                const params = createParams();
                renderHook(() => useRoomEventHandlers(params));
                const handler = getHandler(RoomEvent.ConnectionStateChanged);

                act(() => handler(ConnectionState.Reconnecting));
                act(() => handler(ConnectionState.Connected));
                act(() => handler(ConnectionState.SignalReconnecting));
                advanceTimers(4 * SECOND);
                advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                expect(params.triggerFullReconnectionRef.current).toHaveBeenCalledWith(
                    RejoinReasonInfo.LivekitConnectionTimeout
                );
            });

            it.each([ConnectionState.Connected, ConnectionState.Disconnected])(
                'cancels when LiveKit reaches %s',
                (state) => {
                    const params = createParams();
                    renderHook(() => useRoomEventHandlers(params));
                    const handler = getHandler(RoomEvent.ConnectionStateChanged);

                    act(() => handler(ConnectionState.Reconnecting));
                    act(() => handler(state));
                    advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                    expect(params.triggerFullReconnectionRef.current).not.toHaveBeenCalled();
                }
            );

            it('rejoins once when LiveKit gives up reconnecting before the timeout', () => {
                const params = createParams();
                renderHook(() => useRoomEventHandlers(params));

                act(() => getHandler(RoomEvent.ConnectionStateChanged)(ConnectionState.SignalReconnecting));
                advanceTimers(53 * SECOND);
                act(() => getHandler(RoomEvent.ConnectionStateChanged)(ConnectionState.Disconnected));
                act(() => getHandler(RoomEvent.Disconnected)(undefined));
                advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                expect(params.triggerFullReconnectionRef.current).toHaveBeenCalledTimes(1);
                expect(params.triggerFullReconnectionRef.current).toHaveBeenCalledWith(
                    RejoinReasonInfo.WebsocketDisconnected
                );
            });

            it('does not trigger while a full reconnection is already running', () => {
                const params = createParams({ isReconnecting: () => true });
                renderHook(() => useRoomEventHandlers(params));

                act(() => getHandler(RoomEvent.ConnectionStateChanged)(ConnectionState.Reconnecting));
                advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                expect(params.triggerFullReconnectionRef.current).not.toHaveBeenCalled();
            });

            it('cancels when the listeners are torn down', () => {
                const params = createParams();
                const { unmount } = renderHook(() => useRoomEventHandlers(params));

                act(() => getHandler(RoomEvent.ConnectionStateChanged)(ConnectionState.Reconnecting));
                unmount();
                advanceTimers(LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);

                expect(params.triggerFullReconnectionRef.current).not.toHaveBeenCalled();
            });
        });
    });
});
