import type { DisconnectReason } from 'livekit-client';

import type { AccessTokenTarget } from '@proton/meet/api/meetSrpRequests';

import type { MlsErrorNotifications } from '../hooks/protonMeetContainer/useMlsSession';
import type { UseLiveKitConnectionResult } from '../hooks/useLiveKitConnection';
import type { RejoinOutcome } from './rejoinAttempts';

export interface MeetingAccessDetails {
    accessToken: string;
    websocketUrl: string;
}

export interface ConnectWithMlsParams {
    meetingLinkName: string;
    meetingPassword: string;
    displayName: string;
    timeoutMs: number;
    target?: AccessTokenTarget;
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

export type ConnectionInfo = Awaited<ReturnType<UseLiveKitConnectionResult['connectWithStunFallbackToTurnRelay']>>;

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

export type SwitchRoom = (targetRoomName: string | null, options?: { afterRemoval?: boolean }) => Promise<void>;

export type RequestAccessDetails = (request: {
    meetingLinkName: string;
    displayName: string;
    target?: AccessTokenTarget;
    silence?: boolean | number[];
}) => Promise<MeetingAccessDetails>;

export type RejoinStatus = RejoinOutcome['status'] | 'skipped';

export type LeaveOptions =
    | { reason: 'user' | 'meetingEnded' | 'pageHide' | 'leftJoinPage' }
    | { reason: 'serverDisconnected'; disconnectReason: DisconnectReason | undefined };
