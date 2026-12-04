import { act, renderHook } from '@testing-library/react';

import { TelemetryMeetActionsEvents, sendMeetActionsEvent } from '@proton/meet/telemetry/meetTelemetry';

import { sendMeetingLeft, trackCallJoined, trackConnectionState, trackRejoinRun } from '../../../telemetry/meetingLeft';
import { useWaitingRoom } from './useWaitingRoom';

vi.mock('@proton/meet/store/hooks', () => ({ useMeetDispatch: () => vi.fn(), useMeetSelector: () => false }));
vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError: vi.fn() }),
}));
vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    sendMeetActionsEvent: vi.fn(),
}));
vi.mock('../../useNotifyError', () => ({ useNotifyError: () => vi.fn() }));
vi.mock('./useHostWaitingRoom', () => ({ useHostWaitingRoom: () => ({}) }));
vi.mock('./usePreJoinWaitingRoom', () => ({
    usePreJoinWaitingRoom: () => ({
        startAdmission: vi.fn(),
        leave: vi.fn().mockResolvedValue(undefined),
        clearRejection: vi.fn(),
        reset: vi.fn(),
    }),
}));

const renderWaitingRoom = () =>
    renderHook(() =>
        useWaitingRoom({
            meetingLinkName: 'meeting-abc',
            getSessionKeyBase64: vi.fn(),
            prepareGuestSession: vi.fn(),
            refreshGuestSession: vi.fn(),
            joinAfterAdmission: vi.fn(),
            cleanupJoin: vi.fn(),
        })
    );

const getMeetingLeftCalls = () =>
    vi.mocked(sendMeetActionsEvent).mock.calls.filter(([event]) => event === TelemetryMeetActionsEvents.meeting_left);

describe('useWaitingRoom leaving the waiting room', () => {
    afterEach(() => {
        sendMeetingLeft('user');
        vi.mocked(sendMeetActionsEvent).mockClear();
    });

    it('ends the call as user, awaiting readmission, for a participant a rejoin sent back to ask for admission', async () => {
        trackCallJoined();
        trackRejoinRun();
        trackConnectionState('awaiting_readmission');
        const { result } = renderWaitingRoom();

        await act(async () => result.current.providerProps.leaveWaitingRoom());

        expect(getMeetingLeftCalls()).toEqual([
            [
                TelemetryMeetActionsEvents.meeting_left,
                {
                    leaveReason: 'user',
                    hadRejoin: true,
                    connectionState: 'awaiting_readmission',
                    connectionPath: 'legacy',
                },
                { rejoins: 1, durationMs: expect.any(Number) },
            ],
        ]);
    });

    it('sends no meeting_left for a guest waiting for their first admission', async () => {
        const { result } = renderWaitingRoom();

        await act(async () => result.current.providerProps.leaveWaitingRoom());

        expect(getMeetingLeftCalls()).toEqual([]);
    });
});
