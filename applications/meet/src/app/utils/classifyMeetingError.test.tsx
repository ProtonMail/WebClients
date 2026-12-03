import { MeetCoreErrorEnum } from '@proton-meet/proton-meet-core';
import { ConnectionError, DisconnectReason } from 'livekit-client';
import { describe, expect, it } from 'vitest';

import { ApiError, createOfflineError, createTimeoutError } from '@proton/shared/lib/fetch/ApiError';

import { markAccessTokenError } from './accessTokenError';
import { MeetingErrorKind, classifyMeetingError } from './classifyMeetingError';

const apiError = (Code: number, Error: string, status = 400) => ({
    name: 'StatusCodeError',
    status,
    data: { Code, Error, Details: [] },
});

describe('classifyMeetingError', () => {
    it('recognises a meeting that no longer exists', () => {
        expect(classifyMeetingError(apiError(2501, 'Meeting does not exist'))).toBe(MeetingErrorKind.MeetingGone);
    });

    it('recognises a meeting not allowed when the access token refuses it', () => {
        const error = apiError(2011, 'The host has another meeting in progress', 422);
        markAccessTokenError(error);

        expect(classifyMeetingError(error)).toBe(MeetingErrorKind.MeetingNotAllowed);
    });

    it('does not read a not allowed error from another request as a meeting not allowed', () => {
        expect(classifyMeetingError(apiError(2011, 'Not allowed', 422))).toBe(MeetingErrorKind.Unknown);
    });

    it('recognises a locked meeting', () => {
        expect(classifyMeetingError(apiError(2502, 'Meeting is locked'))).toBe(MeetingErrorKind.MeetingLocked);
    });

    describe('when the join failed while the browser was offline', () => {
        const offline = { wentOffline: true, signalConnected: true };

        it.each([
            ['a LiveKit error', ConnectionError.notAllowed('could not establish signal connection', 401)],
            [
                'an error the user was already notified about',
                { ...apiError(9999, 'Something new'), userNotified: true },
            ],
            ['an unexpected error', new Error('Failed to fetch')],
            ['a timed out request', createTimeoutError({})],
            [
                'a failed peer connection after the signal connected',
                ConnectionError.internal('could not establish pc connection'),
            ],
            ['an unavailable server', new ApiError('Service Unavailable', 503, 'StatusCodeError')],
        ])('recognises the offline browser over %s', (_label, error) => {
            expect(classifyMeetingError(error, offline)).toBe(MeetingErrorKind.Offline);
        });

        const accessTokenError = (Code: number, Error: string) => {
            const error = apiError(Code, Error, 422);
            markAccessTokenError(error);
            return error;
        };

        it.each([
            ['a meeting that no longer exists', apiError(2501, 'Meeting does not exist'), MeetingErrorKind.MeetingGone],
            [
                'a meeting not allowed',
                accessTokenError(2011, 'The host has another meeting in progress'),
                MeetingErrorKind.MeetingNotAllowed,
            ],
            ['a locked meeting', apiError(2502, 'Meeting is locked'), MeetingErrorKind.MeetingLocked],
            ['a wrong meeting password', apiError(2026, 'Invalid SRP parameter'), MeetingErrorKind.WrongPassword],
            [
                'an outdated meeting',
                Object.assign(new Error('MLS setup failed'), {
                    coreError: MeetCoreErrorEnum.MlsServerVersionNotSupported,
                }),
                MeetingErrorKind.MeetingOutdated,
            ],
            [
                'a wrong device clock',
                Object.assign(new Error('MLS setup failed'), { coreError: MeetCoreErrorEnum.CheckDeviceClock }),
                MeetingErrorKind.DeviceClock,
            ],
            [
                'a wrong meeting password the user was already notified about',
                { ...apiError(2026, 'Invalid SRP parameter'), userNotified: true },
                MeetingErrorKind.AlreadyNotified,
            ],
        ])('keeps %s over the offline browser', (_label, error, kind) => {
            expect(classifyMeetingError(error, offline)).toBe(kind);
        });
    });

    describe('when the network kept the join from connecting', () => {
        const networkFailures = [
            ['our own connection timeout', new Error('Connection timeout after 20000ms')],
            [
                'an unreachable signal server',
                ConnectionError.serverUnreachable('could not establish signal connection: Failed to fetch'),
            ],
            ['a failed websocket', ConnectionError.websocket('could not establish signal connection: websocket error')],
            [
                'a LiveKit timeout',
                ConnectionError.timeout(
                    'could not establish signal connection: signal connection timed out while waiting for the first message'
                ),
            ],
            ['a failed peer connection', ConnectionError.internal('could not establish pc connection')],
            [
                'a peer connection wait cancelled by the server closing the signal',
                ConnectionError.cancelled('room connection has been cancelled'),
            ],
            [
                'a signal socket closed before the join response',
                ConnectionError.internal(
                    'could not establish signal connection: Websocket got closed during a (re)connection attempt: Connection lost'
                ),
            ],
            [
                'a signal socket error before the join response',
                ConnectionError.internal(
                    'could not establish signal connection: Websocket error during a (re)connection attempt: Error'
                ),
            ],
        ] as const;

        it.each(networkFailures)('recognises an unreachable call service for %s before any signal', (_label, error) => {
            expect(classifyMeetingError(error, { wentOffline: false, signalConnected: false })).toBe(
                MeetingErrorKind.CallServiceUnreachable
            );
        });

        it.each(networkFailures)('recognises blocked media for %s after the signal connected', (_label, error) => {
            expect(classifyMeetingError(error, { wentOffline: false, signalConnected: true })).toBe(
                MeetingErrorKind.MediaBlocked
            );
        });
    });

    describe('when the network kept a request of the join from completing', () => {
        const mlsSetupError = (coreError: MeetCoreErrorEnum) =>
            Object.assign(new Error(`MLS setup failed: ${MeetCoreErrorEnum[coreError]}`), {
                userNotified: false,
                coreError,
            });

        it.each([
            ['a timed out api request', createTimeoutError({})],
            ['an api request offline while the browser reports online', createOfflineError({})],
            ['a network error', Object.assign(new Error('Network request failed'), { name: 'NetworkError' })],
            ['a failed meet-core http request', mlsSetupError(MeetCoreErrorEnum.HttpClientError)],
            ['a timed out meet-core request', mlsSetupError(MeetCoreErrorEnum.NetworkTimeout)],
        ])('recognises an unreachable call service for %s, even after the signal connected', (_label, error) => {
            expect(classifyMeetingError(error, { wentOffline: false, signalConnected: false })).toBe(
                MeetingErrorKind.CallServiceUnreachable
            );
            expect(classifyMeetingError(error, { wentOffline: false, signalConnected: true })).toBe(
                MeetingErrorKind.CallServiceUnreachable
            );
        });
    });

    it.each([
        ['a refused token', ConnectionError.notAllowed('could not establish signal connection: invalid token', 401)],
        ['a missing service', ConnectionError.serviceNotFound('v0 path not found', 'v0-rtc')],
        ['a leave request', ConnectionError.leaveRequest('server sent leave', DisconnectReason.ROOM_DELETED)],
        ['a cancelled connection', ConnectionError.cancelled('Signal connection aborted')],
        ['a client initiated disconnect', ConnectionError.cancelled('Client initiated disconnect')],
        ['an aborted connection attempt', ConnectionError.cancelled('Connection attempt aborted')],
        [
            'a signal step without join response',
            ConnectionError.internal('could not establish signal connection: no join response'),
        ],
        [
            'a signal step without any first message',
            ConnectionError.internal('could not establish signal connection: no message received as first message'),
        ],
    ])('does not blame the network for %s', (_label, error) => {
        expect(classifyMeetingError(error, { wentOffline: false, signalConnected: true })).toBe(
            MeetingErrorKind.Unknown
        );
    });

    it.each([false, true])(
        'does not blame the network for a server on an unknown version (signal connected: %s)',
        (signalConnected) => {
            const error = ConnectionError.serverUnreachable(
                'could not establish signal connection: unknown server version'
            );

            expect(classifyMeetingError(error, { wentOffline: false, signalConnected })).toBe(MeetingErrorKind.Unknown);
        }
    );

    it.each([
        [MeetCoreErrorEnum.MlsServerVersionNotSupported, MeetingErrorKind.MeetingOutdated],
        [MeetCoreErrorEnum.CheckDeviceClock, MeetingErrorKind.DeviceClock],
    ])('recognises the meet-core error %s thrown by the MLS setup', (coreError, kind) => {
        const mlsSetupError = Object.assign(new Error('MLS setup failed'), { userNotified: false, coreError });

        expect(classifyMeetingError(mlsSetupError)).toBe(kind);
    });

    it('recognises a wrong meeting password', () => {
        expect(classifyMeetingError(apiError(2026, 'Invalid SRP parameter'))).toBe(MeetingErrorKind.WrongPassword);
    });

    it('recognises an error the user was already notified about', () => {
        const wrongPassword = { ...apiError(2026, 'Invalid SRP parameter'), userNotified: true };

        expect(classifyMeetingError(wrongPassword)).toBe(MeetingErrorKind.AlreadyNotified);
    });

    it('keeps an already notified error out of the api code branches', () => {
        const notified = { ...apiError(2501, 'Meeting does not exist'), userNotified: true };

        expect(classifyMeetingError(notified)).toBe(MeetingErrorKind.AlreadyNotified);
    });

    it.each([
        ['an unknown api code', apiError(9999, 'Something new')],
        ['a server error', { name: 'StatusCodeError', status: 500 }],
        ['an unavailable server', new ApiError('Service Unavailable', 503, 'StatusCodeError')],
        ['an unexpected error', new Error('Failed to decrypt the meeting name')],
        ['no error at all', undefined],
    ])('falls back to unknown for %s', (_label, error) => {
        expect(classifyMeetingError(error)).toBe(MeetingErrorKind.Unknown);
    });

    it('falls back to unknown when the response carries a code but no error message', () => {
        expect(classifyMeetingError({ name: 'StatusCodeError', status: 400, data: { Code: 2501 } })).toBe(
            MeetingErrorKind.Unknown
        );
    });
});
