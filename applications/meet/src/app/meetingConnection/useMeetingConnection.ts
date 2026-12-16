import { type MutableRefObject, useEffect, useRef, useState } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { RejoinReasonInfo } from '@proton-meet/proton-meet-core';

import { useApi } from '@proton/app-context/useApi';
import { useMeetDispatch, useMeetSelector, useMeetStore } from '@proton/meet/store/hooks';
import {
    breakoutRoomLeft,
    breakoutSwitchFinished,
    breakoutSwitchStarted,
    currentBreakoutRoomChanged,
    selectCurrentBreakoutRoomName,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import { resetChatAndReactions } from '@proton/meet/store/slices/chatAndReactionsSlice';
import {
    setIsReconnecting,
    roomJoined,
    setJoinedRoom,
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
import { UpsellModalTypes } from '@proton/meet/types/types';
import { toReportableError } from '@proton/meet/utils/breakoutRooms';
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
import type { UseMlsSessionResult } from '../hooks/protonMeetContainer/useMlsSession';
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
import { MeetingConnection } from './MeetingConnection';
import {
    canStayAfterBreakoutRoomRefusal,
    fetchBreakoutRoomMovedTo,
    getAccessTokenTarget,
    getSilencedAccessTokenErrors,
    isRemovedFromMeeting,
} from './breakoutRoomConnection';
import { type RejoinOutcome, isRetryableJoinError, runRejoinAttempts } from './rejoinAttempts';
import {
    AUTOMATIC_REJOIN_RUN_LIMIT,
    AUTOMATIC_REJOIN_RUN_WINDOW_MS,
    canStartAutomaticRejoinRun,
    recordAutomaticRejoinRunStart,
} from './rejoinRunLimit';
import type {
    ConnectWithMlsParams,
    ConnectWithMlsResult,
    ConnectionInfo,
    ConnectionRun,
    LeaveOptions,
    MeetingAccessDetails,
    RejoinStatus,
    RequestAccessDetails,
    SwitchRoom,
} from './types';
import { useConnectionReactions } from './useConnectionReactions';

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
    isSwitchingRoomRef: MutableRefObject<boolean>;
    websocketUrlRef: MutableRefObject<string | null>;
    performFullReconnection: PerformFullReconnection;
    switchRoom: SwitchRoom;
    cancelReconnection: () => void;
    connectWithMls: (params: ConnectWithMlsParams) => Promise<ConnectWithMlsResult>;
    leave: ((options: LeaveOptions) => Promise<void>) | null;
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
    const isSwitchingRoomRef = useRef(false);
    const isAwayFromMainRoomRef = useRef(false);
    const websocketUrlRef = useRef<string | null>(null);
    const automaticRunStartTimesMsRef = useRef<readonly number[]>([]);
    const initialCameraState = useMeetSelector(selectInitialCameraState);
    const initialAudioState = useMeetSelector(selectInitialAudioState);

    useEffect(() => () => rejoinControllerRef.current?.abort(), []);

    const setCurrentRoomName = useStableCallback((roomName: string | null) => {
        if (selectCurrentBreakoutRoomName(store.getState()) !== roomName) {
            dispatch(currentBreakoutRoomChanged(roomName));
        }
    });

    const requestAccessDetails = useStableCallback<RequestAccessDetails>(
        async ({ displayName: nameToEncrypt, ...request }) => {
            const encryptedDisplayName = decryptionKeyRef.current
                ? await encryptDisplayNameWithKey(decryptionKeyRef.current, sanitizeMessage(nameToEncrypt))
                : '';
            return getAccessDetails({ ...request, encryptedDisplayName });
        }
    );

    // Shared connect sequence used by both the initial join (useJoinFlow) and reconnection.
    const connectWithMls = useStableCallback(
        async (
            {
                meetingLinkName,
                meetingPassword: password,
                displayName: displayNameArg,
                timeoutMs,
                target,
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
            const roomName = target?.breakoutRoomName ?? null;

            const t0 = performance.now();
            const { websocketUrl, accessToken } =
                accessDetails ??
                (await requestAccessDetails({
                    meetingLinkName,
                    displayName: displayNameArg,
                    target,
                    silence: silencedAccessTokenErrors,
                }));
            const tokenFetchMs = Math.round(performance.now() - t0);
            signal?.throwIfAborted();

            if (isPrepareLiveKitConnectionEnabled) {
                void room.prepareConnection(websocketUrl, accessToken);
            }
            websocketUrlRef.current = websocketUrl;
            accessTokenRef.current = accessToken;
            if (roomName !== null) {
                isAwayFromMainRoomRef.current = true;
            }
            setCurrentRoomName(roomName);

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
                    roomName ?? meetingLinkName,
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
            // Only a main room reached ends the stay away: a return whose connect failed asks for ReturnToMain again
            if (roomName === null) {
                isAwayFromMainRoomRef.current = false;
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

    // TODO MEET-1554: remove with the MeetConnectionOwner flag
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

    // TODO MEET-1554: remove with the MeetConnectionOwner flag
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
                  onMeetingLeft,
                  getDisplayName,
                  requestAccessDetails,
                  setCurrentRoomName,
                  meetingLinkNameRef,
                  decryptionKeyRef,
                  mlsSetupDone,
                  accessTokenRef,
                  websocketUrlRef,
                  instantMeetingRef,
                  joinedRoomLoggedRef,
                  isAwayFromMainRoomRef,
              })
            : null
    );

    useEffect(() => connection?.attach(), [connection]);

    const endRun = () => {
        rejoinControllerRef.current = null;
        isSwitchingRoomRef.current = false;
    };

    const leaveRoomAndMeetCore = async (signal: AbortSignal) => {
        // Snapshot before room.disconnect() — the Disconnected handler clears this ref synchronously
        const wasMlsActive = mlsSetupDone.current;

        // An attempt that failed after its connect started the health check must not leave it polling the left core
        disallowHealthCheck();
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
    const getWaitingRoomFlags = async (meetingLinkName: string, roomName: string | null, signal: AbortSignal) => {
        if (roomName !== null) {
            return { waitingRoom: false, canManage: false };
        }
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

    const connectToRoom = ({
        meetingLinkName,
        roomName,
        isWaitingRoom,
        accessDetails,
        signal,
        afterRemoval = false,
    }: {
        meetingLinkName: string;
        roomName: string | null;
        isWaitingRoom: boolean;
        accessDetails?: MeetingAccessDetails;
        signal: AbortSignal;
        afterRemoval?: boolean;
    }) => {
        const state = store.getState();
        return connectWithMlsInLegacyRun({
            meetingLinkName,
            meetingPassword,
            displayName,
            timeoutMs: 20 * SECOND,
            target: getAccessTokenTarget(roomName, isAwayFromMainRoomRef.current),
            desiredCameraState: selectUserCameraIntent(state) ?? selectInitialCameraState(state),
            desiredMicrophoneState: selectUserMicrophoneIntent(state) ?? selectInitialAudioState(state),
            resetParticipantsBeforeFetch: true,
            isWaitingRoom,
            accessDetails,
            signal,
            notifyMlsErrors: 'actionable',
            silencedAccessTokenErrors: getSilencedAccessTokenErrors(roomName, afterRemoval),
        });
    };

    // Shared by the room switch and the rejoin, so both give up a breakout room the same way
    const enterRoomOrMainRoom = async (
        roomName: string | null,
        enterRoom: (roomName: string | null) => Promise<void>,
        signal: AbortSignal
    ) => {
        try {
            await enterRoom(roomName);
        } catch (error) {
            if (signal.aborted || roomName === null || isRetryableJoinError(error)) {
                throw error;
            }
            reportMeetError('Breakout room could not be joined, returning to the main room', {
                level: 'warning',
                context: { error: toReportableError(error) },
            });
            setCurrentRoomName(null);
            dispatch(breakoutRoomLeft(roomName));
            await enterRoom(null);
        }
    };

    const failRun = async (
        error: unknown,
        signal: AbortSignal,
        { removedFromMeeting = false } = {}
    ): Promise<'failed' | 'meeting_ended' | 'cancelled'> => {
        // Best-effort MLS leave in case handleMlsSetup succeeded but a later step failed
        if (mlsSetupDone.current) {
            try {
                await leaveMeetingOrRestart(meetCoreClient, reportMeetError);
            } catch {
                // best effort
            }
            if (signal.aborted) {
                return 'cancelled';
            }
        }
        disallowHealthCheck();
        cleanupMlsState();

        dispatch(setIsReconnecting(false));
        endRun();
        // Clear stored credentials so the next attempt (manual rejoin) fetches fresh ones
        accessTokenRef.current = null;
        websocketUrlRef.current = null;
        if (removedFromMeeting) {
            meetingLinkNameRef.current = '';
            sendMeetingLeft('removed');
            showMeetingEnded(UpsellModalTypes.RemovedFromMeeting);
            return 'meeting_ended';
        }
        if (classifyMeetingError(error) === MeetingErrorKind.MeetingGone) {
            meetingLinkNameRef.current = '';
            sendMeetingLeft('meeting_ended');
            showMeetingEnded();
            return 'meeting_ended';
        }
        trackConnectionState('connection_lost');
        dispatch(setReconnectionFailed(true));
        return 'failed';
    };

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

        // The backend puts every new main room access token of an admitted participant in the waiting room, so
        // meet-core refuses their rejoin: they go back to the prejoin, whose Join asks the host again. A ReturnToMain
        // token keeps the admission.
        let mustAskForReadmission = false;

        const rejoinRoom = async (roomName: string | null) => {
            await leaveRoomAndMeetCore(signal);
            const { waitingRoom, canManage } = await getWaitingRoomFlags(meetingLinkName, roomName, signal);
            if (waitingRoom && !canManage && !isAwayFromMainRoomRef.current) {
                mustAskForReadmission = true;
                return;
            }
            await connectToRoom({ meetingLinkName, roomName, isWaitingRoom: waitingRoom && canManage, signal });
        };

        const rejoin = () => enterRoomOrMainRoom(selectCurrentBreakoutRoomName(store.getState()), rejoinRoom, signal);

        const failWithoutRejoining = async (): Promise<RejoinOutcome> => {
            await leaveRoomAndMeetCore(signal).catch(noop);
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
            // Ended first, so the breakout controller this dispatch wakes can start a switch held during the rejoin
            endRun();
            dispatch(setIsReconnecting(false));
            sendRejoinFinished(mustAskForReadmission ? 'readmission' : 'success', outcome.attempts);
        } else {
            if (isOverAutomaticRunLimit) {
                reportMeetError('Automatic rejoin limit reached', {
                    level: 'warning',
                    context: { runs: AUTOMATIC_REJOIN_RUN_LIMIT, windowMs: AUTOMATIC_REJOIN_RUN_WINDOW_MS },
                });
            } else if (classifyMeetingError(outcome.error) !== MeetingErrorKind.MeetingGone) {
                reportMeetError('Full reconnection failed', {
                    context: { error: outcome.error, attempts: outcome.attempts },
                });
            }

            const failure = await failRun(outcome.error, signal);
            if (failure === 'cancelled') {
                sendRejoinFinished('cancelled', outcome.attempts);
                return 'cancelled';
            }
            if (failure === 'meeting_ended') {
                sendRejoinFinished('meeting_ended', outcome.attempts);
            } else {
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
        }

        await trackUserRejoin(outcome.status === 'joined', outcome.attempts);

        return outcome.status;
    });

    const switchRoom = useStableCallback<SwitchRoom>(async (targetRoomName, { afterRemoval = false } = {}) => {
        const currentRoomName = selectCurrentBreakoutRoomName(store.getState());
        if (targetRoomName === currentRoomName || rejoinControllerRef.current) {
            return;
        }

        const controller = new AbortController();
        const { signal } = controller;
        rejoinControllerRef.current = controller;
        isSwitchingRoomRef.current = true;
        dispatch(breakoutSwitchStarted(targetRoomName));
        disallowHealthCheck();
        meetingLogger.info('Switching room', { toMainRoom: targetRoomName === null });

        const meetingLinkName = meetingLinkNameRef.current;

        const enterRoom = async (roomName: string | null, accessDetails?: MeetingAccessDetails) => {
            await leaveRoomAndMeetCore(signal);
            dispatch(resetChatAndReactions());
            const { waitingRoom, canManage } = await getWaitingRoomFlags(meetingLinkName, roomName, signal);
            await connectToRoom({
                meetingLinkName,
                roomName,
                isWaitingRoom: waitingRoom && canManage,
                accessDetails,
                signal,
                afterRemoval,
            });
        };

        try {
            const movedToRoomName = afterRemoval
                ? await fetchBreakoutRoomMovedTo(
                      store,
                      { meetingLinkName, decryptionKey: decryptionKeyRef.current, reportMeetError },
                      currentRoomName
                  )
                : null;
            signal.throwIfAborted();
            // Already out of their room, a moved participant has no room to stay in, so the room they were moved to
            // refusing them takes them to the main room like any breakout room that cannot be joined
            if (movedToRoomName !== null) {
                dispatch(breakoutSwitchStarted(movedToRoomName));
                await enterRoomOrMainRoom(movedToRoomName, enterRoom, signal);
                allowHealthCheck();
                endRun();
                return;
            }

            let targetAccessDetails: MeetingAccessDetails;
            try {
                targetAccessDetails = await requestAccessDetails({
                    meetingLinkName,
                    displayName,
                    target: getAccessTokenTarget(targetRoomName, isAwayFromMainRoomRef.current),
                    silence: getSilencedAccessTokenErrors(targetRoomName, afterRemoval),
                });
            } catch (error) {
                if (signal.aborted) {
                    throw error;
                }
                if (targetRoomName === null || !canStayAfterBreakoutRoomRefusal(error, room.state)) {
                    await leaveRoomAndMeetCore(signal).catch(noop);
                    throw error;
                }
                reportMeetError('Breakout room refused the access token, staying in the current room', {
                    level: 'warning',
                    context: { error: toReportableError(error) },
                });
                dispatch(breakoutRoomLeft(targetRoomName));
                allowHealthCheck();
                endRun();
                return;
            }
            signal.throwIfAborted();
            await enterRoomOrMainRoom(
                targetRoomName,
                (roomName) => enterRoom(roomName, roomName === targetRoomName ? targetAccessDetails : undefined),
                signal
            );
            allowHealthCheck();
            endRun();
        } catch (error) {
            if (signal.aborted) {
                return;
            }
            const removedFromMeeting = isRemovedFromMeeting(afterRemoval, error);
            if (!removedFromMeeting && classifyMeetingError(error) !== MeetingErrorKind.MeetingGone) {
                reportMeetError('Room switch failed', { context: { error: toReportableError(error) } });
            }
            if ((await failRun(error, signal, { removedFromMeeting })) !== 'cancelled') {
                dispatch(setJoinedRoom(false));
            }
        } finally {
            dispatch(breakoutSwitchFinished());
        }
    });

    const cancelReconnection = useStableCallback(() => {
        automaticRunStartTimesMsRef.current = [];
        const controller = rejoinControllerRef.current;
        if (!controller) {
            return;
        }
        endRun();
        controller.abort();
        dispatch(setIsReconnecting(false));
    });

    const isReconnecting = useStableCallback(() => rejoinControllerRef.current !== null);

    // Keep the stable ref in sync so callbacks registered before performFullReconnection was defined
    // (e.g. useConnectionHealthCheck's onMlsFailed) always call the latest version.
    useEffect(() => {
        // TODO MEET-1554: remove with the MeetConnectionOwner flag
        if (!connection) {
            triggerFullReconnectionRef.current = performFullReconnection;
        }
    }, [connection, performFullReconnection, triggerFullReconnectionRef]);

    // TODO MEET-1554: remove with the MeetConnectionOwner flag
    if (connection) {
        return {
            isReconnecting: connection.isReconnecting,
            isSwitchingRoomRef,
            websocketUrlRef,
            performFullReconnection: connection.rejoin,
            switchRoom: connection.switchRoom,
            cancelReconnection: connection.cancelRejoin,
            connectWithMls: connection.connectWithMls,
            leave: connection.leave,
            connectionPath: 'class',
        };
    }

    return {
        isReconnecting,
        isSwitchingRoomRef,
        websocketUrlRef,
        performFullReconnection,
        switchRoom,
        cancelReconnection,
        connectWithMls: connectWithMlsInLegacyRun,
        leave: null,
        connectionPath: 'legacy',
    };
};
