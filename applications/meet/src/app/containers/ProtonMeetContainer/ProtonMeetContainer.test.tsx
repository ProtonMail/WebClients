import type { ReactNode } from 'react';
import { useHistory, useLocation } from 'react-router-dom';

import { useRoomContext } from '@livekit/components-react';
import type { UnknownAction } from '@reduxjs/toolkit';
import { act, render } from '@testing-library/react';
import { DisconnectReason, RoomEvent } from 'livekit-client';
import type { Mock } from 'vitest';

import { useMeetDispatch, useMeetSelector, useMeetStore } from '@proton/meet/store/hooks';
import type { MeetState } from '@proton/meet/store/rootReducer';
import { breakoutRoomsReducer } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { setJoinedRoom } from '@proton/meet/store/slices/connectionSlice';
import { deviceManagementReducer } from '@proton/meet/store/slices/deviceManagementSlice';
import {
    meetAppStateReducer,
    setIsHostEndingAtTimeLimit,
    setUpsellModalType,
} from '@proton/meet/store/slices/meetAppStateSlice';
import type { ConnectionPath } from '@proton/meet/telemetry/events';
import { TelemetryMeetConnectionEvents, sendMeetConnectionEvent } from '@proton/meet/telemetry/meetTelemetry';
import { UpsellModalTypes } from '@proton/meet/types/types';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { useMeetingConnection } from '../../meetingConnection/useMeetingConnection';
import { sendMeetingLeft, trackCallJoined, trackConnectionState, trackRejoinRun } from '../../telemetry/meetingLeft';
import type { ProtonMeetKeyProvider } from '../../utils/ProtonMeetKeyProvider';
import { cleanupWasmDependencies } from '../../utils/wasmUtils';
import { ProtonMeetContainer } from './ProtonMeetContainer';

interface MeetContainerProps {
    handleLeave: () => void;
    handleEndMeeting: () => Promise<void>;
    handleMeetingExpired: () => Promise<void>;
}

const { Passthrough, Nothing, PrejoinContainer, ConnectionLostModal, meetContainerProps, reportMeetError } = vi.hoisted(
    () => ({
        Passthrough: ({ children }: { children?: ReactNode }) => children,
        Nothing: () => null,
        PrejoinContainer: vi.fn(() => null),
        ConnectionLostModal: vi.fn(() => null),
        meetContainerProps: { current: null as null | MeetContainerProps },
        reportMeetError: vi.fn(),
    })
);

vi.mock('react-router-dom', () => ({ useHistory: vi.fn(), useLocation: vi.fn() }));
vi.mock('@livekit/components-react', () => ({ useRoomContext: vi.fn() }));
vi.mock('@proton/meet/store/hooks', () => ({
    useMeetDispatch: vi.fn(),
    useMeetSelector: vi.fn(),
    useMeetStore: vi.fn(),
}));
const flags = vi.hoisted(() => ({ enabled: new Set<string>() }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: (flag: string) => flags.enabled.has(flag) }));
vi.mock('@proton/unleash/useGetFlag', () => ({ useGetFlag: () => (flag: string) => flags.enabled.has(flag) }));
vi.mock('@proton/components/hooks/useBeforeUnload', () => ({ default: () => {} }));
vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    sendMeetConnectionEvent: vi.fn(),
}));
vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError }),
}));
vi.mock('../../contexts/MeetCoreClientContext', () => ({ useMeetCoreClient: vi.fn() }));
vi.mock('../../contexts/MediaManagementProvider/MediaManagementContext', () => ({
    useMediaManagementContext: () => ({ initializeDevices: vi.fn() }),
}));
vi.mock('../../contexts/MeetingRecorderContext', () => ({ MeetingRecorderProvider: Passthrough }));
vi.mock('../../contexts/WaitingRoomContext', () => ({ WaitingRoomProvider: Passthrough }));
vi.mock('../MeetContainer', () => ({
    MeetContainer: (props: MeetContainerProps) => {
        meetContainerProps.current = props;
        return null;
    },
}));
vi.mock('../PrejoinContainer/PrejoinContainer', () => ({ PrejoinContainer }));
vi.mock('../../components/ConnectionLostModal/ConnectionLostModal', () => ({ ConnectionLostModal }));
vi.mock('../../components/JoinErrorModal/JoinErrorModal', () => ({ JoinErrorModal: Nothing }));
vi.mock('../../components/PiPPreviewVideo/PiPPreviewVideo', () => ({ PiPPreviewVideo: Nothing }));
vi.mock('../../telemetry/TrackedLoaderPage', () => ({ TrackedLoaderPage: Nothing }));
vi.mock('../../telemetry/useJoinTelemetryDimensions', () => ({ useJoinTelemetryDimensions: () => ({}) }));
vi.mock('../../utils/wasmUtils', () => ({ cleanupWasmDependencies: vi.fn() }));
vi.mock('../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../../hooks/bridges/useIsRecordingInProgressReceiver', () => ({
    useIsRecordingInProgressReceiver: () => {},
}));
vi.mock('../../hooks/bridges/useRaiseHandReceiver', () => ({ useRaiseHandReceiver: () => {} }));
vi.mock('../../hooks/usePageVisibilityHandler', () => ({ usePageVisibilityHandler: () => {} }));
vi.mock('../../hooks/useAssignHost', () => ({ useAssignHost: () => vi.fn() }));
vi.mock('../../hooks/srp/useMeetingSetup', () => ({
    useMeetingSetup: () => ({
        urlMeetingLinkName: 'meeting-abc',
        urlMeetingPassword: '',
        isUrlMeetingPasswordInvalid: false,
    }),
}));
vi.mock('../../hooks/protonMeetContainer/useMeetingInfoHydration', () => ({
    useMeetingInfoHydration: () => ({ isReadyToDecrypt: true }),
}));
vi.mock('../../hooks/useDisplayName', () => ({
    useDisplayName: () => ({ displayName: 'Alice', setDisplayName: vi.fn() }),
}));
vi.mock('../../hooks/useLiveKitConnection', () => ({
    useLiveKitConnection: () => ({
        connectWithStunFallbackToTurnRelay: vi.fn(),
        isUsingTurnRelay: false,
        joiningLoaderHeader: '',
        joiningLoaderSubtitle: '',
        clearLoaderState: vi.fn(),
    }),
}));
vi.mock('../../hooks/useParticipantNameMap', () => ({
    useParticipantNameMap: () => ({
        getParticipants: vi.fn(),
        updateAdminParticipant: vi.fn(),
        getQueryParticipantsCount: vi.fn(),
    }),
}));
vi.mock('../../hooks/usePictureInPicture/usePictureInPicture', () => ({
    usePictureInPicture: () => ({
        stopPiP: vi.fn().mockResolvedValue(undefined),
        startPiP: vi.fn(),
        onScreenShareEnded: vi.fn(),
        isPipActive: false,
        pipContainer: null,
        canvas: null,
        tracksLength: 0,
        preparePictureInPicture: vi.fn(),
        pictureInPictureWarmup: vi.fn(),
        pipCleanup: vi.fn(),
    }),
}));
vi.mock('../../hooks/useKeyManagement', () => ({
    useKeyManagement: () => ({
        keyRotationScheduler: { clean: vi.fn() },
        currentKeyRef: { current: null },
        lastEpochRef: { current: null },
        mlsGroupStateRef: { current: null },
        refreshMlsGroupState: vi.fn(),
        getGroupKeyInfo: vi.fn(),
        onNewGroupKeyInfo: vi.fn(),
        reportMLSRelatedError: vi.fn(),
    }),
}));
vi.mock('../../hooks/useConnectionHealthCheck', () => ({
    useConnectionHealthCheck: () => ({ allowHealthCheck: vi.fn(), disallowHealthCheck: vi.fn() }),
}));
vi.mock('../../hooks/protonMeetContainer/useMlsSession', () => ({
    useMlsSession: () => ({ mlsSetupDone: { current: true }, handleMlsSetup: vi.fn() }),
}));
vi.mock('../../meetingConnection/useMeetingConnection', () => ({ useMeetingConnection: vi.fn() }));
vi.mock('../../hooks/breakoutRooms/useBreakoutRoomsFeed', () => ({ useBreakoutRoomsFeed: () => {} }));
vi.mock('../../hooks/breakoutRooms/useBreakoutRoomsController', () => ({ useBreakoutRoomsController: () => {} }));
vi.mock('../../hooks/protonMeetContainer/useJoinFlow', () => ({
    useJoinFlow: () => ({ joinMeeting: vi.fn(), joinInstantMeeting: vi.fn(), waitingRoomProviderProps: {} }),
}));

const roomListeners = new Map<RoomEvent, Set<(...args: any[]) => void>>();
const mockRoom = {
    on: vi.fn((event: RoomEvent, listener: (...args: any[]) => void) => {
        roomListeners.set(event, (roomListeners.get(event) ?? new Set()).add(listener));
    }),
    off: vi.fn((event: RoomEvent, listener: (...args: any[]) => void) => {
        roomListeners.get(event)?.delete(listener);
    }),
    disconnect: vi.fn().mockResolvedValue(undefined),
    startAudio: vi.fn(),
    localParticipant: { videoTrackPublications: new Map() },
};
const mockHistory = { push: vi.fn(), block: vi.fn(() => vi.fn()) };
const mockMeetCoreClient = {
    endMeeting: vi.fn().mockResolvedValue(undefined),
    leaveMeeting: vi.fn().mockResolvedValue(undefined),
    restart: vi.fn().mockResolvedValue(true),
};
const keyProvider = { cleanCurrent: vi.fn() } as unknown as ProtonMeetKeyProvider;

const signedInHost = { localParticipantIdentity: 'alice', participantsMap: { alice: { IsHost: true } } };
const guestHost = { localParticipantIdentity: 'alice', participantsMap: { alice: {} }, isGuestAdmin: true };
const participant = { localParticipantIdentity: 'alice', participantsMap: { alice: {}, bob: { IsHost: true } } };

let mockState: Record<string, unknown> = {};
const setState = (participants: object, user?: object) => {
    mockState = {
        meetUser: { isGuest: !user },
        user,
        participants,
        connection: {
            joinedRoom: true,
            hasJoinedMeeting: true,
            isReconnecting: false,
            reconnectionFailed: false,
            prejoinParticipantCount: 0,
        },
        currentMeeting: { meetingLinkName: 'meeting-abc', meetingPassword: '' },
        meetAppState: meetAppStateReducer.meetAppState(undefined, { type: 'init' }),
        uiState: { joinError: null },
        meetingInfoModel: { value: { meetingName: 'Design Weekly' } },
        deviceManagement: deviceManagementReducer.deviceManagement(undefined, { type: 'init' }),
        breakoutRooms: breakoutRoomsReducer.breakoutRooms(undefined, { type: 'init' }),
    };
};

const stubMeetingConnection = () => ({
    isReconnecting: () => false,
    isSwitchingRoomRef: { current: false },
    websocketUrlRef: { current: '' },
    performFullReconnection: vi.fn(),
    switchRoom: vi.fn(),
    cancelReconnection: vi.fn(),
    connectWithMls: vi.fn(),
    leave: null,
    connectionPath: 'legacy' as const,
});

const mockDispatch = vi.fn((action: UnknownAction | (() => void)) => {
    if (typeof action === 'function') {
        return;
    }
    mockState = {
        ...mockState,
        meetAppState: meetAppStateReducer.meetAppState(mockState.meetAppState as MeetState['meetAppState'], action),
    };
    if (setJoinedRoom.match(action)) {
        mockState = { ...mockState, connection: { ...(mockState.connection as object), joinedRoom: action.payload } };
    }
});

const emitRoomEvent = (event: RoomEvent, ...args: unknown[]) => {
    roomListeners.get(event)?.forEach((listener) => listener(...args));
};

const getMeetingLeftReasons = () =>
    vi
        .mocked(sendMeetConnectionEvent)
        .mock.calls.filter(([event]) => event === TelemetryMeetConnectionEvents.meeting_left)
        .map(([, dimensions]) => (dimensions as { leaveReason: string }).leaveReason);

const expireMeeting = async () => {
    render(<ProtonMeetContainer keyProvider={keyProvider} />);
    await act(() => meetContainerProps.current!.handleMeetingExpired());
};

beforeEach(() => {
    vi.clearAllMocks();
    flags.enabled = new Set();
    meetContainerProps.current = null;
    (useHistory as Mock).mockReturnValue(mockHistory);
    (useLocation as Mock).mockReturnValue({ state: undefined });
    (useRoomContext as Mock).mockReturnValue(mockRoom);
    (useMeetDispatch as Mock).mockReturnValue(mockDispatch);
    (useMeetSelector as Mock).mockImplementation((selector: (state: unknown) => unknown) => selector(mockState));
    (useMeetStore as Mock).mockReturnValue({ getState: () => mockState, dispatch: mockDispatch });
    (useMeetCoreClient as Mock).mockReturnValue(mockMeetCoreClient);
    vi.mocked(useMeetingConnection).mockImplementation(stubMeetingConnection);
});

afterEach(() => {
    sendMeetingLeft('user');
});

describe('ProtonMeetContainer connection states', () => {
    const renderWithConnection = (connection: object) => {
        setState(participant, { value: {} });
        mockState.connection = { prejoinParticipantCount: 0, ...connection };
        render(<ProtonMeetContainer keyProvider={keyProvider} />);
    };

    it('keeps the prejoin while a rejoin runs before the first join completed', () => {
        renderWithConnection({
            joinedRoom: false,
            hasJoinedMeeting: false,
            isReconnecting: true,
            reconnectionFailed: false,
        });

        expect(PrejoinContainer).toHaveBeenCalled();
        expect(meetContainerProps.current).toBeNull();
    });

    it('keeps the prejoin without the connection lost modal when that rejoin fails', () => {
        renderWithConnection({
            joinedRoom: false,
            hasJoinedMeeting: false,
            isReconnecting: false,
            reconnectionFailed: true,
        });

        expect(PrejoinContainer).toHaveBeenCalled();
        expect(meetContainerProps.current).toBeNull();
        expect(ConnectionLostModal).not.toHaveBeenCalled();
    });

    it('keeps the meeting with the connection lost modal when a joined call fails to rejoin', () => {
        renderWithConnection({
            joinedRoom: false,
            hasJoinedMeeting: true,
            isReconnecting: false,
            reconnectionFailed: true,
        });

        expect(PrejoinContainer).not.toHaveBeenCalled();
        expect(meetContainerProps.current).not.toBeNull();
        expect(ConnectionLostModal).toHaveBeenCalled();
    });
});

describe('ProtonMeetContainer meeting expiry', () => {
    it('takes the guest host out of the room to the dashboard when the server does not delete the room', async () => {
        setState(guestHost);

        await expireMeeting();

        expect(mockMeetCoreClient.endMeeting).toHaveBeenCalledTimes(1);
        expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingExpiredHostFree));
        expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
        expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
        expect(mockHistory.push).toHaveBeenCalledTimes(1);
        expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
    });

    it('still takes the host out of the room and leaves the meeting when ending it fails', async () => {
        setState(guestHost);
        mockMeetCoreClient.endMeeting.mockRejectedValueOnce(new Error('end failed'));

        await expireMeeting();

        expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
        expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
        expect(mockHistory.push).toHaveBeenCalledTimes(1);
        expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
    });

    it('leaves once when the server deletes the room while the host ends it', async () => {
        setState(signedInHost, { value: { hasPaidMeet: true } });
        mockMeetCoreClient.endMeeting.mockImplementationOnce(async () => {
            emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED);
        });

        await expireMeeting();

        expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingExpiredHostPaid));
        expect(mockDispatch).not.toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
        expect(mockHistory.push).toHaveBeenCalledTimes(1);
        expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
        expect(cleanupWasmDependencies).toHaveBeenCalledTimes(1);
        expect(mockRoom.disconnect).not.toHaveBeenCalled();
    });

    it('takes a participant out of the room with the meeting-ended modal without ending the meeting', async () => {
        setState(participant, { value: {} });

        await expireMeeting();

        expect(mockMeetCoreClient.endMeeting).not.toHaveBeenCalled();
        expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
        expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
        expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
    });
});

describe.each<{ flag: string; enabledFlags: string[]; connectionPath: ConnectionPath }>([
    { flag: 'off', enabledFlags: [], connectionPath: 'legacy' },
    { flag: 'on', enabledFlags: ['MeetConnectionOwner'], connectionPath: 'class' },
])(
    'ProtonMeetContainer host ending the meeting at its time limit, MeetConnectionOwner $flag',
    ({ enabledFlags, connectionPath }) => {
        beforeEach(async () => {
            flags.enabled = new Set(enabledFlags);
            const actual = await vi.importActual<{ useMeetingConnection: typeof useMeetingConnection }>(
                '../../meetingConnection/useMeetingConnection'
            );
            vi.mocked(useMeetingConnection).mockImplementation(actual.useMeetingConnection);
        });

        const renderJoinedHostCall = () => {
            setState(signedInHost, { value: { hasPaidMeet: true } });
            trackCallJoined(connectionPath);
            return render(<ProtonMeetContainer keyProvider={keyProvider} />);
        };

        const expectOneHostExpiryExit = () => {
            expect(mockHistory.push).toHaveBeenCalledTimes(1);
            expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
            expect(getMeetingLeftReasons()).toEqual(['meeting_ended']);
            expect(mockDispatch).toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingExpiredHostPaid));
            expect(mockDispatch).not.toHaveBeenCalledWith(setUpsellModalType(UpsellModalTypes.MeetingEnded));
        };

        it('leaves once when the server deletes the room before the end meeting response', async () => {
            renderJoinedHostCall();
            mockMeetCoreClient.endMeeting.mockImplementationOnce(async () => {
                emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED);
            });

            await act(() => meetContainerProps.current!.handleMeetingExpired());

            expectOneHostExpiryExit();
            expect(mockState.meetAppState).toMatchObject({ isHostEndingAtTimeLimit: false });
        });

        it('leaves once when the server deletes the room after the end meeting response', async () => {
            const { rerender } = renderJoinedHostCall();

            await act(() => meetContainerProps.current!.handleMeetingExpired());
            rerender(<ProtonMeetContainer keyProvider={keyProvider} />);
            act(() => emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED));

            expectOneHostExpiryExit();
        });

        it('still takes the host to the dashboard when the host leaves before the end meeting response', async () => {
            renderJoinedHostCall();
            let resolveEndMeeting = () => {};
            mockMeetCoreClient.endMeeting.mockImplementationOnce(
                () => new Promise<void>((resolve) => (resolveEndMeeting = resolve))
            );

            let meetingExpiry = Promise.resolve();
            act(() => {
                meetingExpiry = meetContainerProps.current!.handleMeetingExpired();
            });
            act(() => meetContainerProps.current!.handleLeave());
            await act(async () => {
                resolveEndMeeting();
                await meetingExpiry;
            });

            expect(mockHistory.push).toHaveBeenCalledTimes(1);
            expect(mockHistory.push).toHaveBeenCalledWith('/dashboard');
        });
    }
);

describe('ProtonMeetContainer unmount', () => {
    it('clears the host time limit ending', () => {
        setState(signedInHost, { value: {} });
        const { unmount } = render(<ProtonMeetContainer keyProvider={keyProvider} />);
        act(() => mockDispatch(setIsHostEndingAtTimeLimit(true)));

        unmount();

        expect(mockState.meetAppState).toMatchObject({ isHostEndingAtTimeLimit: false });
    });
});

describe('ProtonMeetContainer page exit', () => {
    const hidePage = () => act(() => window.dispatchEvent(new Event('pagehide')));

    it('leaves the room and the meeting when the page is hidden during a call', async () => {
        setState(participant, { value: {} });
        render(<ProtonMeetContainer keyProvider={keyProvider} />);

        await hidePage();

        expect(mockRoom.disconnect).toHaveBeenCalledTimes(1);
        expect(mockMeetCoreClient.leaveMeeting).toHaveBeenCalledTimes(1);
    });

    it('does nothing when the page is hidden outside a call', async () => {
        setState(participant, { value: {} });
        mockState.connection = { ...(mockState.connection as object), joinedRoom: false };
        render(<ProtonMeetContainer keyProvider={keyProvider} />);

        await hidePage();

        expect(mockRoom.disconnect).not.toHaveBeenCalled();
        expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
    });

    it('reports a failed meeting leave instead of leaving it unhandled', async () => {
        setState(participant, { value: {} });
        const error = new Error('leave failed');
        mockMeetCoreClient.leaveMeeting.mockRejectedValueOnce(error);
        render(<ProtonMeetContainer keyProvider={keyProvider} />);

        await hidePage();

        expect(reportMeetError).toHaveBeenCalledWith('Error leaving meeting', { context: { error } });
    });

    it('leaves through the meeting connection when it owns the call', async () => {
        setState(participant, { value: {} });
        const leave = vi.fn().mockResolvedValue(undefined);
        vi.mocked(useMeetingConnection).mockImplementation(() => ({ ...stubMeetingConnection(), leave }));
        render(<ProtonMeetContainer keyProvider={keyProvider} />);

        await hidePage();

        expect(leave).toHaveBeenCalledTimes(1);
        expect(leave).toHaveBeenCalledWith({ reason: 'pageHide' });
        expect(mockRoom.disconnect).not.toHaveBeenCalled();
        expect(mockMeetCoreClient.leaveMeeting).not.toHaveBeenCalled();
    });
});

describe('ProtonMeetContainer meeting_left', () => {
    const renderJoinedCall = (participants: object, user?: object) => {
        setState(participants, user);
        trackCallJoined('legacy');
        render(<ProtonMeetContainer keyProvider={keyProvider} />);
    };

    it('is sent as user when the person leaves', () => {
        renderJoinedCall(participant, { value: {} });

        act(() => meetContainerProps.current!.handleLeave());

        expect(getMeetingLeftReasons()).toEqual(['user']);
    });

    it('is sent as meeting_ended once the host ended the meeting for all', async () => {
        renderJoinedCall(signedInHost, { value: {} });

        await act(() => meetContainerProps.current!.handleEndMeeting());

        expect(getMeetingLeftReasons()).toEqual(['meeting_ended']);
    });

    it('is not sent when ending the meeting for all fails, as the host stays in the call', async () => {
        renderJoinedCall(signedInHost, { value: {} });
        mockMeetCoreClient.endMeeting.mockRejectedValueOnce(new Error('end failed'));

        await act(() => expect(meetContainerProps.current!.handleEndMeeting()).rejects.toThrow('end failed'));

        expect(getMeetingLeftReasons()).toEqual([]);
    });

    it('is sent as meeting_ended when the meeting expires for the host', async () => {
        renderJoinedCall(guestHost);

        await act(() => meetContainerProps.current!.handleMeetingExpired());

        expect(getMeetingLeftReasons()).toEqual(['meeting_ended']);
    });

    it('is sent once as meeting_ended when the server deletes the room while the host ends it', async () => {
        renderJoinedCall(signedInHost, { value: { hasPaidMeet: true } });
        mockMeetCoreClient.endMeeting.mockImplementationOnce(async () => {
            emitRoomEvent(RoomEvent.Disconnected, DisconnectReason.ROOM_DELETED);
        });

        await act(() => meetContainerProps.current!.handleMeetingExpired());

        expect(getMeetingLeftReasons()).toEqual(['meeting_ended']);
    });

    it('is sent as meeting_ended, not user, when the meeting expires for a participant', async () => {
        renderJoinedCall(participant, { value: {} });

        await act(() => meetContainerProps.current!.handleMeetingExpired());

        expect(getMeetingLeftReasons()).toEqual(['meeting_ended']);
    });

    it('is sent as user, with the connection lost, when the person leaves from the Connection lost modal', () => {
        setState(participant, { value: {} });
        mockState.connection = { ...(mockState.connection as object), joinedRoom: false, reconnectionFailed: true };
        trackCallJoined('legacy');
        trackRejoinRun();
        trackConnectionState('connection_lost');
        render(<ProtonMeetContainer keyProvider={keyProvider} />);
        const [[{ onLeave }]] = ConnectionLostModal.mock.calls as unknown as [[{ onLeave: () => void }]];

        act(() => onLeave());

        expect(getMeetingLeftReasons()).toEqual(['user']);
        expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
            TelemetryMeetConnectionEvents.meeting_left,
            { leaveReason: 'user', hadRejoin: true, connectionState: 'connection_lost', connectionPath: 'legacy' },
            { rejoins: 1, durationMs: expect.any(Number) }
        );
    });
});
