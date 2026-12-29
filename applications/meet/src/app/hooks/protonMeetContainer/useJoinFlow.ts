import { type MutableRefObject, useCallback, useEffect, useRef } from 'react';
import { useHistory } from 'react-router-dom';

import { useRoomContext } from '@livekit/components-react';
import type { Room } from 'livekit-client';
import { c } from 'ttag';

import useAuthentication from '@proton/components/hooks/useAuthentication';
import { useCreateInstantMeeting } from '@proton/meet/hooks/useCreateInstantMeeting';
import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { roomJoined, setJoiningInProgress } from '@proton/meet/store/slices/connectionSlice';
import { setCurrentMeeting } from '@proton/meet/store/slices/currentMeeting';
import { setIsHostEndingAtTimeLimit } from '@proton/meet/store/slices/meetAppStateSlice';
import {
    meetingInfoThunk,
    refreshMeetingInfoThunk,
    selectMeetingInfoModel,
} from '@proton/meet/store/slices/meetingInfoModel';
import { setIsGuestAdmin } from '@proton/meet/store/slices/participants/participantsSlice';
import { hydrateMeetingPolicies, selectWaitingRoomSetting } from '@proton/meet/store/slices/settings';
import { type JoinError, setJoinError, setMeetingReadyPopupOpen } from '@proton/meet/store/slices/uiStateSlice';
import { selectIsGuest, selectSubscriptionStatus } from '@proton/meet/store/slices/userSlice';
import type { ConnectionPath } from '@proton/meet/telemetry/events';
import { TelemetryMeetConnectionEvents, sendMeetConnectionEvent } from '@proton/meet/telemetry/meetTelemetry';
import { deriveEncryptionKeyFromSessionKey, encryptDisplayNameWithKey } from '@proton/meet/utils/cryptoUtils';
import { getMeetingLink } from '@proton/meet/utils/getMeetingLink';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { CacheType } from '@proton/redux-utilities/interface';
import { sanitizeMessage } from '@proton/sanitize/purify';
import {
    getApiError,
    getApiErrorMessage,
    getIs401Error,
    getIsUnreachableError,
} from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { HTTP_STATUS_CODE, SECOND } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { isMobile } from '@proton/shared/lib/helpers/browser';
import { wait } from '@proton/shared/lib/helpers/promise';
import { useFlag } from '@proton/unleash/useFlag';
import noop from '@proton/utils/noop';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { retryJoinStep } from '../../meetingConnection/rejoinAttempts';
import type { ConnectWithMlsResult, MeetingAccessDetails } from '../../meetingConnection/types';
import type { UseMeetingConnectionResult } from '../../meetingConnection/useMeetingConnection';
import { type JoinTimer, createJoinTimer, trackJoinSucceeded } from '../../telemetry/joinPerformance';
import { sendMeetingLeft, trackCallJoined } from '../../telemetry/meetingLeft';
import type { JoinTelemetryDimensions } from '../../telemetry/useJoinTelemetryDimensions';
import { getIceCandidateInfo } from '../../utils/checkIfUsingTurnRelay';
import { MeetingErrorKind, classifyMeetingError } from '../../utils/classifyMeetingError';
import { isWebRtcSupported } from '../../utils/isWebRtcSupported';
import { type JoinConnectionWatch, watchJoinConnection } from '../../utils/watchJoinConnection';
import { callMeetCoreOrRestart } from '../../wasm/meetCoreStallRecovery';
import { useMeetingAuthentication } from '../srp/useMeetingAuthentication';
import { logJoinStats } from '../telemetry/meetingTelemetry';
import { getUrlWithoutProtocol } from '../telemetry/utils';
import { useNotifyError } from '../useNotifyError';
import { useStableCallback } from '../useStableCallback';
import { useInvalidMeetingLink } from './useInvalidMeetingLink';
import { useSessionKey } from './useSessionKey';
import { useWaitingRoom } from './waitingRoom/useWaitingRoom';

interface UseJoinFlowParams {
    urlMeetingLinkName: string;
    urlMeetingPassword: string;
    isInstantJoin: boolean;
    setDisplayName: (name: string) => void;
    connectWithMls: UseMeetingConnectionResult['connectWithMls'];
    websocketUrlRef: MutableRefObject<string | null>;
    decryptionKeyRef: MutableRefObject<CryptoKey | null>;
    accessTokenRef: MutableRefObject<string | null>;
    meetingLinkRef: MutableRefObject<string | null>;
    meetingLinkNameRef: MutableRefObject<string>;
    joinedRoomLoggedRef: MutableRefObject<boolean>;
    isUsingTurnRelay: boolean;
    reportMeetError: ReportMeetError;
    displayName: string;
    cleanupMlsState: () => void;
    disallowHealthCheck: () => void;
    leave: UseMeetingConnectionResult['leave'];
    joinTelemetryDimensions: JoinTelemetryDimensions;
    connectionPath: ConnectionPath;
}

export interface UseJoinFlowResult {
    joinMeeting: (displayName: string, meetingLinkName?: string) => Promise<void>;
    joinInstantMeeting: (displayName: string) => Promise<void>;
    waitingRoomProviderProps: ReturnType<typeof useWaitingRoom>['providerProps'];
}

// Only joins slower than this are reported while the telemetry kill switch is on
const SLOW_JOIN_THRESHOLD_MS = 15 * SECOND;

// The meeting grant is gone (password changed, evicted) or the session behind it is no longer valid
const isMeetingSessionLost = (error: unknown) => {
    const { status, code } = getApiError(error);
    return status === HTTP_STATUS_CODE.UNAUTHORIZED || code === API_CUSTOM_ERROR_CODES.PERMISSION_DENIED;
};

const connectionJoinErrorByMeetingErrorKind: Partial<Record<MeetingErrorKind, JoinError>> = {
    [MeetingErrorKind.Offline]: 'connectionOffline',
    [MeetingErrorKind.CallServiceUnreachable]: 'connectionServiceUnreachable',
    [MeetingErrorKind.MediaBlocked]: 'connectionMediaBlocked',
};

const notifiedJoinErrorByMeetingErrorKind: Partial<Record<MeetingErrorKind, JoinError>> = {
    ...connectionJoinErrorByMeetingErrorKind,
    [MeetingErrorKind.MeetingNotAllowed]: 'meetingNotAllowed',
    [MeetingErrorKind.MeetingLocked]: 'meetingLocked',
};

const joinErrorByMeetingErrorKind: Partial<Record<MeetingErrorKind, JoinError>> = {
    ...notifiedJoinErrorByMeetingErrorKind,
    [MeetingErrorKind.MeetingOutdated]: 'meetingOutdated',
    [MeetingErrorKind.DeviceClock]: 'deviceClock',
    [MeetingErrorKind.WrongPassword]: 'wrongPassword',
};

const unreportedJoinFailures = new Set([MeetingErrorKind.MeetingGone, MeetingErrorKind.Offline]);

type JoinOutcome =
    | { outcome: 'success' }
    | { outcome: 'cancelled' }
    | { outcome: 'failed'; errorKind: MeetingErrorKind };

type JoinAttemptOutcome = JoinOutcome | { outcome: 'waiting_room' };

const getNetworkHints = () => {
    const connection = (navigator as any).connection;
    if (!connection) {
        return {};
    }
    return {
        networkEffectiveType: connection.effectiveType as string | undefined,
        networkRtt: connection.rtt as number | undefined,
        networkDownlink: connection.downlink as number | undefined,
    };
};

const gatherAndLogJoinStats = async ({
    connectResult,
    tokenFetchMs,
    room,
    meetingLinkName,
    isInstantJoin,
    websocketUrl,
    totalJoinMs,
    isUsingTurnRelay,
    reportMeetError,
}: {
    connectResult?: ConnectWithMlsResult;
    tokenFetchMs: number | null;
    room: Room;
    meetingLinkName: string;
    isInstantJoin: boolean;
    websocketUrl: string | undefined;
    totalJoinMs: number | null;
    isUsingTurnRelay: boolean;
    reportMeetError: ReportMeetError;
}) => {
    const joinStats = {
        roomId: meetingLinkName,
        meetingLinkName,
        isReconnect: false,
        isInstantJoin,
        tokenFetchMs,
        mlsSetupMs: connectResult?.mlsSetupMs ?? null,
        livekitConnectMs: connectResult?.livekitConnectMs ?? null,
        websocketUrl,
        totalJoinMs,
        stunFailed: connectResult?.connectionInfo.stunFailed ?? false,
        turnFallback: isUsingTurnRelay,
        connectionAttempts: connectResult?.connectionInfo.connectionAttempts ?? 0,
    };

    try {
        const [participantCount, iceCandidateInfo, deviceInitMs] = await Promise.all([
            connectResult?.participantCountPromise ?? Promise.resolve(undefined),
            totalJoinMs !== null ? getIceCandidateInfo(room) : Promise.resolve({}),
            connectResult?.deviceInitMs ?? null,
        ]);

        logJoinStats({
            ...joinStats,
            deviceInitMs,
            participantCount: participantCount ?? 0,
            ...iceCandidateInfo,
            ...getNetworkHints(),
        });
    } catch (error) {
        reportMeetError('Failed to gather and log join stats', {
            context: {
                error: error instanceof Error ? error.message : String(error),
                name: error instanceof Error ? error.name : 'UnknownError',
                joinStats,
            },
        });
    }
};

export const useJoinFlow = ({
    urlMeetingLinkName,
    urlMeetingPassword,
    isInstantJoin,
    setDisplayName,
    connectWithMls,
    websocketUrlRef,
    decryptionKeyRef,
    accessTokenRef,
    meetingLinkRef,
    meetingLinkNameRef,
    joinedRoomLoggedRef,
    isUsingTurnRelay,
    reportMeetError,
    displayName,
    cleanupMlsState,
    disallowHealthCheck,
    leave,
    joinTelemetryDimensions,
    connectionPath,
}: UseJoinFlowParams): UseJoinFlowResult => {
    const dispatch = useMeetDispatch();
    const { getAccessDetails, initHandshake } = useMeetingAuthentication();
    const room = useRoomContext();
    const history = useHistory();
    const meetCoreClient = useMeetCoreClient();
    const notifyJoinError = useNotifyError();
    const { handleInvalidMeetingLink } = useInvalidMeetingLink();
    const createInstantMeeting = useCreateInstantMeeting();
    const authentication = useAuthentication();
    const isGuest = useMeetSelector(selectIsGuest);
    const { isPaidUser } = useMeetSelector(selectSubscriptionStatus);
    const waitingRoomSetting = useMeetSelector(selectWaitingRoomSetting);
    const prejoinMeetingInfoModel = useMeetSelector(selectMeetingInfoModel);

    const isMeetClientMetricsLogEnabled = useFlag('MeetClientMetricsLog');
    const meetJoinTelemetryEnabled = useFlag('MeetJoinTelemetry');
    const telemetryKillSwitchEnabled = useFlag('MeetQualityTelemetryKillSwitch');

    const joinBlockedRef = useRef(false);
    const loadingStartTimeRef = useRef(0);
    const joinTimerRef = useRef<JoinTimer>(createJoinTimer());
    const waitingRoomAccessDetailsRef = useRef<MeetingAccessDetails | null>(null);

    const leftJoinPageRef = useRef(false);
    const joinAbortControllerRef = useRef(new AbortController());
    useEffect(() => {
        const joinAbortController = new AbortController();
        joinAbortControllerRef.current = joinAbortController;
        leftJoinPageRef.current = false;
        return () => {
            leftJoinPageRef.current = true;
            joinAbortController.abort();
            sendMeetingLeft('user');
        };
    }, []);

    /** Leaves a meeting the person connected to after they left the join page. */
    const leaveIfLeftJoinPage = () => {
        if (!leftJoinPageRef.current) {
            return false;
        }
        // TODO MEET-1554: remove with the MeetConnectionOwner flag
        if (leave) {
            void leave({ reason: 'leftJoinPage' });
        } else {
            void room.disconnect();
            void meetCoreClient.leaveMeeting().catch(noop);
        }
        return true;
    };

    const { getSessionKey, getSessionKeyBase64 } = useSessionKey({ urlMeetingPassword });

    const updateAccessToken = (accessToken: string) => {
        accessTokenRef.current = accessToken;
    };

    const handleWebRtcUnsupported = () => {
        if (!isWebRtcSupported()) {
            dispatch(setJoinError('webRtcUnsupported'));
            throw new Error('Your browser does not support WebRTC');
        }
    };

    const showJoinFailure = (errorKind: MeetingErrorKind, fallbackJoinError: JoinError) => {
        switch (errorKind) {
            case MeetingErrorKind.MeetingGone:
                handleInvalidMeetingLink();
                return;
            case MeetingErrorKind.AlreadyNotified:
                return;
            default:
                dispatch(setJoinError(joinErrorByMeetingErrorKind[errorKind] ?? fallbackJoinError));
        }
    };

    // The join requests are silenced, so their server message is shown here when no modal explains the failure.
    // Unsilenced, these would not have toasted either: createApi shows a 5xx as the unreachable status, a cancel is
    // the user closing a verification modal, and a 401 is silenced by the unauth API or ends as an inactive session
    const notifyJoinFailed = (error: unknown) => {
        const isNeverToasted =
            getIsUnreachableError(error) || getIs401Error(error) || (error as { cancel?: boolean } | undefined)?.cancel;
        const serverMessage = isNeverToasted ? undefined : getApiErrorMessage(error);
        if (serverMessage) {
            notifyJoinError(serverMessage);
        }
        notifyJoinError(c('Error').t`Failed to join meeting. Please try again.`);
    };

    const notifyJoinFailure = (errorKind: MeetingErrorKind, error: unknown) => {
        switch (errorKind) {
            case MeetingErrorKind.MeetingGone:
                handleInvalidMeetingLink();
                return;
            case MeetingErrorKind.AlreadyNotified:
                return;
        }

        const joinError = notifiedJoinErrorByMeetingErrorKind[errorKind];
        if (joinError) {
            dispatch(setJoinError(joinError));
        } else {
            notifyJoinFailed(error);
        }
    };

    const logJoinedRoomFailed = async (code: string | undefined) => {
        try {
            await meetCoreClient.logJoinedRoomFailed(code);
        } catch (error) {
            reportMeetError('Failed to log joined room failed', { context: { error } });
        }
    };

    // Runs once the person is in the meeting, where a join error would offer them to join again
    const refreshMeetingInfoAfterJoin = async (meetingLinkName: string, meetingPassword: string) => {
        try {
            // ExpirationTime only exists once the meeting started
            await dispatch(refreshMeetingInfoThunk({ meetingLinkName, meetingPassword }));
        } catch (error) {
            reportMeetError('Failed to refresh meeting info after joining', { context: { error } });
        }
    };

    const fetchJoinAccessDetails = async ({
        meetingLinkName,
        displayName,
        decryptionKey,
    }: {
        meetingLinkName: string;
        displayName: string;
        decryptionKey: CryptoKey | null;
    }) => {
        const encryptedDisplayName = decryptionKey
            ? await encryptDisplayNameWithKey(decryptionKey, sanitizeMessage(displayName))
            : '';
        return retryJoinStep(() => getAccessDetails({ meetingLinkName, encryptedDisplayName, silence: true }), {
            signal: joinAbortControllerRef.current.signal,
        });
    };

    const handleJoin = async ({
        displayName,
        meetingLinkName,
        meetingPassword,
        isWaitingRoom = false,
        accessDetails,
        fallbackJoinError = 'joinFailed',
        failureFeedback = 'modal',
        connectionWatch,
    }: {
        displayName: string;
        meetingLinkName: string;
        meetingPassword: string;
        isWaitingRoom?: boolean;
        accessDetails?: MeetingAccessDetails;
        fallbackJoinError?: JoinError;
        failureFeedback?: 'modal' | 'notification';
        connectionWatch: JoinConnectionWatch;
    }): Promise<JoinOutcome> => {
        setDisplayName(displayName);
        // Set before connecting: a failed join can still complete through the rejoin, and leaving reads it
        meetingLinkRef.current = getMeetingLink(meetingLinkName, meetingPassword);

        let connectResult: ConnectWithMlsResult | undefined;
        let tokenFetchMs: number | null = null;

        try {
            const sessionKey = await getSessionKey(meetingLinkName, meetingPassword);
            const decryptionKey = sessionKey ? await deriveEncryptionKeyFromSessionKey(sessionKey) : null;
            decryptionKeyRef.current = decryptionKey;

            const tokenFetchStart = performance.now();
            const joinAccessDetails =
                accessDetails ?? (await fetchJoinAccessDetails({ meetingLinkName, displayName, decryptionKey }));
            tokenFetchMs = Math.round(performance.now() - tokenFetchStart);
            if (leftJoinPageRef.current) {
                return { outcome: 'cancelled' };
            }

            connectResult = await connectWithMls({
                meetingLinkName,
                meetingPassword,
                displayName,
                timeoutMs: 20 * SECOND,
                queryParticipantsCount: true,
                isWaitingRoom,
                accessDetails: joinAccessDetails,
                notifyMlsErrors: failureFeedback === 'notification' ? 'actionable' : 'none',
            });
            if (leaveIfLeftJoinPage()) {
                return { outcome: 'cancelled' };
            }

            trackJoinSucceeded({
                room,
                joinTimer: joinTimerRef.current,
                connectedAt: performance.now(),
                ...joinTelemetryDimensions,
                connectPhases: {
                    tokenFetchMs,
                    mlsSetupMs: connectResult.mlsSetupMs,
                    e2eeEnableMs: connectResult.e2eeEnableMs,
                    livekitConnectMs: connectResult.livekitConnectMs,
                },
                deviceInitMs: connectResult.deviceInitMs,
                getIceCandidateInfo: () => getIceCandidateInfo(room),
            });

            if (meetJoinTelemetryEnabled) {
                const totalJoinMs = Date.now() - loadingStartTimeRef.current;

                // Off, every successful join is reported so the tail can be read against a baseline.
                // On, only slow joins are, which is all the volume the kill switch is meant to leave.
                if (!telemetryKillSwitchEnabled || totalJoinMs > SLOW_JOIN_THRESHOLD_MS) {
                    void gatherAndLogJoinStats({
                        room,
                        meetingLinkName,
                        connectResult,
                        tokenFetchMs,
                        isInstantJoin,
                        websocketUrl: getUrlWithoutProtocol(connectResult.websocketUrl),
                        totalJoinMs,
                        isUsingTurnRelay,
                        reportMeetError,
                    });
                }
            }

            trackCallJoined(connectionPath);

            // In case of mobile devices we need to set these states early, as the camera preview being active while initializing the devices for LiveKit causes issues.
            if (isMobile()) {
                dispatch(roomJoined());
                await wait(50);
            }

            const originalOnTokenRefresh = room.engine.client.onTokenRefresh;

            room.engine.client.onTokenRefresh = (token) => {
                updateAccessToken(token);
                originalOnTokenRefresh?.(token);
            };

            if (!isMobile()) {
                dispatch(roomJoined());
            }

            // Log successful room join (only once)
            if (!joinedRoomLoggedRef.current && meetCoreClient && isMeetClientMetricsLogEnabled) {
                joinedRoomLoggedRef.current = true;
                try {
                    await meetCoreClient.logJoinedRoom();
                } catch (error) {
                    reportMeetError('Failed to log joined room', { context: { error } });
                }
            }

            return { outcome: 'success' };
        } catch (error: any) {
            if (leftJoinPageRef.current) {
                return { outcome: 'cancelled' };
            }

            if (meetJoinTelemetryEnabled) {
                void gatherAndLogJoinStats({
                    room,
                    meetingLinkName,
                    connectResult,
                    tokenFetchMs,
                    isInstantJoin,
                    websocketUrl: websocketUrlRef.current ? getUrlWithoutProtocol(websocketUrlRef.current) : undefined,
                    totalJoinMs: null,
                    isUsingTurnRelay,
                    reportMeetError,
                });
            }

            const errorKind = classifyMeetingError(error, connectionWatch.read());

            if (!unreportedJoinFailures.has(errorKind)) {
                reportMeetError('Failed to join meeting', { context: { error } });
            }

            dispatch(setJoiningInProgress(false));
            joinBlockedRef.current = false;

            if (failureFeedback === 'notification') {
                notifyJoinFailure(errorKind, error);
            } else {
                showJoinFailure(errorKind, fallbackJoinError);
            }

            const { code } = getApiError(error);
            meetingLogger.info('[telemetry] logJoinedRoomFailed', { code });

            if (isMeetClientMetricsLogEnabled) {
                void logJoinedRoomFailed(code ? String(code) : undefined);
            }

            return { outcome: 'failed', errorKind };
        }
    };

    const runJoinAttempt = async (isAfterAdmission: boolean, attempt: () => Promise<JoinAttemptOutcome>) => {
        const startMs = Date.now();
        const result = await attempt();
        sendMeetConnectionEvent(
            TelemetryMeetConnectionEvents.join_finished,
            {
                joinSource: joinTelemetryDimensions.joinSource,
                isAfterAdmission,
                outcome: result.outcome,
                errorKind: result.outcome === 'failed' ? result.errorKind : 'n/a',
                connectionPath,
            },
            { durationMs: Date.now() - startMs }
        );
    };

    // The first meet-core call of a join: after a long connection loss a request that never fails can still hold
    // meet-core's state lock, and the join would wait behind it for good (the readmission after a long drop).
    // Resolves false when meet-core could not be restarted (the direct client cannot be), as the join cannot go on.
    const logStartToJoinRoom = async () => {
        try {
            const outcome = await callMeetCoreOrRestart(meetCoreClient, () => meetCoreClient.logStartToJoinRoom(), {
                name: 'logStartToJoinRoom',
                reportMeetError,
            });
            return outcome !== 'stuck';
        } catch (error) {
            reportMeetError('Failed to log start to join room', { context: { error } });
        }
        return true;
    };

    const attemptJoinInstantMeeting = async (displayName: string): Promise<JoinAttemptOutcome> => {
        const connectionWatch = watchJoinConnection(room);
        dispatch(setJoiningInProgress(true));

        joinBlockedRef.current = true;

        loadingStartTimeRef.current = Date.now();
        joinTimerRef.current = createJoinTimer();

        // Before the meeting is created, so a meet-core init failure does not leave it behind
        try {
            await meetCoreClient.whenReady();
        } catch {
            dispatch(setJoiningInProgress(false));
            joinBlockedRef.current = false;
            dispatch(setJoinError('startFailed'));
            return { outcome: 'failed', errorKind: MeetingErrorKind.Unknown };
        }
        if (leftJoinPageRef.current) {
            return { outcome: 'cancelled' };
        }

        if (!(await logStartToJoinRoom())) {
            connectionWatch.stop();
            dispatch(setJoiningInProgress(false));
            joinBlockedRef.current = false;
            showJoinFailure(MeetingErrorKind.CallServiceUnreachable, 'joinFailed');
            return { outcome: 'failed', errorKind: MeetingErrorKind.CallServiceUnreachable };
        }

        let result: JoinOutcome;
        try {
            // A single attempt: the create sends no idempotency key, so a failure can follow a committed meeting
            const { meetingLinkName, passwordBase } = await createInstantMeeting({
                params: {},
                isGuest: isGuest,
                isPaidUser,
                waitingRoom: waitingRoomSetting,
            });
            if (leftJoinPageRef.current) {
                return { outcome: 'cancelled' };
            }
            meetingLinkNameRef.current = meetingLinkName;

            const { meetingInfo } = await retryJoinStep(
                async () => {
                    const handshakeInfo = await joinTimerRef.current.measure('srpMs', initHandshake(meetingLinkName));
                    return joinTimerRef.current.measure(
                        'meetingInfoMs',
                        dispatch(
                            meetingInfoThunk({
                                meetingLinkName,
                                meetingPassword: passwordBase,
                                handshakeInfo,
                                silence: true,
                            })
                        )
                    );
                },
                { signal: joinAbortControllerRef.current.signal }
            );
            if (leftJoinPageRef.current) {
                return { outcome: 'cancelled' };
            }

            const waitingRoom = !!meetingInfo.WaitingRoom;

            dispatch(setCurrentMeeting({ meetingLinkName, meetingPassword: passwordBase }));
            dispatch(hydrateMeetingPolicies(meetingInfo));
            dispatch(setMeetingReadyPopupOpen(true));

            result = await handleJoin({
                displayName,
                meetingLinkName,
                meetingPassword: passwordBase,
                isWaitingRoom: waitingRoom,
                fallbackJoinError: 'startFailed',
                connectionWatch,
            });

            if (result.outcome === 'success') {
                await refreshMeetingInfoAfterJoin(meetingLinkName, passwordBase);
                if (leaveIfLeftJoinPage()) {
                    return result;
                }

                dispatch(setIsGuestAdmin(isGuest));

                history.push(getMeetingLink(meetingLinkName, passwordBase));
            }
        } catch (error: any) {
            if (leftJoinPageRef.current) {
                return { outcome: 'cancelled' };
            }
            const errorKind = classifyMeetingError(error, connectionWatch.read());

            if (!unreportedJoinFailures.has(errorKind)) {
                reportMeetError('Failed to create instant meeting', { context: { error } });
            }

            dispatch(setJoiningInProgress(false));

            showJoinFailure(errorKind, 'startFailed');
            result = { outcome: 'failed', errorKind };
        } finally {
            connectionWatch.stop();
        }

        joinBlockedRef.current = false;
        return result;
    };

    const joinInstantMeeting = async (displayName: string) => {
        handleWebRtcUnsupported();

        if (joinBlockedRef.current) {
            return;
        }
        await runJoinAttempt(false, () => attemptJoinInstantMeeting(displayName));
    };

    const cleanupWaitingRoomJoin = useCallback(() => {
        disallowHealthCheck();
        cleanupMlsState();
    }, [disallowHealthCheck, cleanupMlsState]);

    const getGuestWaitingRoomAccessToken = async (meetingLinkName: string) => {
        setDisplayName(displayName);
        const sanitizedParticipantName = sanitizeMessage(displayName);
        const sessionKey = await getSessionKey(meetingLinkName);
        if (!sessionKey) {
            throw new Error('Failed to decrypt session key for waiting room');
        }
        const decryptionKey = await deriveEncryptionKeyFromSessionKey(sessionKey);
        decryptionKeyRef.current = decryptionKey;
        const encryptedDisplayName = await encryptDisplayNameWithKey(decryptionKey, sanitizedParticipantName);
        const { accessToken, websocketUrl } = await retryJoinStep(
            () => getAccessDetails({ meetingLinkName, encryptedDisplayName, silence: true }),
            { signal: joinAbortControllerRef.current.signal }
        );
        accessTokenRef.current = accessToken;
        waitingRoomAccessDetailsRef.current = { accessToken, websocketUrl };
        return accessToken;
    };

    const handleGuestSessionFailure = (reportMessage: string, error: any) => {
        if (leftJoinPageRef.current) {
            return;
        }
        const errorKind = classifyMeetingError(error, { wentOffline: !navigator.onLine, signalConnected: false });

        if (!unreportedJoinFailures.has(errorKind)) {
            reportMeetError(reportMessage, { context: { error } });
        }

        const connectionJoinError = connectionJoinErrorByMeetingErrorKind[errorKind];

        if (errorKind === MeetingErrorKind.WrongPassword) {
            dispatch(setJoinError('wrongPassword'));
        } else if (connectionJoinError) {
            dispatch(setJoinError(connectionJoinError));
        } else if (!error?.userNotified) {
            notifyJoinFailed(error);
        }
    };

    const getSessionId = () => (authentication.hasSession() ? authentication.getUID() : undefined);

    const prepareGuestSession = useStableCallback(async (meetingLinkName: string) => {
        try {
            const accessToken = await getGuestWaitingRoomAccessToken(meetingLinkName);
            await meetCoreClient.prepareMlsSessionForWaitingRoom(
                accessToken,
                meetingLinkName,
                urlMeetingPassword,
                getSessionId()
            );
            return !leftJoinPageRef.current;
        } catch (error: any) {
            handleGuestSessionFailure('Failed to prepare MLS session for waiting room', error);
            return false;
        }
    });

    const refreshGuestSession = useStableCallback(async (meetingLinkName: string) => {
        try {
            const accessToken = await getGuestWaitingRoomAccessToken(meetingLinkName);
            await meetCoreClient.refreshWaitingRoomGuestSessionForJoinRequest(
                accessToken,
                meetingLinkName,
                urlMeetingPassword,
                getSessionId()
            );
            return !leftJoinPageRef.current;
        } catch (error: any) {
            handleGuestSessionFailure('Failed to refresh guest session for waiting room', error);
            return false;
        }
    });

    const attemptJoinAfterAdmission = async (meetingLinkName: string): Promise<JoinAttemptOutcome> => {
        dispatch(setJoiningInProgress(true));
        const connectionWatch = watchJoinConnection(room);
        let result: JoinOutcome;
        try {
            result = await handleJoin({
                displayName,
                meetingLinkName,
                meetingPassword: urlMeetingPassword,
                isWaitingRoom: true,
                accessDetails: waitingRoomAccessDetailsRef.current ?? undefined,
                failureFeedback: 'notification',
                connectionWatch,
            });
        } finally {
            connectionWatch.stop();
        }

        if (result.outcome === 'success') {
            await refreshMeetingInfoAfterJoin(meetingLinkName, urlMeetingPassword);
        }
        return result;
    };

    const joinAfterAdmission = useStableCallback(async (meetingLinkName: string) => {
        await runJoinAttempt(true, () => attemptJoinAfterAdmission(meetingLinkName));
    });

    const { beginJoin: beginWaitingRoomJoin, providerProps: waitingRoomProviderProps } = useWaitingRoom({
        meetingLinkName: urlMeetingLinkName,
        getSessionKeyBase64,
        prepareGuestSession,
        refreshGuestSession,
        joinAfterAdmission,
        cleanupJoin: cleanupWaitingRoomJoin,
    });

    const getMeetingInfoForJoin = async (meetingLinkName: string) => {
        // The backend keeps the grant from the prejoin's handshake on this session, so only the data is read again
        if (prejoinMeetingInfoModel.value?.meetingLinkName === meetingLinkName) {
            try {
                const { meetingInfo } = await joinTimerRef.current.measure(
                    'meetingInfoMs',
                    dispatch(
                        refreshMeetingInfoThunk({
                            meetingLinkName,
                            meetingPassword: urlMeetingPassword,
                            silence: true,
                        })
                    )
                );
                return meetingInfo;
            } catch (error) {
                if (!isMeetingSessionLost(error)) {
                    throw error;
                }
            }
        }

        const handshakeInfo = await joinTimerRef.current.measure('srpMs', initHandshake(meetingLinkName));
        const { meetingInfo } = await joinTimerRef.current.measure(
            'meetingInfoMs',
            dispatch(
                meetingInfoThunk({
                    meetingLinkName,
                    meetingPassword: urlMeetingPassword,
                    handshakeInfo,
                    cache: CacheType.None,
                    silence: true,
                })
            )
        );
        return meetingInfo;
    };

    const attemptJoinMeeting = async (displayName: string, meetingLinkName: string): Promise<JoinAttemptOutcome> => {
        const connectionWatch = watchJoinConnection(room);
        dispatch(setJoiningInProgress(true));

        joinBlockedRef.current = true;

        loadingStartTimeRef.current = Date.now();
        joinTimerRef.current = createJoinTimer();

        if (!(await logStartToJoinRoom())) {
            connectionWatch.stop();
            dispatch(setJoiningInProgress(false));
            joinBlockedRef.current = false;
            showJoinFailure(MeetingErrorKind.CallServiceUnreachable, 'joinFailed');
            return { outcome: 'failed', errorKind: MeetingErrorKind.CallServiceUnreachable };
        }

        let result: JoinOutcome;
        try {
            let meetingInfo;

            try {
                meetingInfo = await retryJoinStep(() => getMeetingInfoForJoin(meetingLinkName), {
                    signal: joinAbortControllerRef.current.signal,
                });
            } catch (error: any) {
                dispatch(setJoiningInProgress(false));
                joinBlockedRef.current = false;
                if (leftJoinPageRef.current) {
                    return { outcome: 'cancelled' };
                }

                const errorKind = classifyMeetingError(error, connectionWatch.read());
                showJoinFailure(errorKind, 'joinFailed');

                return { outcome: 'failed', errorKind };
            }
            if (leftJoinPageRef.current) {
                return { outcome: 'cancelled' };
            }

            dispatch(hydrateMeetingPolicies(meetingInfo));

            const waitingRoom = await beginWaitingRoomJoin(meetingLinkName, {
                canManageWaitingRoom: !!meetingInfo.ManageWaitingRoom,
                waitingRoom: !!meetingInfo.WaitingRoom,
            });
            if (waitingRoom.handled) {
                // Guest is now in the waiting room; the real join happens after the host admits them.
                dispatch(setJoiningInProgress(false));
                joinBlockedRef.current = false;
                return { outcome: 'waiting_room' };
            }

            result = await handleJoin({
                displayName,
                meetingLinkName,
                meetingPassword: urlMeetingPassword,
                isWaitingRoom: waitingRoom.isWaitingRoomHostJoin,
                connectionWatch,
            });

            if (result.outcome === 'success') {
                await refreshMeetingInfoAfterJoin(meetingLinkName, urlMeetingPassword);
            }
        } catch (error: any) {
            const errorKind = classifyMeetingError(error, connectionWatch.read());

            if (!unreportedJoinFailures.has(errorKind)) {
                reportMeetError('Failed to join meeting', { context: { error } });
            }

            dispatch(setJoiningInProgress(false));

            showJoinFailure(errorKind, 'joinFailed');
            result = { outcome: 'failed', errorKind };
        } finally {
            connectionWatch.stop();
        }

        joinBlockedRef.current = false;
        return result;
    };

    const joinMeeting = async (displayName: string, meetingLinkName: string = urlMeetingLinkName) => {
        dispatch(setIsHostEndingAtTimeLimit(false));
        meetingLinkNameRef.current = meetingLinkName;
        handleWebRtcUnsupported();

        if (joinBlockedRef.current) {
            return;
        }

        await runJoinAttempt(false, () => attemptJoinMeeting(displayName, meetingLinkName));
    };

    return {
        joinMeeting,
        joinInstantMeeting,
        waitingRoomProviderProps,
    };
};
