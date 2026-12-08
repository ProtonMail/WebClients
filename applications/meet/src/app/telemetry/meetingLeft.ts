import type { ConnectionPath, LeaveReason, MeetingConnectionState } from '@proton/meet/telemetry/events';
import { TelemetryMeetConnectionEvents, sendMeetConnectionEvent } from '@proton/meet/telemetry/meetTelemetry';

interface TrackedCall {
    joinedAtMs: number;
    rejoins: number;
    connectionState: MeetingConnectionState;
    connectionPath: ConnectionPath;
    handlePageHide: () => void;
}

let trackedCall: TrackedCall | undefined;

export const sendMeetingLeft = (leaveReason: LeaveReason) => {
    if (!trackedCall) {
        return;
    }

    const { joinedAtMs, rejoins, connectionState, connectionPath, handlePageHide } = trackedCall;
    trackedCall = undefined;
    window.removeEventListener('pagehide', handlePageHide);

    sendMeetConnectionEvent(
        TelemetryMeetConnectionEvents.meeting_left,
        { leaveReason, hadRejoin: rejoins > 0, connectionState, connectionPath },
        { rejoins, durationMs: Date.now() - joinedAtMs }
    );
};

export const trackConnectionState = (connectionState: MeetingConnectionState) => {
    if (trackedCall) {
        trackedCall.connectionState = connectionState;
    }
};

export const trackCallJoined = (connectionPath: ConnectionPath) => {
    if (trackedCall) {
        trackedCall.connectionState = 'connected';
        return;
    }

    const handlePageHide = () => sendMeetingLeft('page_exit');
    trackedCall = { joinedAtMs: Date.now(), rejoins: 0, connectionState: 'connected', connectionPath, handlePageHide };
    window.addEventListener('pagehide', handlePageHide);
};

export const trackRejoinRun = () => {
    if (trackedCall) {
        trackedCall.rejoins += 1;
        trackedCall.connectionState = 'reconnecting';
    }
};
