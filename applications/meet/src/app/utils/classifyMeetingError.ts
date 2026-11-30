import { MeetCoreErrorEnum } from '@proton-meet/proton-meet-core';
import { ConnectionError, ConnectionErrorReason } from 'livekit-client';

import { INVALID_SRP_PARAMS_ERROR_CODE } from '@proton/meet/api/constants';
import {
    getApiError,
    getIsNetworkError,
    getIsOfflineError,
    getIsTimeoutError,
} from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { MEETING_LOCKED_ERROR_CODE } from '../constants';
import { toMeetCoreErrorEnum } from '../wasm/meetCoreError';
import { isAccessTokenError } from './accessTokenError';
import { isConnectionTimeoutError, isPeerConnectionFailure, isPeerConnectionWaitCancelled } from './connectionErrors';

export enum MeetingErrorKind {
    MeetingNotAllowed = 'meetingNotAllowed',
    MeetingGone = 'meetingGone',
    MeetingLocked = 'meetingLocked',
    AlreadyNotified = 'alreadyNotified',
    Offline = 'offline',
    CallServiceUnreachable = 'callServiceUnreachable',
    MediaBlocked = 'mediaBlocked',
    MeetingOutdated = 'meetingOutdated',
    DeviceClock = 'deviceClock',
    WrongPassword = 'wrongPassword',
    Unknown = 'unknown',
}

export type JoinConnectionState = {
    wentOffline: boolean;
    signalConnected: boolean;
};

const networkConnectionErrorReasons = new Set([
    ConnectionErrorReason.ServerUnreachable,
    ConnectionErrorReason.WebSocket,
    ConnectionErrorReason.Timeout,
]);

const SIGNAL_SOCKET_CLOSED_MESSAGE = 'Websocket got closed during a (re)connection attempt';
const SIGNAL_SOCKET_ERROR_MESSAGE = 'Websocket error during a (re)connection attempt';
const UNKNOWN_SERVER_VERSION_MESSAGE = 'unknown server version';

const isUnknownServerVersion = (error: ConnectionError) => error.message.includes(UNKNOWN_SERVER_VERSION_MESSAGE);

const isSignalSocketLostBeforeJoinResponse = (error: ConnectionError) =>
    error.message.includes(SIGNAL_SOCKET_CLOSED_MESSAGE) || error.message.includes(SIGNAL_SOCKET_ERROR_MESSAGE);

const isNetworkInternalError = (error: ConnectionError) =>
    error.reason === ConnectionErrorReason.InternalError &&
    (isPeerConnectionFailure(error) || isSignalSocketLostBeforeJoinResponse(error));

const isNetworkConnectionFailure = (error: unknown) => {
    if (isConnectionTimeoutError(error)) {
        return true;
    }

    if (!(error instanceof ConnectionError) || isUnknownServerVersion(error)) {
        return false;
    }

    return (
        networkConnectionErrorReasons.has(error.reason) ||
        isNetworkInternalError(error) ||
        isPeerConnectionWaitCancelled(error)
    );
};

const isRequestNetworkFailure = (error: unknown) => {
    const meetCoreError = toMeetCoreErrorEnum(error);

    return (
        getIsTimeoutError(error) ||
        getIsOfflineError(error) ||
        getIsNetworkError(error) ||
        meetCoreError === MeetCoreErrorEnum.HttpClientError ||
        meetCoreError === MeetCoreErrorEnum.NetworkTimeout
    );
};

const getClearCause = (error: unknown): MeetingErrorKind | undefined => {
    switch (toMeetCoreErrorEnum(error)) {
        case MeetCoreErrorEnum.MlsServerVersionNotSupported:
            return MeetingErrorKind.MeetingOutdated;
        case MeetCoreErrorEnum.CheckDeviceClock:
            return MeetingErrorKind.DeviceClock;
    }

    const { code } = getApiError(error);

    if (code === API_CUSTOM_ERROR_CODES.NOT_FOUND) {
        return MeetingErrorKind.MeetingGone;
    }

    if (code === API_CUSTOM_ERROR_CODES.NOT_ALLOWED && isAccessTokenError(error)) {
        return MeetingErrorKind.MeetingNotAllowed;
    }

    if (code === MEETING_LOCKED_ERROR_CODE) {
        return MeetingErrorKind.MeetingLocked;
    }

    if (code === INVALID_SRP_PARAMS_ERROR_CODE) {
        return MeetingErrorKind.WrongPassword;
    }

    return undefined;
};

export const classifyMeetingError = (
    error: any,
    connection: JoinConnectionState = { wentOffline: false, signalConnected: false }
): MeetingErrorKind => {
    if (!error) {
        return MeetingErrorKind.Unknown;
    }

    const clearCause = getClearCause(error);

    if (connection.wentOffline && !clearCause) {
        return MeetingErrorKind.Offline;
    }

    if (error.userNotified) {
        return MeetingErrorKind.AlreadyNotified;
    }

    if (isRequestNetworkFailure(error)) {
        return MeetingErrorKind.CallServiceUnreachable;
    }

    if (isNetworkConnectionFailure(error)) {
        return connection.signalConnected ? MeetingErrorKind.MediaBlocked : MeetingErrorKind.CallServiceUnreachable;
    }

    return clearCause ?? MeetingErrorKind.Unknown;
};
