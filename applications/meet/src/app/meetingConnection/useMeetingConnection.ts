import { type MutableRefObject, useEffect, useRef, useState } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { RejoinReasonInfo } from '@proton-meet/proton-meet-core';

import { useApi } from '@proton/app-context/useApi';
import { useMeetDispatch, useMeetSelector, useMeetStore } from '@proton/meet/store/hooks';
import {
    setIsReconnecting,
    roomJoined,
    setMlsRetrying,
    setPrejoinParticipantCount,
    setReconnectionFailed,
} from '@proton/meet/store/slices/connectionSlice';
import { addKeyRotationLog, selectCanManageWaitingRoom } from '@proton/meet/store/slices/currentMeeting';
import { setUserCameraIntent, setUserMicrophoneIntent } from '@proton/meet/store/slices/deviceManagementSlice';
import {
    selectInitialAudioState,
    selectInitialCameraState,
    selectUserCameraIntent,
    selectUserMicrophoneIntent,
} from '@proton/meet/store/slices/deviceManagementSlice/selectors';
import { refreshMeetingInfoThunk } from '@proton/meet/store/slices/meetingInfoModel';
import { resetParticipantMaps } from '@proton/meet/store/slices/participants/participantsSlice';
import { hydrateMeetingPolicies, selectWaitingRoomSetting } from '@proton/meet/store/slices/settings';
import type {
    ConnectionPath,
    RejoinFailureReasonDimension,
    RejoinOutcomeDimension,
} from '@proton/meet/telemetry/events';
import { TelemetryMeetConnectionEvents, sendMeetConnectionEvent } from '@proton/meet/telemetry/meetTelemetry';
import { encryptDisplayNameWithKey } from '@proton/meet/utils/cryptoUtils';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { sanitizeMessage } from '@proton/sanitize/purify';
import { getIsConnectionIssue } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { SECOND } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { useFlag } from '@proton/unleash/useFlag';
import { useGetFlag } from '@proton/unleash/useGetFlag';
import noop from '@proton/utils/noop';

import { useMeetCoreClient } from '../contexts/MeetCoreClientContext';
import type { MlsErrorNotifications, UseMlsSessionResult } from '../hooks/protonMeetContainer/useMlsSession';
import { useShowMeetingEnded } from '../hooks/protonMeetContainer/useShowMeetingEnded';
import { useMeetingAuthentication } from '../hooks/srp/useMeetingAuthentication';
import type { UseKeyManagementResult } from '../hooks/useKeyManagement';
import type { UseLiveKitConnectionResult } from '../hooks/useLiveKitConnection';
import { useStableCallback } from '../hooks/useStableCallback';
import { sendMeetingLeft, trackCallJoined, trackConnectionState, trackRejoinRun } from '../telemetry/meetingLeft';
import type { InitializeDevices } from '../types';
import type { ProtonMeetKeyProvider } from '../utils/ProtonMeetKeyProvider';
import type { KeyRotationScheduler } from '../utils/SeamlessKeyRotationScheduler';
import { MeetingErrorKind, classifyMeetingError } from '../utils/classifyMeetingError';
import {
    MEET_CORE_JOIN_TIMEOUT_MS,
    callMeetCoreWithinDeadline,
    leaveMeetingOrRestart,
} from '../wasm/meetCoreStallRecovery';
import { MeetingConnection, type RejoinStatus } from './MeetingConnection';
import { type RejoinOutcome, runRejoinAttempts } from './rejoinAttempts';
import {
    AUTOMATIC_REJOIN_RUN_LIMIT,
    AUTOMATIC_REJOIN_RUN_WINDOW_MS,
    canStartAutomaticRejoinRun,
    recordAutomaticRejoinRunStart,
} from './rejoinRunLimit';
import { useConnectionReactions } from './useConnectionReactions';

export interface MeetingAccessDetails {
    accessToken: string;
    websocketUrl: string;
}

export interface ConnectWithMlsParams {
    meetingLinkName: string;
    meetingPassword: string;
    displayName: string;
    timeoutMs: number;
    queryParticipantsCount?: boolean;
    desiredCameraState?: boolean;
    desiredMicrophoneState?: boolean;
    resetParticipantsBeforeFetch?: boolean;
    isWaitingRoom?: boolean;
    accessDetails?: MeetingAccessDetails;
    signal?: AbortSignal;
    notifyMlsErrors: MlsErrorNotifications;
    silencedAccessTokenErrors?: boolean | number[];
}

export interface ConnectionRun {
    startHealthCheck: () => void;
    stopHealthCheck: () => void;
    onMlsSyncFailed: () => void;
}

type ConnectionInfo = Awaited<ReturnType<UseLiveKitConnectionResult['connectWithStunFallbackToTurnRelay']>>;

export interface ConnectWithMlsResult {
    connectionInfo: ConnectionInfo;
    tokenFetchMs: number;
    mlsSetupMs: number;
    e2eeEnableMs: number;
    livekitConnectMs: number;
    /** Resolves once the devices initialized or their timeout passed; the connection does not wait for it. */
    deviceInitMs: Promise<number>;
    websocketUrl: string;
    participantCountPromise: Promise<number | undefined>;
}

interface UseMeetingConnectionParams {
    meetingLinkRef: MutableRefObject<string | null>;
    meetingLinkNameRef: MutableRefObject<string>;
    meetingPassword: string;
    displayName: string;
    decryptionKeyRef: MutableRefObject<CryptoKey | null>;
    mlsSetupDone: MutableRefObject<boolean>;
    accessTokenRef: MutableRefObject<string | null>;
    keyProvider: ProtonMeetKeyProvider;
    keyRotationScheduler: KeyRotationScheduler;
    handleMlsSetup: UseMlsSessionResult['handleMlsSetup'];
    reportMLSRelatedError: UseKeyManagementResult['reportMLSRelatedError'];
    connectWithStunFallbackToTurnRelay: UseLiveKitConnectionResult['connectWithStunFallbackToTurnRelay'];
    cleanupMlsState: () => void;
    allowHealthCheck: () => void;
    disallowHealthCheck: () => void;
    initializeDevices: InitializeDevices;
    getParticipants: (meetingLinkName: string) => Promise<void>;
    getQueryParticipantsCount: (meetingLinkName: string) => Promise<number | undefined>;
    reportMeetError: (msg: string, options?: unknown) => void;
    triggerFullReconnectionRef: MutableRefObject<(reason: RejoinReasonInfo) => void>;
    stopPiP: () => Promise<void>;
    instantMeetingRef: MutableRefObject<boolean>;
    joinedRoomLoggedRef: MutableRefObject<boolean>;
}

type PerformFullReconnection = (reason: RejoinReasonInfo, options?: { manual?: boolean }) => Promise<RejoinStatus>;

export interface UseMeetingConnectionResult {
    isReconnecting: () => boolean;
    websocketUrlRef: MutableRefObject<string | null>;
    performFullReconnection: PerformFullReconnection;
    cancelReconnection: () => void;
    connectWithMls: (params: ConnectWithMlsParams) => Promise<ConnectWithMlsResult>;
    stopHealthCheck: () => void;
    connectionPath: ConnectionPath;
}

export const useMeetingConnection = ({
    meetingLinkRef,
    meetingLinkNameRef,
    meetingPassword,
    displayName,
    decryptionKeyRef,
    mlsSetupDone,
    accessTokenRef,
    keyProvider,
    keyRotationScheduler,
    handleMlsSetup,
    reportMLSRelatedError,
    connectWithStunFallbackToTurnRelay,
    cleanupMlsState,
    allowHealthCheck,
    disallowHealthCheck,
    initializeDevices,
    getParticipants,
    getQueryParticipantsCount,
    reportMeetError,
    triggerFullReconnectionRef,
    stopPiP,
    instantMeetingRef,
    joinedRoomLoggedRef,
}: UseMeetingConnectionParams): UseMeetingConnectionResult => {
    const isMeetSeamlessKeyRotationEnabled = useFlag('MeetSeamlessKeyRotationEnabled');
    const isMeetClientMetricsLogEnabled = useFlag('MeetClientMetricsLog');
    const isPrepareLiveKitConnectionEnabled = useFlag('MeetPrepareLiveKitConnection');

    const dispatch = useMeetDispatch();
    const store = useMeetStore();
    const { getAccessDetails } = useMeetingAuthentication();
    const meetCoreClient = useMeetCoreClient();
    const room = useRoomContext();
    const { showMeetingEnded } = useShowMeetingEnded(meetingLinkRef);
    const { onMeetingLeft } = useConnectionReactions({ stopPiP, meetingLinkRef });
    const getFlag = useGetFlag();
    const api = useApi();

    const rejoinControllerRef = useRef<AbortController | null>(null);
    const websocketUrlRef = useRef<string | null>(null);
    const automaticRunStartTimesMsRef = useRef<readonly number[]>([]);
    const initialCameraState = useMeetSelector(selectInitialCameraState);
    const initialAudioState = useMeetSelector(selectInitialAudioState);

    useEffect(() => () => rejoinControllerRef.current?.abort(), []);

    // Shared connect sequence used by both the initial join (useJoinFlow) and reconnection.
    const connectWithMls = useStableCallback(
        async (
            {
                meetingLinkName,
                meetingPassword: password,
                displayName: displayNameArg,
                timeoutMs,
                queryParticipantsCount = false,
                desiredCameraState,
                desiredMicrophoneState,
                resetParticipantsBeforeFetch = false,
                isWaitingRoom = false,
                accessDetails,
                signal,
                notifyMlsErrors,
                silencedAccessTokenErrors,
            }: ConnectWithMlsParams,
            run: ConnectionRun
        ): Promise<ConnectWithMlsResult> => {
            const fetchAccessDetails = async () => {
                const sanitizedDisplayName = sanitizeMessage(displayNameArg);
                const encryptedDisplayName = decryptionKeyRef.current
                    ? await encryptDisplayNameWithKey(decryptionKeyRef.current, sanitizedDisplayName)
                    : '';

                return getAccessDetails({
                    meetingLinkName,
                    encryptedDisplayName,
                    silence: silencedAccessTokenErrors,
                });
            };

            const t0 = performance.now();
            const { websocketUrl, accessToken } = accessDetails ?? (await fetchAccessDetails());
            const tokenFetchMs = Math.round(performance.now() - t0);
            signal?.throwIfAborted();

            if (isPrepareLiveKitConnectionEnabled) {
                void room.prepareConnection(websocketUrl, accessToken);
            }
            websocketUrlRef.current = websocketUrl;
            accessTokenRef.current = accessToken;

            let participantCountPromise: Promise<number | undefined>;
            if (queryParticipantsCount) {
                // Fire-and-forget: populates the prejoin loader count without blocking the join
                participantCountPromise = getQueryParticipantsCount(meetingLinkName);
                void participantCountPromise.then((count) => dispatch(setPrejoinParticipantCount(count ?? 0)));
            } else {
                participantCountPromise = Promise.resolve(undefined);
            }

            // meet-core can still be initializing on a quick join, that time is in wasmInitMs
            await meetCoreClient.whenReady();
            signal?.throwIfAborted();

            const t1 = performance.now();
            const setupMls = () =>
                handleMlsSetup(
                    meetingLinkName,
                    accessToken,
                    password,
                    isWaitingRoom,
                    notifyMlsErrors,
                    run.onMlsSyncFailed
                );
            const { key: groupKey, epoch } =
                (await callMeetCoreWithinDeadline(meetCoreClient, setupMls, {
                    name: 'joinMeeting',
                    reportMeetError,
                    timeoutMs: MEET_CORE_JOIN_TIMEOUT_MS,
                    signal,
                })) || {};
            const mlsSetupMs = Math.round(performance.now() - t1);
            signal?.throwIfAborted();

            reportMLSRelatedError(groupKey, epoch);

            if (!groupKey || !epoch) {
                throw new Error('Group key or epoch is missing');
            }

            dispatch(
                addKeyRotationLog({
                    timestamp: Date.now(),
                    epoch: Number(epoch),
                    type: 'log',
                    message: 'Key rotation successful',
                })
            );

            if (isMeetSeamlessKeyRotationEnabled) {
                await keyRotationScheduler.schedule(groupKey, epoch);
            } else {
                await keyProvider.setKeyWithEpoch(groupKey, epoch);
            }
            signal?.throwIfAborted();

            let connectionInfo: ConnectionInfo;
            let e2eeEnableMs: number;
            let livekitConnectMs: number;
            let deviceInitMs: Promise<number>;
            let participantsFetch: Promise<void> | undefined;
            try {
                const e2eeStart = performance.now();
                await room.setE2EEEnabled(true);
                e2eeEnableMs = Math.round(performance.now() - e2eeStart);
                // Start device init concurrently with connect so the camera track is included in the initial SDP
                // offer rather than a post-connect renegotiation (on Safari with H264 that can fail silently).
                const t2 = performance.now();
                dispatch(setUserCameraIntent(desiredCameraState ?? initialCameraState));
                dispatch(setUserMicrophoneIntent(desiredMicrophoneState ?? initialAudioState));
                deviceInitMs = initializeDevices({
                    timeoutMs: 5 * SECOND,
                    desiredCameraState,
                    desiredMicrophoneState,
                }).then(() => Math.round(performance.now() - t2));
                connectionInfo = await connectWithStunFallbackToTurnRelay(websocketUrl, accessToken, timeoutMs);
                livekitConnectMs = Math.round(performance.now() - t2);
                if (!signal?.aborted) {
                    if (resetParticipantsBeforeFetch) {
                        dispatch(resetParticipantMaps());
                    }
                    // The backend lists the local participant only once LiveKit does, so this is the earliest it can run
                    participantsFetch = getParticipants(meetingLinkName);
                }
            } catch (livekitError) {
                if (signal?.aborted) {
                    throw livekitError;
                }
                // If LiveKit connection fails after MLS join, clean up MLS group to prevent inconsistent state
                try {
                    await leaveMeetingOrRestart(meetCoreClient, reportMeetError);
                } catch (leaveError) {
                    reportMeetError('Failed to leave MLS group after LiveKit connection failure', {
                        context: { error: leaveError },
                    });
                }
                run.stopHealthCheck();
                cleanupMlsState();
                throw livekitError;
            }
            if (signal?.aborted) {
                void room.disconnect();
                signal.throwIfAborted();
            }

            run.startHealthCheck();

            await participantsFetch;

            return {
                connectionInfo,
                tokenFetchMs,
                mlsSetupMs,
                e2eeEnableMs,
                livekitConnectMs,
                deviceInitMs,
                websocketUrl,
                participantCountPromise,
            };
        }
    );

    const legacyConnectionRun: ConnectionRun = {
        startHealthCheck: allowHealthCheck,
        stopHealthCheck: disallowHealthCheck,
        onMlsSyncFailed: () => triggerFullReconnectionRef.current(RejoinReasonInfo.EpochMismatch),
    };
    const connectWithMlsInLegacyRun = useStableCallback((params: ConnectWithMlsParams) =>
        connectWithMls(params, legacyConnectionRun)
    );

    const getDisplayName = useStableCallback(() => displayName);
    const stableReportMeetError = useStableCallback(reportMeetError);
    const stableCleanupMlsState = useStableCallback(cleanupMlsState);
    const stableShowMeetingEnded = useStableCallback(showMeetingEnded);

    const [connection] = useState(() =>
        getFlag('MeetConnectionOwner')
            ? new MeetingConnection({
                  room,
                  meetCoreClient,
                  store,
                  api,
                  getFlag,
                  connectWithMls,
                  reportMeetError: stableReportMeetError,
                  cleanupMlsState: stableCleanupMlsState,
                  showMeetingEnded: stableShowMeetingEnded,
                  onMeetingLeft,
                  getDisplayName,
                  meetingLinkNameRef,
                  mlsSetupDone,
                  accessTokenRef,
                  websocketUrlRef,
                  instantMeetingRef,
                  joinedRoomLoggedRef,
              })
            : null
    );

    useEffect(() => connection?.attach(), [connection]);

    const performFullReconnection = useStableCallback<PerformFullReconnection>(async (reason, { manual } = {}) => {
        if (rejoinControllerRef.current || !meetingLinkNameRef.current) {
            return 'skipped';
        }
        trackRejoinRun();

        const nowMs = Date.now();
        const isOverAutomaticRunLimit =
            !manual && !canStartAutomaticRejoinRun(automaticRunStartTimesMsRef.current, nowMs);
        if (manual) {
            automaticRunStartTimesMsRef.current = [];
        } else if (!isOverAutomaticRunLimit) {
            automaticRunStartTimesMsRef.current = recordAutomaticRejoinRunStart(
                automaticRunStartTimesMsRef.current,
                nowMs
            );
        }

        const controller = new AbortController();
        const { signal } = controller;
        rejoinControllerRef.current = controller;
        const reconnectionStartTimeMs = BigInt(Date.now());

        const trackUserRejoin = async (success: boolean, attempts: number) => {
            const rejoinTimeMs = BigInt(Date.now()) - reconnectionStartTimeMs;
            meetingLogger.info('[telemetry] logUserRejoin', {
                rejoinTimeMs: Number(rejoinTimeMs),
                reason: RejoinReasonInfo[reason],
                attempts,
                success,
            });

            if (!isMeetClientMetricsLogEnabled) {
                return;
            }

            await meetCoreClient
                .logUserRejoin(rejoinTimeMs, attempts, reason, success)
                .catch((error: unknown) =>
                    reportMeetError(
                        success ? 'Failed to log reconnection success' : 'Failed to log reconnection failure',
                        { context: { error } }
                    )
                );
        };

        const sendRejoinFinished = (
            outcome: RejoinOutcomeDimension,
            attempts: number,
            failure: { failureReason: RejoinFailureReasonDimension; errorKind: string } = {
                failureReason: 'n/a',
                errorKind: 'n/a',
            }
        ) => {
            const durationMs = Date.now() - nowMs;
            const send = () =>
                sendMeetConnectionEvent(
                    TelemetryMeetConnectionEvents.rejoin_finished,
                    {
                        rejoinReason: RejoinReasonInfo[reason],
                        isManual: !!manual,
                        outcome,
                        ...failure,
                        connectionPath: 'legacy',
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
        };

        dispatch(setIsReconnecting(true));
        dispatch(setReconnectionFailed(false));
        dispatch(setMlsRetrying(false));
        disallowHealthCheck();

        const meetingLinkName = meetingLinkNameRef.current;

        const leaveRoomAndMeetCore = async () => {
            // Snapshot before room.disconnect() — the Disconnected handler clears this ref synchronously
            const wasMlsActive = mlsSetupDone.current;

            try {
                await room.disconnect();
            } catch {
                // best effort
            }
            signal.throwIfAborted();

            // Always await leaveMeeting when MLS was active. We do this here (not in the disconnect
            // handler) so it is properly awaited before a rejoin calls joinMeeting.
            if (wasMlsActive) {
                try {
                    await leaveMeetingOrRestart(meetCoreClient, reportMeetError);
                } catch {
                    // best effort
                }
                signal.throwIfAborted();
                mlsSetupDone.current = false;
            }

            cleanupMlsState();
        };

        // Read again, as only the host's own client learns that the waiting room was turned on or off in the call
        const getWaitingRoomFlags = async () => {
            try {
                const { meetingInfo } = await dispatch(
                    refreshMeetingInfoThunk({
                        meetingLinkName,
                        meetingPassword,
                        silence: [API_CUSTOM_ERROR_CODES.PERMISSION_DENIED, API_CUSTOM_ERROR_CODES.NOT_FOUND],
                    })
                );
                signal.throwIfAborted();
                dispatch(hydrateMeetingPolicies(meetingInfo));
                return { waitingRoom: !!meetingInfo.WaitingRoom, canManage: !!meetingInfo.ManageWaitingRoom };
            } catch (error) {
                if (signal.aborted || getIsConnectionIssue(error)) {
                    throw error;
                }
                // The store, not this render, as an earlier attempt of the run may have updated it
                const state = store.getState();
                return { waitingRoom: selectWaitingRoomSetting(state), canManage: selectCanManageWaitingRoom(state) };
            }
        };

        // The backend puts every new access token of an admitted participant in the waiting room, so meet-core
        // refuses their rejoin: they go back to the prejoin, whose Join asks the host again
        let mustAskForReadmission = false;

        const rejoin = async () => {
            await leaveRoomAndMeetCore();
            const { waitingRoom, canManage } = await getWaitingRoomFlags();
            if (waitingRoom && !canManage) {
                mustAskForReadmission = true;
                return;
            }
            const state = store.getState();
            await connectWithMlsInLegacyRun({
                meetingLinkName,
                meetingPassword,
                displayName,
                timeoutMs: 20 * SECOND,
                desiredCameraState: selectUserCameraIntent(state) ?? selectInitialCameraState(state),
                desiredMicrophoneState: selectUserMicrophoneIntent(state) ?? selectInitialAudioState(state),
                resetParticipantsBeforeFetch: true,
                isWaitingRoom: waitingRoom && canManage,
                signal,
                notifyMlsErrors: 'actionable',
                silencedAccessTokenErrors: [API_CUSTOM_ERROR_CODES.NOT_FOUND],
            });
        };

        const failWithoutRejoining = async (): Promise<RejoinOutcome> => {
            await leaveRoomAndMeetCore().catch(noop);
            return signal.aborted
                ? { status: 'cancelled', attempts: 0 }
                : { status: 'failed', attempts: 0, error: undefined, reason: 'automatic_limit' };
        };

        const outcome = isOverAutomaticRunLimit
            ? await failWithoutRejoining()
            : await runRejoinAttempts(rejoin, signal);

        if (outcome.status === 'cancelled') {
            sendRejoinFinished('cancelled', outcome.attempts);
            return 'cancelled';
        }

        if (outcome.status === 'joined') {
            // Without roomJoined() the container shows the prejoin
            if (mustAskForReadmission) {
                trackConnectionState('awaiting_readmission');
            } else {
                trackCallJoined('legacy');
                dispatch(roomJoined());
            }
            dispatch(setIsReconnecting(false));
            rejoinControllerRef.current = null;
            sendRejoinFinished(mustAskForReadmission ? 'readmission' : 'success', outcome.attempts);
        } else {
            const isMeetingGone = classifyMeetingError(outcome.error) === MeetingErrorKind.MeetingGone;
            if (isOverAutomaticRunLimit) {
                reportMeetError('Automatic rejoin limit reached', {
                    level: 'warning',
                    context: { runs: AUTOMATIC_REJOIN_RUN_LIMIT, windowMs: AUTOMATIC_REJOIN_RUN_WINDOW_MS },
                });
            } else if (!isMeetingGone) {
                reportMeetError('Full reconnection failed', {
                    context: { error: outcome.error, attempts: outcome.attempts },
                });
            }

            // Best-effort MLS leave in case handleMlsSetup succeeded but a later step failed
            if (mlsSetupDone.current) {
                try {
                    await leaveMeetingOrRestart(meetCoreClient, reportMeetError);
                } catch {
                    // best effort
                }
                if (signal.aborted) {
                    sendRejoinFinished('cancelled', outcome.attempts);
                    return 'cancelled';
                }
            }
            disallowHealthCheck();
            cleanupMlsState();

            dispatch(setIsReconnecting(false));
            rejoinControllerRef.current = null;
            if (isMeetingGone) {
                meetingLinkNameRef.current = '';
                sendMeetingLeft('meeting_ended');
                showMeetingEnded();
                sendRejoinFinished('meeting_ended', outcome.attempts);
            } else {
                trackConnectionState('connection_lost');
                dispatch(setReconnectionFailed(true));
                sendRejoinFinished('failed', outcome.attempts, {
                    failureReason: outcome.reason,
                    errorKind:
                        outcome.error === undefined
                            ? 'n/a'
                            : classifyMeetingError(outcome.error, {
                                  wentOffline: outcome.reason === 'offline',
                                  signalConnected: false,
                              }),
                });
            }
            // Clear stored credentials so the next attempt (manual rejoin) fetches fresh ones
            accessTokenRef.current = null;
            websocketUrlRef.current = null;
        }

        await trackUserRejoin(outcome.status === 'joined', outcome.attempts);

        return outcome.status;
    });

    const cancelReconnection = useStableCallback(() => {
        automaticRunStartTimesMsRef.current = [];
        const controller = rejoinControllerRef.current;
        if (!controller) {
            return;
        }
        rejoinControllerRef.current = null;
        controller.abort();
        dispatch(setIsReconnecting(false));
    });

    const isReconnecting = useStableCallback(() => rejoinControllerRef.current !== null);

    // Keep the stable ref in sync so callbacks registered before performFullReconnection was defined
    // (e.g. useConnectionHealthCheck's onMlsFailed) always call the latest version.
    useEffect(() => {
        if (!connection) {
            triggerFullReconnectionRef.current = performFullReconnection;
        }
    }, [connection, performFullReconnection, triggerFullReconnectionRef]);

    if (connection) {
        return {
            isReconnecting: connection.isReconnecting,
            websocketUrlRef,
            performFullReconnection: connection.rejoin,
            cancelReconnection: connection.cancelRejoin,
            connectWithMls: connection.connectWithMls,
            stopHealthCheck: connection.stopHealthCheck,
            connectionPath: 'class',
        };
    }

    return {
        isReconnecting,
        websocketUrlRef,
        performFullReconnection,
        cancelReconnection,
        connectWithMls: connectWithMlsInLegacyRun,
        stopHealthCheck: disallowHealthCheck,
        connectionPath: 'legacy',
    };
};
