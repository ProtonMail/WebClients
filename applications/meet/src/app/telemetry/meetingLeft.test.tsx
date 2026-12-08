import type { ConnectionPath, LeaveReason, MeetingConnectionState } from '@proton/meet/telemetry/events';
import { TelemetryMeetConnectionEvents, sendMeetConnectionEvent } from '@proton/meet/telemetry/meetTelemetry';

import { sendMeetingLeft, trackCallJoined, trackConnectionState, trackRejoinRun } from './meetingLeft';

vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    sendMeetConnectionEvent: vi.fn(),
}));

const JOINED_AT_MS = 1_000_000;
const EVENT_AT_MS = JOINED_AT_MS + 60_000;
const NEXT_LEAVE_AT_MS = JOINED_AT_MS + 90_000;

interface MeetingLeft {
    leaveReason: LeaveReason;
    hadRejoin: boolean;
    connectionState: MeetingConnectionState;
    connectionPath: 'legacy';
    rejoins: number;
    durationMs: number;
}

const getMeetingLeftSent = (): MeetingLeft[] =>
    vi
        .mocked(sendMeetConnectionEvent)
        .mock.calls.filter(([event]) => event === TelemetryMeetConnectionEvents.meeting_left)
        .map(([, dimensions, values]) => ({ ...(dimensions as object), ...(values as object) }) as MeetingLeft);

const meetingLeft = (
    leaveReason: LeaveReason,
    hadRejoin: boolean,
    connectionState: MeetingConnectionState,
    rejoins: number,
    durationMs: number
): MeetingLeft => ({ leaveReason, hadRejoin, connectionState, connectionPath: 'legacy', rejoins, durationMs });

const leaveReasons: LeaveReason[] = ['user', 'meeting_ended', 'removed', 'joined_elsewhere'];

const events: Record<string, () => void> = {
    'join succeeded': () => trackCallJoined('legacy'),
    'rejoin run started': trackRejoinRun,
    'rejoin gave up': () => trackConnectionState('connection_lost'),
    'rejoin needs readmission': () => trackConnectionState('awaiting_readmission'),
    ...Object.fromEntries(
        leaveReasons.map((leaveReason) => [`${leaveReason} leave`, () => sendMeetingLeft(leaveReason)])
    ),
    pagehide: () => window.dispatchEvent(new Event('pagehide')),
};

type State = 'no call' | 'call reconnecting after a rejoin run';

interface Transition {
    event: string;
    state: State;
    sent: MeetingLeft | undefined;
    nextLeaveSends: MeetingLeft | undefined;
}

const NEXT_LEAVE_DURATION_MS = NEXT_LEAVE_AT_MS - JOINED_AT_MS;
const EVENT_DURATION_MS = EVENT_AT_MS - JOINED_AT_MS;

const transitions: Transition[] = [
    {
        event: 'join succeeded',
        state: 'no call',
        sent: undefined,
        nextLeaveSends: meetingLeft('user', false, 'connected', 0, NEXT_LEAVE_AT_MS - EVENT_AT_MS),
    },
    {
        event: 'join succeeded',
        state: 'call reconnecting after a rejoin run',
        sent: undefined,
        nextLeaveSends: meetingLeft('user', true, 'connected', 1, NEXT_LEAVE_DURATION_MS),
    },
    { event: 'rejoin run started', state: 'no call', sent: undefined, nextLeaveSends: undefined },
    {
        event: 'rejoin run started',
        state: 'call reconnecting after a rejoin run',
        sent: undefined,
        nextLeaveSends: meetingLeft('user', true, 'reconnecting', 2, NEXT_LEAVE_DURATION_MS),
    },
    { event: 'rejoin gave up', state: 'no call', sent: undefined, nextLeaveSends: undefined },
    {
        event: 'rejoin gave up',
        state: 'call reconnecting after a rejoin run',
        sent: undefined,
        nextLeaveSends: meetingLeft('user', true, 'connection_lost', 1, NEXT_LEAVE_DURATION_MS),
    },
    { event: 'rejoin needs readmission', state: 'no call', sent: undefined, nextLeaveSends: undefined },
    {
        event: 'rejoin needs readmission',
        state: 'call reconnecting after a rejoin run',
        sent: undefined,
        nextLeaveSends: meetingLeft('user', true, 'awaiting_readmission', 1, NEXT_LEAVE_DURATION_MS),
    },
    ...leaveReasons.flatMap((leaveReason): Transition[] => [
        { event: `${leaveReason} leave`, state: 'no call', sent: undefined, nextLeaveSends: undefined },
        {
            event: `${leaveReason} leave`,
            state: 'call reconnecting after a rejoin run',
            sent: meetingLeft(leaveReason, true, 'reconnecting', 1, EVENT_DURATION_MS),
            nextLeaveSends: undefined,
        },
    ]),
    { event: 'pagehide', state: 'no call', sent: undefined, nextLeaveSends: undefined },
    {
        event: 'pagehide',
        state: 'call reconnecting after a rejoin run',
        sent: meetingLeft('page_exit', true, 'reconnecting', 1, EVENT_DURATION_MS),
        nextLeaveSends: undefined,
    },
];

describe('meeting_left', () => {
    beforeEach(() => {
        vi.useFakeTimers({ now: JOINED_AT_MS });
    });

    afterEach(() => {
        sendMeetingLeft('user');
        vi.mocked(sendMeetConnectionEvent).mockClear();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it.each(transitions)('$event, with $state', ({ event, state, sent, nextLeaveSends }) => {
        if (state === 'call reconnecting after a rejoin run') {
            trackCallJoined('legacy');
            trackRejoinRun();
        }
        vi.setSystemTime(EVENT_AT_MS);

        events[event]();

        expect(getMeetingLeftSent()).toEqual(sent ? [sent] : []);
        vi.mocked(sendMeetConnectionEvent).mockClear();
        vi.setSystemTime(NEXT_LEAVE_AT_MS);
        sendMeetingLeft('user');
        expect(getMeetingLeftSent()).toEqual(nextLeaveSends ? [nextLeaveSends] : []);
    });

    it.each<ConnectionPath>(['legacy', 'class'])('is sent with the %s connection path the join tracked', (path) => {
        trackCallJoined(path);

        sendMeetingLeft('user');

        expect(sendMeetConnectionEvent).toHaveBeenCalledWith(
            TelemetryMeetConnectionEvents.meeting_left,
            expect.objectContaining({ connectionPath: path }),
            expect.any(Object)
        );
    });

    it('says how the call ended only, as connectionState says whether the connection was lost', () => {
        expectTypeOf<'server_disconnected'>().not.toExtend<LeaveReason>();
        expectTypeOf<'connection_lost'>().not.toExtend<LeaveReason>();
        expectTypeOf<'connection_lost'>().toExtend<MeetingConnectionState>();
    });

    const trackCallWatchingPageListeners = () => {
        const addEventListener = vi.spyOn(window, 'addEventListener');
        const removeEventListener = vi.spyOn(window, 'removeEventListener');
        trackCallJoined('legacy');
        expect(addEventListener).toHaveBeenCalledTimes(1);
        expect(addEventListener).toHaveBeenCalledWith('pagehide', expect.any(Function));
        const [[, pageHideListener]] = addEventListener.mock.calls;
        return { removeEventListener, pageHideListener };
    };

    it('removes the page listener when the page is hidden during a call', () => {
        const { removeEventListener, pageHideListener } = trackCallWatchingPageListeners();

        window.dispatchEvent(new Event('pagehide'));

        expect(removeEventListener).toHaveBeenCalledWith('pagehide', pageHideListener);
    });

    it('removes the page listener when the call ends another way', () => {
        const { removeEventListener, pageHideListener } = trackCallWatchingPageListeners();

        sendMeetingLeft('user');

        expect(removeEventListener).toHaveBeenCalledWith('pagehide', pageHideListener);
    });
});
