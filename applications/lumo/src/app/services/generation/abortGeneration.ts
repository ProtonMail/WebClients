import { markArtifactTelemetryLiveMessageStopped } from '../../components/Conversation/artifact/artifactVersionTelemetry';
import { selectMessagesByConversationId } from '../../redux/selectors';
import { updateConversationStatus } from '../../redux/slices/core/conversations';
import { deleteMessage, finishMessage, pushMessageRequest } from '../../redux/slices/core/messages';
import type { LumoDispatch, LumoState } from '../../redux/store';
import { extraThunkArguments } from '../../redux/thunk';
import type { ConversationId, Message, SpaceId } from '../../types';
import { ConversationStatus, Role, isCompactionMessage } from '../../types';
import { generationRegistry } from './generationRegistry';
import { discardGenerationRecovery } from './recovery';

export function isAbortError(error: unknown): boolean {
    if (!(error instanceof Error)) {
        return false;
    }
    return error.name === 'AbortError' || (error as Error & { code?: string }).code === 'AbortError';
}

export function throwIfAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
        throw new DOMException('The operation was aborted', 'AbortError');
    }
}

/** Save a stopped attempt once its owner has finished preparing or streaming it. */
export function persistStoppedAssistant(dispatch: LumoDispatch, message: Message | undefined, spaceId: SpaceId): void {
    if (!message) {
        return;
    }

    markArtifactTelemetryLiveMessageStopped(message.id);
    dispatch(
        finishMessage({
            messageId: message.id,
            conversationId: message.conversationId,
            spaceId,
            content: message.content ?? '',
            status: 'succeeded',
            role: Role.Assistant,
            stoppedByUser: true,
        })
    );
    dispatch(pushMessageRequest({ id: message.id }));
}

type CancelGenerationOptions = {
    /** When the AbortController was already triggered elsewhere. */
    skipSignalAbort?: boolean;
    stoppedByUser?: boolean;
};

const pausedStopsInProgress = new Set<ConversationId>();

/**
 * Stop an in-flight generation and return the conversation UI to an idle state.
 * Aborts the registered signal, finalizes placeholder assistant messages with any
 * streamed content, and removes in-progress compaction markers.
 */
export function cancelConversationGeneration(
    dispatch: LumoDispatch,
    getState: () => LumoState,
    conversationId: ConversationId,
    { skipSignalAbort = false, stoppedByUser = !skipSignalAbort }: CancelGenerationOptions = {}
): void {
    if (!skipSignalAbort) {
        if (pausedStopsInProgress.has(conversationId)) {
            return;
        }
        if (!generationRegistry.isInProgress(conversationId)) {
            const api = extraThunkArguments.api;
            if (api) {
                // A tab observing a checkpoint cannot stop the tab holding its lock.
                // Only mark a paused reply once the lock was acquired and its checkpoint removed.
                pausedStopsInProgress.add(conversationId);
                void discardGenerationRecovery(api, conversationId, { pendingOnly: true })
                    .then((record) => {
                        if (!record) {
                            return;
                        }
                        const message = getState().messages[record.message.id];
                        if (message?.placeholder) {
                            persistStoppedAssistant(dispatch, message, record.space.id);
                            if (!generationRegistry.isInProgress(conversationId)) {
                                dispatch(
                                    updateConversationStatus({
                                        id: conversationId,
                                        status: ConversationStatus.COMPLETED,
                                    })
                                );
                            }
                        }
                    })
                    .catch(() => undefined)
                    .finally(() => pausedStopsInProgress.delete(conversationId));
            }
            return;
        }
        generationRegistry.abort(conversationId);
    }

    const state = getState();
    const spaceId = state.conversations[conversationId]?.spaceId;
    if (!spaceId) {
        dispatch(updateConversationStatus({ id: conversationId, status: ConversationStatus.COMPLETED }));
        return;
    }

    const conversationMessages = selectMessagesByConversationId(conversationId)(state);

    for (const message of Object.values(conversationMessages)) {
        if (message.compaction?.status === 'compacting' && isCompactionMessage(message)) {
            dispatch(deleteMessage(message.id));
            continue;
        }

        if (message.role === Role.Assistant && message.placeholder) {
            markArtifactTelemetryLiveMessageStopped(message.id);
            dispatch(
                finishMessage({
                    messageId: message.id,
                    conversationId,
                    spaceId,
                    content: message.content ?? '',
                    status: 'succeeded',
                    role: Role.Assistant,
                    ...(stoppedByUser && { stoppedByUser }),
                })
            );
        }
    }

    dispatch(updateConversationStatus({ id: conversationId, status: ConversationStatus.COMPLETED }));
}
