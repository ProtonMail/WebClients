import initWasm, { App, ChatAttachmentInfo, MeetCoreErrorEnum } from '@proton-meet/proton-meet-core';

import { createWorkerLogger } from '../utils/workerLogger';
import { toChatComposeResultData, toChatIncomingEventInfoData } from './MeetCoreClient';
import type {
    MeetCoreCookieAckMessage,
    MeetCoreInitFailureResponseMessage,
    MeetCoreInitRequestMessage,
    MeetCoreInitSuccessResponseMessage,
    MeetCoreRpcFailureResponseMessage,
    MeetCoreRpcRequestMessage,
    MeetCoreRpcResult,
    MeetCoreRpcSuccessResponseMessage,
    MeetCoreWorkerError,
    MeetCoreWorkerEventMessage,
    MeetCoreWorkerFailureMessage,
    MeetCoreWorkerRequestMessage,
} from './meetCoreWorkerProtocol';
import {
    MLS_LOG_CONTEXT,
    type MlsRelatedEventNamespace,
    createMlsRelatedEventNamespace,
} from './mlsRelatedEventNamespace';

interface WorkerCallbackGlobals extends DedicatedWorkerGlobalScope {
    newGroupKeyEvent?: {
        new_group_key_for: () => Promise<void>;
    };
    livekitAdminChangeEvent?: {
        on_livekit_admin_changed: (
            meetingLinkName: string,
            participantUid: string,
            participantType: number
        ) => Promise<void>;
    };
    disconnectionEvent?: {
        disconnection_handler: () => Promise<void>;
    };
    mlsSyncStateChangeEvent?: {
        on_mls_sync_state_changed: (state: number, failedReason?: number) => Promise<void>;
    };
    joinDecisionEvent?: {
        on_join_decision: (requestId: string, admitted: boolean) => void;
    };
    joinRequestEvent?: {
        on_join_request: (change: 0 | 1, requestId: string, participantUid: string, expiresAt: number) => void;
    };
    agentPendingEvent?: {
        on_agent_pending: (deviceId: string) => Promise<void>;
    };
    agentLeftEvent?: {
        on_agent_left: (deviceId: string) => Promise<void>;
    };
    mlsRelatedEvent?: MlsRelatedEventNamespace;
}

const workerGlobal = self as WorkerCallbackGlobals;
const logger = createWorkerLogger('meetCoreWorker');
const mlsLogger = createWorkerLogger(MLS_LOG_CONTEXT);

const meetCoreErrorEnumValues = new Set<number>(
    Object.values(MeetCoreErrorEnum).filter((value): value is number => typeof value === 'number')
);

let wasmInitialized = false;
let app: App | null = null;

const ensureWasmInitialized = async (wasmModule: WebAssembly.Module) => {
    if (wasmInitialized) {
        return;
    }
    await initWasm({ module_or_path: wasmModule });
    wasmInitialized = true;
};

const getApp = () => {
    if (!app) {
        throw new Error('Meet core worker app is not initialized');
    }
    return app;
};

const toWorkerError = (error: Error | string | number | null | undefined): MeetCoreWorkerError => {
    if (typeof error === 'number' && meetCoreErrorEnumValues.has(error)) {
        return { kind: 'meet-core-error-enum', value: error };
    }

    if (error instanceof Error) {
        const custom = error as { code?: unknown; kind?: unknown };
        const code = typeof custom.code === 'number' ? custom.code : undefined;
        const meetCoreKind =
            typeof custom.kind === 'number' && meetCoreErrorEnumValues.has(custom.kind)
                ? (custom.kind as MeetCoreErrorEnum)
                : undefined;
        return {
            kind: 'error',
            message: error.message,
            stack: error.stack,
            code,
            meetCoreKind,
        };
    }

    return {
        kind: 'error',
        message: String(error ?? 'Unknown meet-core worker error'),
    };
};

const toFailureMessage = (error: Error | string | number | null | undefined): MeetCoreWorkerFailureMessage => {
    const workerError = toWorkerError(error);
    return {
        type: 'meet-core:worker-failure',
        message: workerError.kind === 'error' ? workerError.message : `MeetCoreErrorEnum:${workerError.value}`,
    };
};

const installWorkerCallbackNamespaces = () => {
    workerGlobal.newGroupKeyEvent = {
        new_group_key_for: async () => {
            const message: MeetCoreWorkerEventMessage = { type: 'meet-core:event:new-group-key' };
            workerGlobal.postMessage(message);
        },
    };

    workerGlobal.livekitAdminChangeEvent = {
        on_livekit_admin_changed: async (meetingLinkName: string, participantUid: string, participantType: number) => {
            const message: MeetCoreWorkerEventMessage = {
                type: 'meet-core:event:livekit-admin-change',
                meetingLinkName,
                participantUid,
                participantType,
            };
            workerGlobal.postMessage(message);
        },
    };

    workerGlobal.disconnectionEvent = {
        disconnection_handler: async () => {
            const message: MeetCoreWorkerEventMessage = { type: 'meet-core:event:disconnection' };
            workerGlobal.postMessage(message);
        },
    };

    workerGlobal.mlsSyncStateChangeEvent = {
        on_mls_sync_state_changed: async (state: number, failedReason?: number) => {
            const message: MeetCoreWorkerEventMessage = {
                type: 'meet-core:event:mls-sync-state',
                state,
                reason: failedReason,
            };
            workerGlobal.postMessage(message);
        },
    };

    workerGlobal.joinDecisionEvent = {
        on_join_decision: (requestId: string, admitted: boolean) => {
            const message: MeetCoreWorkerEventMessage = {
                type: 'meet-core:event:join-decision',
                requestId,
                admitted,
            };
            workerGlobal.postMessage(message);
        },
    };

    workerGlobal.joinRequestEvent = {
        on_join_request: (change: 0 | 1, requestId: string, participantUid: string, expiresAt: number) => {
            const message: MeetCoreWorkerEventMessage = {
                type: 'meet-core:event:join-request',
                change,
                requestId,
                participantUid,
                expiresAt,
            };
            workerGlobal.postMessage(message);
        },
    };

    workerGlobal.agentPendingEvent = {
        on_agent_pending: async (deviceId: string) => {
            const message: MeetCoreWorkerEventMessage = {
                type: 'meet-core:event:agent-pending',
                deviceId,
            };
            workerGlobal.postMessage(message);
        },
    };

    workerGlobal.agentLeftEvent = {
        on_agent_left: async (deviceId: string) => {
            const message: MeetCoreWorkerEventMessage = {
                type: 'meet-core:event:agent-left',
                deviceId,
            };
            workerGlobal.postMessage(message);
        },
    };

    workerGlobal.mlsRelatedEvent = createMlsRelatedEventNamespace(mlsLogger.info);
};

const handleInit = async (request: MeetCoreInitRequestMessage) => {
    await ensureWasmInitialized(request.params.wasmModule);
    installWorkerCallbackNamespaces();

    const { env, appVersion, userAgent, dbPath, httpHost, wsHost, userId, uid } = request.params;

    app = await new App(env, appVersion, userAgent, dbPath, httpHost, wsHost, userId, uid);
    app.setWorkerCookieBridgeEnabled(true);
    if (request.params.logMlsRelatedEvents) {
        app.setMlsRelatedEventHandler();
    }
    app.setUseCachedServerTime(request.params.useCachedServerTime);
    app.setUseMessageQueues(request.params.useMessageQueues);
    logger.info(`setUseMessageQueues(${request.params.useMessageQueues}) [worker]`);
    app.setRoomPolicyV2(request.params.roomPolicyV2);
    app.setHostAbsentOnLeave(request.params.hostAbsentOnLeave);
};

const handleRpcRequest = async (request: MeetCoreRpcRequestMessage): Promise<MeetCoreRpcResult> => {
    const activeApp = getApp();

    switch (request.method) {
        case 'ping':
            return activeApp.ping();
        case 'joinMeeting':
            return activeApp.joinMeeting(...request.params);
        case 'listPendingAgents':
            return activeApp.listPendingAgents(...request.params);
        case 'admitAgent':
            return activeApp.admitAgent(...request.params);
        case 'requestClosedCaptions':
            return activeApp.requestClosedCaptions(...request.params);
        case 'stopClosedCaptions':
            return activeApp.stopClosedCaptions(...request.params);
        case 'setClosedCaptionsAvailabilityAsHost':
            return activeApp.setClosedCaptionsAvailabilityAsHost(...request.params);
        case 'leaveMeeting':
            return activeApp.leaveMeeting();
        case 'triggerWebSocketReconnect':
            return activeApp.triggerWebSocketReconnect();
        case 'getJoinType':
            return activeApp.getJoinType(...request.params);
        case 'getGroupKey': {
            const groupKeyInfo = await activeApp.getGroupKey();
            return { key: groupKeyInfo.key, epoch: groupKeyInfo.epoch };
        }
        case 'getGroupDisplayCode': {
            const groupDisplayCode = await activeApp.getGroupDisplayCode();
            return { full_code: groupDisplayCode.full_code };
        }
        case 'getGroupLen':
            return activeApp.getGroupLen();
        case 'isMlsUpToDate':
            return activeApp.isMlsUpToDate();
        case 'isWebsocketHasReconnected':
            return activeApp.isWebsocketHasReconnected();
        case 'getWsState':
            return activeApp.getWsState();
        case 'getAvailableEmojiReactions':
            return activeApp.getAvailableEmojiReactions();
        case 'isValidEmojiReaction':
            return activeApp.isValidEmojiReaction(...request.params);
        case 'setMlsGroupUpdateHandler':
            return activeApp.setMlsGroupUpdateHandler();
        case 'setMlsSyncStateUpdateHandler':
            return activeApp.setMlsSyncStateUpdateHandler();
        case 'setLiveKitAdminChangeHandler':
            return activeApp.setLiveKitAdminChangeHandler();
        case 'setAgentPendingHandler':
            return activeApp.setAgentPendingHandler();
        case 'setAgentLeftHandler':
            return activeApp.setAgentLeftHandler();
        case 'setDisconnectionHandler':
            return activeApp.setDisconnectionHandler();
        case 'setLivekitActiveUuids':
            return activeApp.setLivekitActiveUuids(...request.params);
        case 'setWebsocketPingInterval':
            return activeApp.setWebsocketPingInterval(...request.params);
        case 'setWebsocketPongTimeout':
            return activeApp.setWebsocketPongTimeout(...request.params);
        case 'setWebsocketMaxPingFailures':
            return activeApp.setWebsocketMaxPingFailures(...request.params);
        case 'encryptMessage': {
            const encryptedMessage = await activeApp.encryptMessage(...request.params);
            return new Uint8Array(encryptedMessage);
        }
        case 'decryptMessage': {
            const decryptedMessage = await activeApp.decryptMessage(...request.params);
            return {
                message: decryptedMessage.message,
                sender_participant_id: decryptedMessage.sender_participant_id,
            };
        }
        case 'logStartToJoinRoom':
            return activeApp.logStartToJoinRoom();
        case 'logJoinedRoom':
            return activeApp.logJoinedRoom(...request.params);
        case 'logJoinedRoomFailed':
            return activeApp.logJoinedRoomFailed(...request.params);
        case 'logConnectionLost':
            return activeApp.logConnectionLost();
        case 'logUserEpochHealth':
            return activeApp.logUserEpochHealth(...request.params);
        case 'logUserRejoin':
            return activeApp.logUserRejoin(...request.params);
        case 'tryLogDesignatedCommitter':
            return activeApp.tryLogDesignatedCommitter(...request.params);
        case 'removeParticipant':
            return activeApp.removeParticipant(...request.params);
        case 'updateParticipantTrackSettings': {
            const settings = await activeApp.updateParticipantTrackSettings(...request.params);
            return {
                audio: settings.audio,
                video: settings.video,
            };
        }
        case 'endMeeting':
            return activeApp.endMeeting();
        case 'composeChatMessage': {
            const [text, replyToId, topicId, attachment] = request.params;
            const result = await activeApp.composeChatMessage(
                text,
                replyToId,
                topicId,
                attachment && new ChatAttachmentInfo(attachment.url, attachment.expires)
            );
            return toChatComposeResultData(result);
        }
        case 'composeChatReaction': {
            const result = await activeApp.composeChatReaction(...request.params);
            return toChatComposeResultData(result);
        }
        case 'composeChatUnreact': {
            const result = await activeApp.composeChatUnreact(...request.params);
            return toChatComposeResultData(result);
        }
        case 'decodeChat': {
            const result = await activeApp.decodeChat(...request.params);
            return toChatIncomingEventInfoData(result);
        }
        case 'hasMlsGroupInfo':
            return activeApp.hasMlsGroupInfo();
        case 'prepareMlsSessionForWaitingRoom':
            return activeApp.prepareMlsSessionForWaitingRoom(...request.params);
        case 'refreshWaitingRoomGuestSessionForJoinRequest':
            return activeApp.refreshWaitingRoomGuestSessionForJoinRequest(...request.params);
        case 'createJoinRequest':
            return activeApp.createJoinRequest(...request.params);
        case 'waitForWaitingRoomWelcome':
            return activeApp.waitForWaitingRoomWelcome(...request.params);
        case 'cancelWaitingRoomJoinRequest':
            return activeApp.cancelWaitingRoomJoinRequest(...request.params);
        case 'clearWaitingRoomJoinRequest':
            return activeApp.clearWaitingRoomJoinRequest();
        case 'setJoinDecisionHandler':
            return activeApp.setJoinDecisionHandler();
        case 'clearJoinDecisionHandler':
            return activeApp.clearJoinDecisionHandler();
        case 'setJoinRequestHandler':
            return activeApp.setJoinRequestHandler();
        case 'clearJoinRequestHandler':
            return activeApp.clearJoinRequestHandler();
        case 'admitWaitingRoomJoinRequest':
            return activeApp.admitWaitingRoomJoinRequest(...request.params);
        case 'admitAllWaitingRoomJoinRequests':
            return activeApp.admitAllWaitingRoomJoinRequests(...request.params);
        case 'rejectWaitingRoomJoinRequest':
            return activeApp.rejectWaitingRoomJoinRequest(...request.params);
        case 'updateWaitingRoomSetting':
            return activeApp.updateWaitingRoomSetting(...request.params);
    }
};

const isCookieAckMessage = (message: MeetCoreWorkerRequestMessage): message is MeetCoreCookieAckMessage =>
    message.type === 'meet-core:cookie-ack';

workerGlobal.addEventListener('error', (event: ErrorEvent) => {
    workerGlobal.postMessage(toFailureMessage(event.message));
});

workerGlobal.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
    workerGlobal.postMessage(toFailureMessage(event.reason as Error | string | number | null | undefined));
});

workerGlobal.addEventListener('message', async (event: MessageEvent<MeetCoreWorkerRequestMessage>) => {
    const message = event.data;
    if (isCookieAckMessage(message)) {
        return;
    }

    if (message.type === 'meet-core:init') {
        try {
            await handleInit(message);
            const response: MeetCoreInitSuccessResponseMessage = {
                type: 'meet-core:init-result',
                id: message.id,
                ok: true,
            };
            workerGlobal.postMessage(response);
        } catch (error) {
            const response: MeetCoreInitFailureResponseMessage = {
                type: 'meet-core:init-result',
                id: message.id,
                ok: false,
                error: toWorkerError(error as Error | string | number | null | undefined),
            };
            workerGlobal.postMessage(response);
        }
        return;
    }

    try {
        const result = await handleRpcRequest(message);
        const response: MeetCoreRpcSuccessResponseMessage = {
            type: 'meet-core:rpc-result',
            id: message.id,
            method: message.method,
            ok: true,
            result,
        } as MeetCoreRpcSuccessResponseMessage;
        workerGlobal.postMessage(response);
    } catch (error) {
        const response: MeetCoreRpcFailureResponseMessage = {
            type: 'meet-core:rpc-result',
            id: message.id,
            method: message.method,
            ok: false,
            error: toWorkerError(error as Error | string | number | null | undefined),
        };
        workerGlobal.postMessage(response);
    }
});
