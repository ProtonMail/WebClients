import type { MutableRefObject } from 'react';

import type { RejoinReasonInfo } from '@proton-meet/proton-meet-core';
import type { Room } from 'livekit-client';

import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import {
    roomJoined,
    setIsReconnecting,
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
import { refreshMeetingInfoThunk } from '@proton/meet/store/slices/meetingInfoModel';
import { hydrateMeetingPolicies, selectWaitingRoomSetting } from '@proton/meet/store/slices/settings';
import type { MeetStore } from '@proton/meet/store/store';
import { getIsConnectionIssue } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { SECOND } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { useGetFlag } from '@proton/unleash/useGetFlag';
import noop from '@proton/utils/noop';

import { MeetingErrorKind, classifyMeetingError } from '../../utils/classifyMeetingError';
import type { MeetCoreClient } from '../../wasm/MeetCoreClient';
import { leaveMeetingOrRestart } from '../../wasm/meetCoreStallRecovery';
import { ConnectionTelemetry, type RejoinRun } from './ConnectionTelemetry';
import { type RejoinOutcome, runRejoinAttempts } from './rejoinAttempts';
import {
    AUTOMATIC_REJOIN_RUN_LIMIT,
    AUTOMATIC_REJOIN_RUN_WINDOW_MS,
    canStartAutomaticRejoinRun,
    recordAutomaticRejoinRunStart,
} from './rejoinRunLimit';
import type { UseMeetingConnectionResult } from './useMeetingConnection';

export type RejoinStatus = RejoinOutcome['status'] | 'skipped';

interface MeetingConnectionDependencies {
    room: Room;
    meetCoreClient: MeetCoreClient;
    store: MeetStore;
    getFlag: ReturnType<typeof useGetFlag>;
    connectWithMls: UseMeetingConnectionResult['connectWithMls'];
    reportMeetError: ReportMeetError;
    allowHealthCheck: () => void;
    disallowHealthCheck: () => void;
    cleanupMlsState: () => void;
    showMeetingEnded: () => void;
    getDisplayName: () => string;
    meetingLinkNameRef: MutableRefObject<string>;
    mlsSetupDone: MutableRefObject<boolean>;
    accessTokenRef: MutableRefObject<string | null>;
    websocketUrlRef: MutableRefObject<string | null>;
}

export class MeetingConnection {
    private rejoinController: AbortController | null = null;

    private automaticRunStartTimesMs: readonly number[] = [];

    private readonly telemetry: ConnectionTelemetry;

    constructor(private readonly dependencies: MeetingConnectionDependencies) {
        this.telemetry = new ConnectionTelemetry(dependencies);
    }

    isReconnecting = () => this.rejoinController !== null;

    rejoin = async (reason: RejoinReasonInfo, { manual = false }: { manual?: boolean } = {}): Promise<RejoinStatus> => {
        const {
            store,
            meetCoreClient,
            connectWithMls,
            reportMeetError,
            allowHealthCheck,
            disallowHealthCheck,
            cleanupMlsState,
            showMeetingEnded,
            getDisplayName,
            meetingLinkNameRef,
            mlsSetupDone,
            accessTokenRef,
            websocketUrlRef,
        } = this.dependencies;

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
        disallowHealthCheck();

        const meetingLinkName = meetingLinkNameRef.current;
        const meetingPassword = selectMeetingPassword(store.getState());
        const displayName = getDisplayName();

        // The backend puts every new access token of an admitted participant in the waiting room, so meet-core
        // refuses their rejoin: they go back to the prejoin, whose Join asks the host again
        let mustAskForReadmission = false;

        const attemptRejoin = async () => {
            await this.leaveRoomAndMeetCore(signal);
            const { waitingRoom, canManage } = await this.getWaitingRoomFlags(meetingLinkName, meetingPassword, signal);
            if (waitingRoom && !canManage) {
                mustAskForReadmission = true;
                return;
            }
            const state = store.getState();
            await connectWithMls({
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
                allowHealthCheck();
            }
            store.dispatch(setIsReconnecting(false));
            this.rejoinController = null;
            await this.telemetry.rejoinFinished(
                run,
                mustAskForReadmission ? 'readmission' : 'success',
                outcome.attempts
            );
            return 'joined';
        }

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

        if (mlsSetupDone.current) {
            await leaveMeetingOrRestart(meetCoreClient, reportMeetError).catch(noop);
            if (signal.aborted) {
                await this.telemetry.rejoinFinished(run, 'cancelled', outcome.attempts);
                return 'cancelled';
            }
        }
        disallowHealthCheck();
        cleanupMlsState();

        store.dispatch(setIsReconnecting(false));
        this.rejoinController = null;
        accessTokenRef.current = null;
        websocketUrlRef.current = null;
        if (isMeetingGone) {
            meetingLinkNameRef.current = '';
            this.telemetry.meetingEnded();
            showMeetingEnded();
            await this.telemetry.rejoinFinished(run, 'meeting_ended', outcome.attempts);
        } else {
            this.telemetry.connectionLost();
            store.dispatch(setReconnectionFailed(true));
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

    cancelRejoin = () => {
        this.automaticRunStartTimesMs = [];
        const controller = this.rejoinController;
        if (!controller) {
            return;
        }
        this.rejoinController = null;
        controller.abort();
        this.dependencies.store.dispatch(setIsReconnecting(false));
    };

    dispose = () => this.rejoinController?.abort();

    private leaveRoomAndMeetCore = async (signal: AbortSignal) => {
        const { room, meetCoreClient, reportMeetError, cleanupMlsState, mlsSetupDone } = this.dependencies;
        const wasMlsActive = mlsSetupDone.current;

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
    private getWaitingRoomFlags = async (meetingLinkName: string, meetingPassword: string, signal: AbortSignal) => {
        const { store } = this.dependencies;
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
}
