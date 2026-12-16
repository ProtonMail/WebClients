import type { MutableRefObject } from 'react';

import { MeetCoreErrorEnum, RejoinReasonInfo } from '@proton-meet/proton-meet-core';
import { ConnectionState, DisconnectReason, type Room, RoomEvent } from 'livekit-client';

import { requestMeetingInfo } from '@proton/meet/api/meetSrpRequests';
import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import {
    breakoutRoomLeft,
    breakoutSwitchFinished,
    breakoutSwitchStarted,
    selectCurrentBreakoutRoomName,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import { resetChatAndReactions } from '@proton/meet/store/slices/chatAndReactionsSlice';
import {
    roomJoined,
    selectJoinedRoom,
    setIsReconnecting,
    setIsWebsocketReconnecting,
    setJoinedRoom,
    setMlsRetrying,
    setReconnectionFailed,
} from '@proton/meet/store/slices/connectionSlice';
import { selectCanManageWaitingRoom, selectMeetingPassword } from '@proton/meet/store/slices/currentMeeting';
import {
    selectInitialAudioState,
    selectInitialCameraState,
    selectUserCameraIntent,
    selectUserMicrophoneIntent,
} from '@proton/meet/store/slices/deviceManagementSlice/selectors';
import { setMeetingEndedReason } from '@proton/meet/store/slices/meetAppStateSlice';
import { refreshMeetingInfoThunk } from '@proton/meet/store/slices/meetingInfoModel';
import { hydrateMeetingPolicies, selectWaitingRoomSetting } from '@proton/meet/store/slices/settings';
import { resetUiState } from '@proton/meet/store/slices/uiStateSlice';
import type { MeetStore } from '@proton/meet/store/store';
import type { LeaveReason } from '@proton/meet/telemetry/events';
import { toReportableError } from '@proton/meet/utils/breakoutRooms';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { getIsConnectionIssue } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { SECOND } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { ApiError, serializeApiErrorData } from '@proton/shared/lib/fetch/ApiError';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { useGetFlag } from '@proton/unleash/useGetFlag';
import noop from '@proton/utils/noop';

import { MeetingErrorKind, classifyMeetingError } from '../utils/classifyMeetingError';
import { MEETING_ENDING_DISCONNECT_REASONS } from '../utils/connectionErrors';
import { isExpectedApiFailure } from '../utils/isExpectedApiFailure';
import type { MeetCoreClient } from '../wasm/MeetCoreClient';
import { toMeetCoreErrorEnum } from '../wasm/meetCoreError';
import { leaveMeetingOrRestart } from '../wasm/meetCoreStallRecovery';
import { ConnectionHealthCheck } from './ConnectionHealthCheck';
import { ConnectionTelemetry, type RejoinRun } from './ConnectionTelemetry';
import {
    BREAKOUT_ROOM_LEAVING_REASONS,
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
    ConnectionRun,
    LeaveOptions,
    MeetingAccessDetails,
    RejoinStatus,
    RequestAccessDetails,
    SwitchRoom,
} from './types';

// LiveKit's reconnect loop can stall without ever giving up (e.g. a signal attempt blocked on a hung
// validate request), leaving the meeting frozen. Past this timeout we stop waiting and rejoin ourselves.
export const LIVEKIT_RECONNECT_STALL_TIMEOUT_MS = 60 * SECOND;

// LiveKit flips between Reconnecting and SignalReconnecting within one recovery
export const isLiveKitReconnecting = (state: ConnectionState | null) =>
    state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting;

// LiveKit gives no reason (undefined) when it gives up reconnecting
export const shouldRejoinAfterDisconnect = (reason: DisconnectReason | undefined) =>
    reason !== DisconnectReason.CLIENT_INITIATED && !MEETING_ENDING_DISCONNECT_REASONS.has(reason);

export const getRejoinReason = (reason: DisconnectReason | undefined) =>
    reason === DisconnectReason.STATE_MISMATCH
        ? RejoinReasonInfo.LivekitStateMismatch
        : RejoinReasonInfo.WebsocketDisconnected;

const LEAVE_REASONS_OF_SERVER_ENDINGS: ReadonlyMap<DisconnectReason | undefined, LeaveReason> = new Map([
    [DisconnectReason.ROOM_DELETED, 'meeting_ended'],
    [DisconnectReason.ROOM_CLOSED, 'meeting_ended'],
    [DisconnectReason.PARTICIPANT_REMOVED, 'removed'],
    [DisconnectReason.DUPLICATE_IDENTITY, 'joined_elsewhere'],
]);

const UNREPORTED_LEAVE_ERRORS: ReadonlySet<MeetCoreErrorEnum | undefined> = new Set([
    MeetCoreErrorEnum.ParticipantNotFound,
    MeetCoreErrorEnum.WebSocketError,
]);

const waitsForRoomAndMeetCore = ({ reason }: LeaveOptions) => reason !== 'pageHide';

const isLeaveErrorReported = ({ reason }: LeaveOptions, error: unknown) =>
    reason !== 'meetingEnded' &&
    reason !== 'serverDisconnected' &&
    !UNREPORTED_LEAVE_ERRORS.has(toMeetCoreErrorEnum(error));

const getMeetingLeftReason = (options: LeaveOptions) => {
    switch (options.reason) {
        case 'meetingEnded':
            return DisconnectReason.ROOM_DELETED;
        case 'serverDisconnected':
            return options.disconnectReason;
        default:
            return DisconnectReason.CLIENT_INITIATED;
    }
};

interface MeetingConnectionDependencies {
    room: Room;
    meetCoreClient: MeetCoreClient;
    store: MeetStore;
    api: Api;
    getFlag: ReturnType<typeof useGetFlag>;
    connectWithMls: (params: ConnectWithMlsParams, run: ConnectionRun) => Promise<ConnectWithMlsResult>;
    reportMeetError: ReportMeetError;
    cleanupMlsState: () => void;
    onMeetingLeft: (reason: DisconnectReason | undefined) => void;
    getDisplayName: () => string;
    requestAccessDetails: RequestAccessDetails;
    setCurrentRoomName: (roomName: string | null) => void;
    meetingLinkNameRef: MutableRefObject<string>;
    decryptionKeyRef: MutableRefObject<CryptoKey | null>;
    mlsSetupDone: MutableRefObject<boolean>;
    accessTokenRef: MutableRefObject<string | null>;
    websocketUrlRef: MutableRefObject<string | null>;
    instantMeetingRef: MutableRefObject<boolean>;
    joinedRoomLoggedRef: MutableRefObject<boolean>;
    isAwayFromMainRoomRef: MutableRefObject<boolean>;
}

interface RoomConnection {
    meetingLinkName: string;
    meetingPassword: string;
    displayName: string;
    roomName: string | null;
    isWaitingRoom: boolean;
    accessDetails?: MeetingAccessDetails;
    signal: AbortSignal;
    afterRemoval?: boolean;
}

export class MeetingConnection {
    private rejoinController: AbortController | null = null;

    private reconnectStallTimeout: ReturnType<typeof setTimeout> | null = null;

    private automaticRunStartTimesMs: readonly number[] = [];

    private generation = 0;

    private leaving: Promise<void> | null = null;

    private attached = false;

    private joinCount = 0;

    private isSwitchingRoom = false;

    private readonly telemetry: ConnectionTelemetry;

    private readonly healthCheck: ConnectionHealthCheck;

    constructor(private readonly dependencies: MeetingConnectionDependencies) {
        this.telemetry = new ConnectionTelemetry(dependencies);
        this.healthCheck = new ConnectionHealthCheck({
            ...dependencies,
            onMlsOutOfDate: () => this.handleConnectionLost(RejoinReasonInfo.EpochMismatch),
            onWebsocketReconnectingChanged: (isReconnecting) =>
                dependencies.store.dispatch(setIsWebsocketReconnecting(isReconnecting)),
        });
    }

    isReconnecting = () => this.rejoinController !== null;

    connectWithMls = (params: ConnectWithMlsParams) => {
        this.leaving = null;
        this.joinCount += 1;
        return this.connect(params);
    };

    leave = (options: LeaveOptions) => {
        if (!this.leaving) {
            this.leaving =
                options.reason === 'leftJoinPage'
                    ? this.leaveAbandonedJoin()
                    : this.leaveRoomAndMeetCoreThenMarkCallLeft(options);
        }
        return this.leaving;
    };

    private connect = (params: ConnectWithMlsParams) => {
        const generation = this.generation;
        const isCurrentRun = () => generation === this.generation;
        return this.dependencies.connectWithMls(params, {
            startHealthCheck: () => {
                if (isCurrentRun()) {
                    this.healthCheck.start();
                }
            },
            stopHealthCheck: this.stopHealthCheck,
            onMlsSyncFailed: () => {
                if (isCurrentRun()) {
                    this.handleConnectionLost(RejoinReasonInfo.EpochMismatch);
                }
            },
        });
    };

    private stopHealthCheck = () => {
        this.generation += 1;
        this.healthCheck.stop();
    };

    rejoin = async (reason: RejoinReasonInfo, { manual = false }: { manual?: boolean } = {}): Promise<RejoinStatus> => {
        const { store, reportMeetError, getDisplayName, meetingLinkNameRef, isAwayFromMainRoomRef } = this.dependencies;

        if (this.isReconnecting() || !meetingLinkNameRef.current) {
            return 'skipped';
        }
        this.telemetry.rejoinStarted();

        const run: RejoinRun = { reason, manual, startTimeMs: Date.now() };
        const isOverAutomaticRunLimit =
            !manual && !canStartAutomaticRejoinRun(this.automaticRunStartTimesMs, run.startTimeMs);
        if (manual) {
            this.automaticRunStartTimesMs = [];
        } else if (!isOverAutomaticRunLimit) {
            this.automaticRunStartTimesMs = recordAutomaticRejoinRunStart(
                this.automaticRunStartTimesMs,
                run.startTimeMs
            );
        }

        const controller = new AbortController();
        const { signal } = controller;
        this.rejoinController = controller;

        store.dispatch(setIsReconnecting(true));
        store.dispatch(setReconnectionFailed(false));
        store.dispatch(setMlsRetrying(false));
        this.stopHealthCheck();

        const meetingLinkName = meetingLinkNameRef.current;
        const meetingPassword = selectMeetingPassword(store.getState());
        const displayName = getDisplayName();

        // The backend puts every new main room access token of an admitted participant in the waiting room, so
        // meet-core refuses their rejoin: they go back to the prejoin, whose Join asks the host again. A ReturnToMain
        // token keeps the admission.
        let mustAskForReadmission = false;

        const rejoinRoom = async (roomName: string | null) => {
            await this.leaveRoomAndMeetCore(signal);
            const { waitingRoom, canManage } = await this.getWaitingRoomFlags(
                meetingLinkName,
                meetingPassword,
                roomName,
                signal
            );
            if (waitingRoom && !canManage && !isAwayFromMainRoomRef.current) {
                mustAskForReadmission = true;
                return;
            }
            await this.connectToRoom({
                meetingLinkName,
                meetingPassword,
                displayName,
                roomName,
                isWaitingRoom: waitingRoom && canManage,
                signal,
            });
        };

        const attemptRejoin = () =>
            this.enterRoomOrMainRoom(selectCurrentBreakoutRoomName(store.getState()), rejoinRoom, signal);

        const failWithoutRejoining = async (): Promise<RejoinOutcome> => {
            await this.leaveRoomAndMeetCore(signal).catch(noop);
            return signal.aborted
                ? { status: 'cancelled', attempts: 0 }
                : { status: 'failed', attempts: 0, error: undefined, reason: 'automatic_limit' };
        };

        const outcome = isOverAutomaticRunLimit
            ? await failWithoutRejoining()
            : await runRejoinAttempts(attemptRejoin, signal);

        if (outcome.status === 'cancelled') {
            await this.telemetry.rejoinFinished(run, 'cancelled', outcome.attempts);
            return 'cancelled';
        }

        if (outcome.status === 'joined') {
            if (mustAskForReadmission) {
                this.telemetry.awaitingReadmission();
            } else {
                this.telemetry.callRejoined();
                store.dispatch(roomJoined());
            }
            // Ended first, so the breakout controller this dispatch wakes can start a switch held during the rejoin
            this.endRun();
            store.dispatch(setIsReconnecting(false));
            await this.telemetry.rejoinFinished(
                run,
                mustAskForReadmission ? 'readmission' : 'success',
                outcome.attempts
            );
            return 'joined';
        }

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

        const failure = await this.failRun(outcome.error, signal);
        if (failure === 'cancelled') {
            await this.telemetry.rejoinFinished(run, 'cancelled', outcome.attempts);
            return 'cancelled';
        }
        if (failure === 'meeting_ended') {
            await this.telemetry.rejoinFinished(run, 'meeting_ended', outcome.attempts);
        } else {
            await this.telemetry.rejoinFinished(run, 'failed', outcome.attempts, {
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
        return 'failed';
    };

    switchRoom: SwitchRoom = async (targetRoomName, { afterRemoval = false } = {}) => {
        const {
            room,
            store,
            reportMeetError,
            getDisplayName,
            requestAccessDetails,
            meetingLinkNameRef,
            decryptionKeyRef,
            isAwayFromMainRoomRef,
        } = this.dependencies;
        const currentRoomName = selectCurrentBreakoutRoomName(store.getState());

        if (targetRoomName === currentRoomName || this.isReconnecting() || this.leaving) {
            return;
        }

        const controller = new AbortController();
        const { signal } = controller;
        this.rejoinController = controller;
        this.isSwitchingRoom = true;
        store.dispatch(breakoutSwitchStarted(targetRoomName));
        meetingLogger.info('Switching room', { toMainRoom: targetRoomName === null });

        const meetingLinkName = meetingLinkNameRef.current;
        const meetingPassword = selectMeetingPassword(store.getState());
        const displayName = getDisplayName();

        const enterRoom = async (roomName: string | null, accessDetails?: MeetingAccessDetails) => {
            await this.leaveRoomAndMeetCore(signal);
            store.dispatch(resetChatAndReactions());
            const { waitingRoom, canManage } = await this.getWaitingRoomFlags(
                meetingLinkName,
                meetingPassword,
                roomName,
                signal
            );
            await this.connectToRoom({
                meetingLinkName,
                meetingPassword,
                displayName,
                roomName,
                isWaitingRoom: waitingRoom && canManage,
                accessDetails,
                signal,
                afterRemoval,
            });
        };

        // The health check stops only when the switch leaves the room: a refused breakout token keeps the participant
        // in this room, which still needs it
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
                store.dispatch(breakoutSwitchStarted(movedToRoomName));
                await this.enterRoomOrMainRoom(movedToRoomName, enterRoom, signal);
                this.endRun();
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
                    await this.leaveRoomAndMeetCore(signal).catch(noop);
                    throw error;
                }
                reportMeetError('Breakout room refused the access token, staying in the current room', {
                    level: 'warning',
                    context: { error: toReportableError(error) },
                });
                store.dispatch(breakoutRoomLeft(targetRoomName));
                this.endRun();
                return;
            }
            signal.throwIfAborted();
            await this.enterRoomOrMainRoom(
                targetRoomName,
                (roomName) => enterRoom(roomName, roomName === targetRoomName ? targetAccessDetails : undefined),
                signal
            );
            this.endRun();
        } catch (error) {
            if (signal.aborted) {
                return;
            }
            const removedFromMeeting = isRemovedFromMeeting(afterRemoval, error);
            if (!removedFromMeeting && classifyMeetingError(error) !== MeetingErrorKind.MeetingGone) {
                reportMeetError('Room switch failed', { context: { error: toReportableError(error) } });
            }
            if ((await this.failRun(error, signal, { removedFromMeeting })) === 'failed') {
                store.dispatch(setJoinedRoom(false));
            }
        } finally {
            store.dispatch(breakoutSwitchFinished());
        }
    };

    cancelRejoin = () => {
        this.automaticRunStartTimesMs = [];
        const controller = this.rejoinController;
        if (!controller) {
            return;
        }
        this.endRun();
        controller.abort();
        this.dependencies.store.dispatch(setIsReconnecting(false));
    };

    attach = () => {
        const { room } = this.dependencies;
        this.attached = true;
        room.on(RoomEvent.Disconnected, this.handleDisconnected);
        room.on(RoomEvent.ConnectionStateChanged, this.handleConnectionStateChanged);
        room.on(RoomEvent.Reconnected, this.handleReconnected);

        return () => {
            this.attached = false;
            room.off(RoomEvent.Disconnected, this.handleDisconnected);
            room.off(RoomEvent.ConnectionStateChanged, this.handleConnectionStateChanged);
            room.off(RoomEvent.Reconnected, this.handleReconnected);
            this.clearReconnectStallTimeout();
            this.stopHealthCheck();
            this.rejoinController?.abort();
        };
    };

    private isRoomJoined = () => selectJoinedRoom(this.dependencies.store.getState());

    private handleDisconnected = (reason?: DisconnectReason) => {
        const { store } = this.dependencies;
        if (this.isSwitchingRoom || !this.isRoomJoined() || this.leaving) {
            return;
        }
        const breakoutRoomName = selectCurrentBreakoutRoomName(store.getState());
        if (breakoutRoomName !== null && BREAKOUT_ROOM_LEAVING_REASONS.has(reason)) {
            // The meeting goes on, so a time limit reason sent before the breakout room was deleted must not show later
            store.dispatch(setMeetingEndedReason(null));
            // Started before breakoutRoomLeft, whose dispatch would otherwise let the breakout controller start its own
            // return first, without the removal handling
            void this.switchRoom(null, { afterRemoval: reason === DisconnectReason.PARTICIPANT_REMOVED });
            store.dispatch(breakoutRoomLeft(breakoutRoomName));
            return;
        }
        if (shouldRejoinAfterDisconnect(reason)) {
            this.rejoinAfterDisconnect(reason);
        } else if (reason === DisconnectReason.CLIENT_INITIATED && this.isReconnecting()) {
            this.markCallLeftForRejoin();
        } else {
            this.leaveAfterDisconnect(reason);
        }
    };

    private rejoinAfterDisconnect = (reason: DisconnectReason | undefined) => {
        const { store, reportMeetError, joinedRoomLoggedRef } = this.dependencies;
        this.stopHealthCheck();
        store.dispatch(setIsReconnecting(true));
        store.dispatch(setJoinedRoom(false));
        joinedRoomLoggedRef.current = false;
        store.dispatch(resetChatAndReactions());
        store.dispatch(resetUiState());
        if (reason !== DisconnectReason.STATE_MISMATCH) {
            reportMeetError('Room disconnected unexpectedly, rejoining', {
                level: 'warning',
                context: { reason: reason === undefined ? 'none' : DisconnectReason[reason] },
            });
        }
        void this.rejoin(getRejoinReason(reason));
    };

    private markCallLeftForRejoin = () => {
        this.stopHealthCheck();
        this.dependencies.cleanupMlsState();
        this.markCallLeft(DisconnectReason.CLIENT_INITIATED);
    };

    private leaveAfterDisconnect = (reason: DisconnectReason | undefined) => {
        const leaveReason = LEAVE_REASONS_OF_SERVER_ENDINGS.get(reason);
        if (leaveReason) {
            this.telemetry.meetingLeft(leaveReason);
        }
        if (reason === DisconnectReason.DUPLICATE_IDENTITY || reason === DisconnectReason.ROOM_CLOSED) {
            this.dependencies.reportMeetError('Room disconnected unexpectedly', {
                context: { error: DisconnectReason[reason] },
            });
        }
        void this.leave({ reason: 'serverDisconnected', disconnectReason: reason });
    };

    private leaveAbandonedJoin = async () => {
        const { room, meetCoreClient } = this.dependencies;
        await Promise.all([room.disconnect().catch(noop), meetCoreClient.leaveMeeting().catch(noop)]);
    };

    private leaveRoomAndMeetCoreThenMarkCallLeft = async (options: LeaveOptions) => {
        const { room, cleanupMlsState, meetingLinkNameRef, mlsSetupDone } = this.dependencies;
        const isMlsGroupJoined = mlsSetupDone.current;
        const joinCountAtLeave = this.joinCount;

        this.cancelRejoin();
        this.clearReconnectStallTimeout();
        meetingLinkNameRef.current = '';
        this.stopHealthCheck();
        cleanupMlsState();

        if (waitsForRoomAndMeetCore(options)) {
            await room.disconnect().catch(noop);
            if (isMlsGroupJoined) {
                await this.leaveMeetCore(options);
            }
        } else {
            void room.disconnect().catch(noop);
            if (isMlsGroupJoined) {
                void this.leaveMeetCore(options);
            }
        }

        if (this.attached && this.joinCount === joinCountAtLeave) {
            this.markCallLeft(getMeetingLeftReason(options));
        }
    };

    private leaveMeetCore = async (options: LeaveOptions) => {
        const { meetCoreClient, reportMeetError } = this.dependencies;
        const leaveReason = options.reason;
        try {
            await leaveMeetingOrRestart(meetCoreClient, reportMeetError, { leaveReason });
        } catch (error) {
            if (isLeaveErrorReported(options, error)) {
                reportMeetError('Failed to leave meeting', { context: { error, leaveReason } });
            }
        }
    };

    private markCallLeft = (reason: DisconnectReason | undefined) => {
        const { store, onMeetingLeft, instantMeetingRef, joinedRoomLoggedRef } = this.dependencies;
        instantMeetingRef.current = false;
        joinedRoomLoggedRef.current = false;
        store.dispatch(setJoinedRoom(false));
        store.dispatch(resetChatAndReactions());
        store.dispatch(resetUiState());
        onMeetingLeft(reason);
    };

    private handleConnectionStateChanged = (state: ConnectionState) => {
        if (!isLiveKitReconnecting(state)) {
            this.clearReconnectStallTimeout();
            return;
        }
        if (this.reconnectStallTimeout || !this.isRoomJoined()) {
            return;
        }
        this.reconnectStallTimeout = setTimeout(this.handleReconnectStalled, LIVEKIT_RECONNECT_STALL_TIMEOUT_MS);
    };

    private handleReconnectStalled = () => {
        this.reconnectStallTimeout = null;
        if (this.isReconnecting() || !this.isRoomJoined()) {
            return;
        }
        this.dependencies.reportMeetError('LiveKit reconnection stalled, triggering full reconnection', {
            level: 'warning',
            context: { timeoutMs: LIVEKIT_RECONNECT_STALL_TIMEOUT_MS },
        });
        this.handleConnectionLost(RejoinReasonInfo.LivekitConnectionTimeout);
    };

    private handleConnectionLost = (reason: RejoinReasonInfo) => {
        void this.rejoin(reason);
    };

    private handleReconnected = async () => {
        const { api, reportMeetError, meetingLinkNameRef } = this.dependencies;
        if (!this.isRoomJoined()) {
            return;
        }
        const meetingLinkName = meetingLinkNameRef.current;
        try {
            await requestMeetingInfo(api, meetingLinkName, [API_CUSTOM_ERROR_CODES.NOT_FOUND]);
        } catch (error) {
            const isStillInMeeting = meetingLinkNameRef.current === meetingLinkName;
            if (classifyMeetingError(error) === MeetingErrorKind.MeetingGone && isStillInMeeting) {
                this.telemetry.meetingLeft('meeting_ended');
                void this.leave({ reason: 'meetingEnded' });
            } else if (!isExpectedApiFailure(error)) {
                reportMeetError('Meeting check after reconnect failed', {
                    level: 'warning',
                    context: { error: error instanceof ApiError ? serializeApiErrorData(error) : error },
                });
            }
        }
    };

    private clearReconnectStallTimeout = () => {
        if (this.reconnectStallTimeout) {
            clearTimeout(this.reconnectStallTimeout);
            this.reconnectStallTimeout = null;
        }
    };

    private leaveRoomAndMeetCore = async (signal: AbortSignal) => {
        const { room, meetCoreClient, reportMeetError, cleanupMlsState, mlsSetupDone } = this.dependencies;
        const wasMlsActive = mlsSetupDone.current;

        // An attempt that failed after its connect started the health check must not leave it polling the left core
        this.stopHealthCheck();
        await room.disconnect().catch(noop);
        signal.throwIfAborted();

        if (wasMlsActive) {
            await leaveMeetingOrRestart(meetCoreClient, reportMeetError).catch(noop);
            signal.throwIfAborted();
            mlsSetupDone.current = false;
        }

        cleanupMlsState();
    };

    // Read again, as only the host's own client learns that the waiting room was turned on or off in the call
    private getWaitingRoomFlags = async (
        meetingLinkName: string,
        meetingPassword: string,
        roomName: string | null,
        signal: AbortSignal
    ) => {
        const { store } = this.dependencies;
        if (roomName !== null) {
            return { waitingRoom: false, canManage: false };
        }
        try {
            const { meetingInfo } = await store.dispatch(
                refreshMeetingInfoThunk({
                    meetingLinkName,
                    meetingPassword,
                    silence: [API_CUSTOM_ERROR_CODES.PERMISSION_DENIED, API_CUSTOM_ERROR_CODES.NOT_FOUND],
                })
            );
            signal.throwIfAborted();
            store.dispatch(hydrateMeetingPolicies(meetingInfo));
            return { waitingRoom: !!meetingInfo.WaitingRoom, canManage: !!meetingInfo.ManageWaitingRoom };
        } catch (error) {
            if (signal.aborted || getIsConnectionIssue(error)) {
                throw error;
            }
            const state = store.getState();
            return { waitingRoom: selectWaitingRoomSetting(state), canManage: selectCanManageWaitingRoom(state) };
        }
    };

    private connectToRoom = ({ roomName, afterRemoval = false, ...connection }: RoomConnection) => {
        const state = this.dependencies.store.getState();
        return this.connect({
            ...connection,
            timeoutMs: 20 * SECOND,
            target: getAccessTokenTarget(roomName, this.dependencies.isAwayFromMainRoomRef.current),
            desiredCameraState: selectUserCameraIntent(state) ?? selectInitialCameraState(state),
            desiredMicrophoneState: selectUserMicrophoneIntent(state) ?? selectInitialAudioState(state),
            resetParticipantsBeforeFetch: true,
            notifyMlsErrors: 'actionable',
            silencedAccessTokenErrors: getSilencedAccessTokenErrors(roomName, afterRemoval),
        });
    };

    // Shared by the room switch and the rejoin, so both give up a breakout room the same way
    private enterRoomOrMainRoom = async (
        roomName: string | null,
        enterRoom: (roomName: string | null) => Promise<void>,
        signal: AbortSignal
    ) => {
        const { store, reportMeetError, setCurrentRoomName } = this.dependencies;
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
            store.dispatch(breakoutRoomLeft(roomName));
            await enterRoom(null);
        }
    };

    private failRun = async (
        error: unknown,
        signal: AbortSignal,
        { removedFromMeeting = false } = {}
    ): Promise<'failed' | 'meeting_ended' | 'cancelled'> => {
        const {
            store,
            meetCoreClient,
            reportMeetError,
            cleanupMlsState,
            mlsSetupDone,
            accessTokenRef,
            websocketUrlRef,
        } = this.dependencies;

        if (removedFromMeeting || classifyMeetingError(error) === MeetingErrorKind.MeetingGone) {
            this.endRun();
            accessTokenRef.current = null;
            websocketUrlRef.current = null;
            this.telemetry.meetingLeft(removedFromMeeting ? 'removed' : 'meeting_ended');
            await this.leave(
                removedFromMeeting
                    ? { reason: 'serverDisconnected', disconnectReason: DisconnectReason.PARTICIPANT_REMOVED }
                    : { reason: 'meetingEnded' }
            );
            store.dispatch(setIsReconnecting(false));
            return 'meeting_ended';
        }

        if (mlsSetupDone.current) {
            await leaveMeetingOrRestart(meetCoreClient, reportMeetError).catch(noop);
            if (signal.aborted) {
                return 'cancelled';
            }
        }
        this.stopHealthCheck();
        cleanupMlsState();

        store.dispatch(setIsReconnecting(false));
        this.endRun();
        accessTokenRef.current = null;
        websocketUrlRef.current = null;
        this.telemetry.connectionLost();
        store.dispatch(setReconnectionFailed(true));
        return 'failed';
    };

    private endRun = () => {
        this.rejoinController = null;
        this.isSwitchingRoom = false;
    };
}
