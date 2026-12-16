import { act, renderHook } from '@testing-library/react';
import { RoomEvent } from 'livekit-client';

import { recordingProcessing } from '@proton/meet/store/slices/recordingsSlice';

import { useMeetingRecorder } from './useMeetingRecorder';

const mocks = vi.hoisted(() => {
    const listeners = new Map<string, Set<() => void>>();
    return {
        dispatch: vi.fn(),
        room: {
            name: 'meeting-abc',
            localParticipant: { identity: 'participant-main' },
            on: (event: string, listener: () => void) => {
                listeners.set(event, (listeners.get(event) ?? new Set()).add(listener));
            },
            off: (event: string, listener: () => void) => listeners.get(event)?.delete(listener),
            emit: (event: string) => listeners.get(event)?.forEach((listener) => listener()),
        },
        session: {
            start: vi.fn(),
            stop: vi.fn(),
            isActive: vi.fn(),
            cleanup: vi.fn(),
            setOutcome: vi.fn(),
            getStopTelemetry: vi.fn(),
            getDiagnostics: vi.fn(),
            updateScene: vi.fn(),
            updateRecordedTracks: vi.fn(),
            updateAudioTracks: vi.fn(),
        },
    };
});

vi.mock('@livekit/components-react', () => ({ useRoomContext: () => mocks.room, useTracks: () => [] }));
vi.mock('@proton/account/userKeys/hooks', () => ({ useGetUserKeys: () => vi.fn() }));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification: vi.fn() }) }));
vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError: vi.fn() }),
}));
vi.mock('@proton/meet/store/hooks', () => ({
    useMeetDispatch: () => mocks.dispatch,
    useMeetSelector: () => undefined,
}));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => false }));
vi.mock('@proton/shared/lib/helpers/promise', () => ({ wait: () => Promise.resolve() }));
vi.mock('../../contexts/ParticipantsProvider/SortedParticipantsProvider', () => ({
    useSortedPagedParticipants: () => [],
}));
vi.mock('../useIsLargerThanMd', () => ({ useIsLargerThanMd: () => true }));
vi.mock('../useIsNarrowHeight', () => ({ useIsNarrowHeight: () => false }));
vi.mock('./hooks/useIsRecordingSupported', () => ({ useIsRecordingSupported: () => true }));
vi.mock('./hooks/useRecordedTracks', () => ({ useRecordedTracks: () => [] }));
vi.mock('./hooks/useRecordingCodec', () => ({ useRecordingCodec: () => 'video/mp4' }));
vi.mock('./hooks/useRecordingScene', () => ({ useRecordingScene: () => ({}) }));
vi.mock('./hooks/useRecordingStatusPublish', () => ({
    useRecordingStatusPublish: () => () => Promise.resolve(),
}));
vi.mock('./hooks/useRecordingTelemetry', () => ({
    useRecordingTelemetry: () => ({ sendTelemetryRecordingStats: vi.fn() }),
}));
vi.mock('./hooks/useTrackPublishedSubscriber', () => ({ useTrackPublishedSubscriber: () => undefined }));
vi.mock('./mediaEncoder/capabilities', () => ({ isWebCodecsRecordingSupported: () => true }));
vi.mock('./recordingSession/recordingSession', () => ({
    RecordingSession: function RecordingSession() {
        return mocks.session;
    },
}));

const renderRecording = async () => {
    const { result } = renderHook(() => useMeetingRecorder());
    await act(() => result.current.startRecording());
    mocks.dispatch.mockClear();
    return result;
};

describe('useMeetingRecorder', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.room.name = 'meeting-abc';
        mocks.room.localParticipant.identity = 'participant-main';
        mocks.session.start.mockResolvedValue(undefined);
        mocks.session.stop.mockResolvedValue(new Blob(['recorded']));
        mocks.session.isActive.mockReturnValue(true);
        mocks.session.cleanup.mockResolvedValue(undefined);
    });

    it('finishes the recording when the room connects to another room, as on a room switch', async () => {
        await renderRecording();

        mocks.room.name = 'meeting-abc-ABC123';
        mocks.room.localParticipant.identity = 'participant-breakout';
        await act(async () => mocks.room.emit(RoomEvent.Connected));

        expect(mocks.session.stop).toHaveBeenCalledTimes(1);
        expect(mocks.dispatch).toHaveBeenCalledWith(recordingProcessing());
    });

    it('keeps recording when a rejoin connects to the same room again', async () => {
        await renderRecording();

        mocks.room.localParticipant.identity = 'participant-rejoined';
        await act(async () => mocks.room.emit(RoomEvent.Connected));

        expect(mocks.session.stop).not.toHaveBeenCalled();
        expect(mocks.dispatch).not.toHaveBeenCalledWith(recordingProcessing());
    });
});
