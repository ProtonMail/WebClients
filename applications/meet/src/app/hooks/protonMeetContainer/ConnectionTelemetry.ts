import { RejoinReasonInfo } from '@proton-meet/proton-meet-core';

import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import type { LeaveReason, RejoinFailureReasonDimension, RejoinOutcomeDimension } from '@proton/meet/telemetry/events';
import { TelemetryMeetConnectionEvents, sendMeetConnectionEvent } from '@proton/meet/telemetry/meetTelemetry';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import type { useGetFlag } from '@proton/unleash/useGetFlag';

import { sendMeetingLeft, trackCallJoined, trackConnectionState, trackRejoinRun } from '../../telemetry/meetingLeft';
import type { MeetCoreClient } from '../../wasm/MeetCoreClient';

export interface RejoinRun {
    reason: RejoinReasonInfo;
    manual: boolean;
    startTimeMs: number;
}

interface RejoinFailure {
    failureReason: RejoinFailureReasonDimension;
    errorKind: string;
}

interface ConnectionTelemetryDependencies {
    meetCoreClient: MeetCoreClient;
    getFlag: ReturnType<typeof useGetFlag>;
    reportMeetError: ReportMeetError;
}

export class ConnectionTelemetry {
    constructor(private readonly dependencies: ConnectionTelemetryDependencies) {}

    rejoinStarted = () => trackRejoinRun();

    callRejoined = () => trackCallJoined('class');

    awaitingReadmission = () => trackConnectionState('awaiting_readmission');

    connectionLost = () => trackConnectionState('connection_lost');

    meetingLeft = (leaveReason: LeaveReason) => sendMeetingLeft(leaveReason);

    rejoinFinished = async (
        run: RejoinRun,
        outcome: RejoinOutcomeDimension,
        attempts: number,
        failure: RejoinFailure = { failureReason: 'n/a', errorKind: 'n/a' }
    ) => {
        const durationMs = Date.now() - run.startTimeMs;
        const send = () =>
            sendMeetConnectionEvent(
                TelemetryMeetConnectionEvents.rejoin_finished,
                {
                    rejoinReason: RejoinReasonInfo[run.reason],
                    isManual: run.manual,
                    outcome,
                    ...failure,
                    connectionPath: 'class',
                },
                { attempts, durationMs }
            );
        const hasJustReachedTheNetwork =
            outcome === 'success' || outcome === 'readmission' || outcome === 'meeting_ended';
        if (hasJustReachedTheNetwork || navigator.onLine) {
            send();
        } else {
            window.addEventListener('online', send, { once: true });
        }

        if (outcome !== 'cancelled') {
            await this.logUserRejoin(run, outcome === 'success' || outcome === 'readmission', attempts);
        }
    };

    private logUserRejoin = async (run: RejoinRun, success: boolean, attempts: number) => {
        const { meetCoreClient, getFlag, reportMeetError } = this.dependencies;
        const rejoinTimeMs = BigInt(Date.now() - run.startTimeMs);
        meetingLogger.info('[telemetry] logUserRejoin', {
            rejoinTimeMs: Number(rejoinTimeMs),
            reason: RejoinReasonInfo[run.reason],
            attempts,
            success,
        });

        if (!getFlag('MeetClientMetricsLog')) {
            return;
        }

        await meetCoreClient.logUserRejoin(rejoinTimeMs, attempts, run.reason, success).catch((error: unknown) =>
            reportMeetError(success ? 'Failed to log reconnection success' : 'Failed to log reconnection failure', {
                context: { error },
            })
        );
    };
}
