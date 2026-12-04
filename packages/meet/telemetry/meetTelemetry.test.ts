import { TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import type { MeetState } from '../store/store';
import { TelemetryMeetConnectionEvents, initMeetTelemetry, sendMeetConnectionEvent } from './meetTelemetry';

vi.mock('@proton/shared/lib/helpers/metrics', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    sendTelemetryReport: vi.fn(),
}));

const guestState = { meetUser: { isGuest: true } } as unknown as MeetState;

describe('sendMeetConnectionEvent', () => {
    beforeEach(() => {
        initMeetTelemetry({ api: vi.fn() as unknown as Api, getState: () => guestState, isEnabled: () => true });
    });

    afterEach(() => {
        initMeetTelemetry(undefined);
        vi.mocked(sendTelemetryReport).mockClear();
    });

    it('sends to the meet.web.connection measurement group', () => {
        sendMeetConnectionEvent(
            TelemetryMeetConnectionEvents.join_finished,
            {
                joinSource: 'link',
                isAfterAdmission: false,
                outcome: 'success',
                errorKind: 'n/a',
                connectionPath: 'legacy',
            },
            { durationMs: 1000 }
        );

        expect(sendTelemetryReport).toHaveBeenCalledWith(
            expect.objectContaining({ measurementGroup: TelemetryMeasurementGroups.meetConnection })
        );
    });

    it('sends meeting_left out of the batch queue at once, since the page may be closing', () => {
        sendMeetConnectionEvent(
            TelemetryMeetConnectionEvents.meeting_left,
            { leaveReason: 'page_exit', hadRejoin: false, connectionState: 'connected', connectionPath: 'legacy' },
            { rejoins: 0, durationMs: 1000 }
        );

        expect(sendTelemetryReport).toHaveBeenCalledWith(expect.objectContaining({ flushImmediately: true }));
    });

    it('leaves other events in the batch queue', () => {
        sendMeetConnectionEvent(
            TelemetryMeetConnectionEvents.rejoin_finished,
            {
                rejoinReason: 'Other',
                isManual: false,
                outcome: 'success',
                failureReason: 'n/a',
                errorKind: 'n/a',
                connectionPath: 'legacy',
            },
            { attempts: 1, durationMs: 1000 }
        );

        expect(sendTelemetryReport).toHaveBeenCalledWith(expect.objectContaining({ flushImmediately: false }));
    });
});
