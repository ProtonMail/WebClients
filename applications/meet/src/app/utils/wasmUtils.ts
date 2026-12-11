import {
    resetMeetCoreCallbacks,
    setMeetCoreAgentLeftCallback,
    setMeetCoreAgentPendingCallback,
    setMeetCoreCallbacks,
    setMeetCoreLivekitAdminChangeCallback,
} from '../wasm/meetCoreCallbacks';
import type { MlsRelatedEventNamespace } from '../wasm/mlsRelatedEventNamespace';
import {
    type JoinRequestChangeInfo,
    emitWaitingRoomJoinDecision,
    emitWaitingRoomJoinRequest,
} from '../wasm/waitingRoomCallbacks';
import { forgetGroupKey } from './groupKeyChanges';

declare global {
    interface Window {
        newGroupKeyEvent: {
            new_group_key_for: () => Promise<void>;
        };
        livekitAdminChangeEvent: {
            on_livekit_admin_changed: (
                room_id: string,
                participant_uid: string,
                participant_type: number
            ) => Promise<void>;
        };
        disconnectionEvent: {
            disconnection_handler: () => Promise<void>;
        };
        mlsSyncStateChangeEvent: {
            on_mls_sync_state_changed: (state: number, failedReason?: number) => Promise<void>;
        };
        joinDecisionEvent: {
            on_join_decision: (requestId: string, admitted: boolean) => void;
        };
        joinRequestEvent: {
            on_join_request: (
                change: JoinRequestChangeInfo,
                requestId: string,
                participantUid: string,
                expiresAt: number
            ) => void;
        };
        agentPendingEvent: {
            on_agent_pending: (device_id: string) => Promise<void>;
        };
        agentLeftEvent: {
            on_agent_left: (device_id: string) => Promise<void>;
        };
        mlsRelatedEvent: MlsRelatedEventNamespace;
    }
}

interface SetupWasmDependenciesParameters {
    getGroupKeyInfo: () => Promise<{ key: string; epoch: bigint }>;
    onNewGroupKeyInfo: (key: string, epoch: bigint) => Promise<void>;
    onMlsSyncStateChanged?: (state: number, failedReason?: number) => void;
}

let keyPollIntervalId: ReturnType<typeof setInterval> | null = null;
let pollForNewGroupKey: (() => Promise<void>) | null = null;

const stopGroupKeyPolling = () => {
    if (keyPollIntervalId !== null) {
        clearInterval(keyPollIntervalId);
        keyPollIntervalId = null;
    }
};

export const startGroupKeyPolling = () => {
    stopGroupKeyPolling();

    keyPollIntervalId = setInterval(() => {
        void pollForNewGroupKey?.();
    }, 5_000);
};

export const installWaitingRoomCallbackNamespaces = () => {
    window.joinDecisionEvent = {
        on_join_decision: (requestId: string, admitted: boolean) => {
            emitWaitingRoomJoinDecision(requestId, admitted);
        },
    };
    window.joinRequestEvent = {
        on_join_request: (change, requestId, participantUid, expiresAt) => {
            emitWaitingRoomJoinRequest(change, requestId, participantUid, expiresAt);
        },
    };
};

export const cleanupWasmDependencies = () => {
    stopGroupKeyPolling();
    pollForNewGroupKey = null;

    window.newGroupKeyEvent = { new_group_key_for: async () => {} };
    window.livekitAdminChangeEvent = {
        on_livekit_admin_changed: async () => {},
    };
    window.disconnectionEvent = { disconnection_handler: async () => {} };
    window.mlsSyncStateChangeEvent = { on_mls_sync_state_changed: async () => {} };
    window.agentPendingEvent = { on_agent_pending: async () => {} };
    window.agentLeftEvent = { on_agent_left: async () => {} };

    resetMeetCoreCallbacks();
    forgetGroupKey();
};

export const setupWasmDependencies = ({
    getGroupKeyInfo,
    onNewGroupKeyInfo,
    onMlsSyncStateChanged,
}: SetupWasmDependenciesParameters) => {
    let lastEpoch: bigint | undefined;

    cleanupWasmDependencies();

    const onNewGroupKey = async () => {
        const groupKeyInfo = await getGroupKeyInfo();

        if (groupKeyInfo && groupKeyInfo.epoch !== lastEpoch) {
            lastEpoch = groupKeyInfo.epoch;
            await onNewGroupKeyInfo(groupKeyInfo.key, groupKeyInfo.epoch);
        }
    };

    const onDisconnection = async () => {};

    const onMlsSyncStateChangedInternal = async (state: number, failedReason?: number) => {
        onMlsSyncStateChanged?.(state, failedReason);
    };

    window.newGroupKeyEvent = {
        new_group_key_for: onNewGroupKey,
    };

    window.disconnectionEvent = {
        disconnection_handler: onDisconnection,
    };

    window.mlsSyncStateChangeEvent = {
        on_mls_sync_state_changed: onMlsSyncStateChangedInternal,
    };

    // Install waiting room callback namespaces for the WASM direct client
    installWaitingRoomCallbackNamespaces();

    setMeetCoreCallbacks({
        onNewGroupKey,
        onDisconnection,
        onMlsSyncStateChanged: onMlsSyncStateChangedInternal,
        onLivekitAdminChange: undefined,
    });

    pollForNewGroupKey = async () => {
        const groupKeyInfo = await getGroupKeyInfo().catch(() => null);
        if (groupKeyInfo && groupKeyInfo.epoch !== lastEpoch) {
            lastEpoch = groupKeyInfo.epoch;
            await onNewGroupKeyInfo(groupKeyInfo.key, groupKeyInfo.epoch);
        }
    };
};

interface SetupLiveKitAdminChangeEventParameters {
    onLiveKitAdminChanged: (meetingLinkName: string, participantUid: string, participantType: number) => Promise<void>;
}

export const setupLiveKitAdminChangeEvent = ({ onLiveKitAdminChanged }: SetupLiveKitAdminChangeEventParameters) => {
    const callback = async (room_id: string, participant_uid: string, participant_type: number) => {
        await onLiveKitAdminChanged(room_id, participant_uid, participant_type);
    };

    window.livekitAdminChangeEvent = {
        on_livekit_admin_changed: callback,
    };

    setMeetCoreLivekitAdminChangeCallback(callback);
};

interface SetupAgentPendingEventParameters {
    onAgentPending: (deviceId: string) => Promise<void>;
}

export const setupAgentPendingEvent = ({ onAgentPending }: SetupAgentPendingEventParameters) => {
    window.agentPendingEvent = {
        on_agent_pending: onAgentPending,
    };

    setMeetCoreAgentPendingCallback(onAgentPending);
};

interface SetupAgentLeftEventParameters {
    onAgentLeft: (deviceId: string) => Promise<void>;
}

export const setupAgentLeftEvent = ({ onAgentLeft }: SetupAgentLeftEventParameters) => {
    window.agentLeftEvent = {
        on_agent_left: onAgentLeft,
    };

    setMeetCoreAgentLeftCallback(onAgentLeft);
};
