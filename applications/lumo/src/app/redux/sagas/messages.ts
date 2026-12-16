import isEqual from 'lodash/isEqual';
import type { SagaIterator } from 'redux-saga';
import { actionChannel, call, delay, fork, getContext, put, race, select, take } from 'redux-saga/effects';

import { MAX_MESSAGES_PER_CONVERSATION } from '../../constants/limits';
import type { AesGcmCryptoKey } from '../../crypto/types';
import type { DbApi } from '../../indexedDb/db';
import { isGeneratedImageAttachment } from '../../lib/imageAttachment';
import type { LumoApi } from '../../remote/api';
import { convertNewMessageToApi } from '../../remote/conversion';
import type { Priority } from '../../remote/scheduler';
import type { IdMapEntry, RemoteId, RemoteMessage, ResourceType } from '../../remote/types';
import { deserializeMessage, serializeMessage } from '../../serialization';
import type { RecoveryRecord } from '../../services/generation/recovery';
import { getGenerationRecovery, removeGenerationRecovery } from '../../services/generation/recovery';
import type { Conversation, Message, MessageId, SerializedMessage, Space, SpaceId } from '../../types';
import { cleanMessage, cleanSerializedMessage, getSpaceDek, isEmptyMessagePriv } from '../../types';
import { selectConversationById, selectMessageById, selectRemoteIdFromLocal, selectSpaceById } from '../selectors';
import type { PullAttachmentRequest } from '../slices/core/attachments';
import { pushAttachmentRequest } from '../slices/core/attachments';
import { pullConversationRequest } from '../slices/core/conversations';
import { addIdMapEntry } from '../slices/core/idmap';
import {
    type PushMessageRequest,
    type PushMessageSuccess,
    addMessage,
    deleteAllMessages,
    deleteMessage,
    locallyRefreshMessageFromRemoteRequest,
    pullMessageFailure,
    pullMessageSuccess,
    pushMessageFailure,
    pushMessageNeedsRetry,
    pushMessageNoop,
    pushMessageRequest,
    pushMessageSuccess,
} from '../slices/core/messages';
import { messageDecryptionFailed } from '../slices/messageLoadFailures';
import { addResourceLimitError } from '../slices/meta/errors';
import type { LumoState } from '../store';
import { considerRequestingFullAttachment } from './attachments';
import { considerRequestingFullMessage, waitForConversation } from './conversationMessageCoordination';
import { waitForMapping } from './idmap';
import {
    ClientError,
    RETRY_PUSH_EVERY_MS,
    callWithRetry,
    isClientError,
    isConflictClientError,
    isLimitReachedError,
    reportLocalSaveFailure,
} from './sagaErrors';
import { waitForSpace } from './spaces';

const PARENT_MESSAGE_MAPPING_TIMEOUT_MS = 30_000;

// Only messages that already attempted to upload can be resumed by a parent mapping.
export type WaitingMessageUploads = Map<MessageId, Set<MessageId>>;

/*** helpers ***/

function* saveDirtyMessage(serializedMessage: SerializedMessage): SagaIterator<boolean> {
    console.log('Saga triggered: saveDirtyMessage', serializedMessage);

    // Check if this message belongs to a ghost conversation - if so, skip saving to IndexedDB
    const conversation: Conversation | undefined = yield select(
        selectConversationById(serializedMessage.conversationId)
    );
    if (conversation?.ghost) {
        console.log('saveDirtyMessage: Message belongs to ghost conversation, skipping IndexedDB persistence');
        return true;
    }

    const dbApi: DbApi = yield getContext('dbApi');
    // A failed local write, e.g. storage quota exceeded, must not block the upload.
    try {
        yield call([dbApi, dbApi.updateMessage], serializedMessage, {
            dirty: true,
        });
        return true;
    } catch (e) {
        yield call(reportLocalSaveFailure, 'saveDirtyMessage', e);
        return false;
    }
}

function* clearDirtyIfUnchanged(serializedMessage: SerializedMessage): SagaIterator<boolean> {
    console.log('Saga triggered: clearDirtyIfUnchanged', serializedMessage);
    // fixme: possibly racy between getting `fresh` and storing the object
    // fixme: consider delegating the CAS to dbApi instead, which can manage the read-then-write inside a tx
    const dbApi: DbApi = yield getContext('dbApi');
    const localId = serializedMessage.id;
    const fresh = yield call([dbApi, dbApi.getMessageById], localId);
    const { dirty: _a, ...a } = cleanSerializedMessage(fresh);
    const { dirty: _b, ...b } = cleanSerializedMessage(serializedMessage);
    const unchanged = isEqual(a, b);
    // todo improvement: dbApi.clearDirtyMessage() directly there
    if (unchanged) {
        yield call([dbApi, dbApi.updateMessage], serializedMessage, { dirty: false });
        return true;
    } else {
        console.log('clearDirtyIfUnchanged: found changed data: ', { a, b });
        return false;
    }
}

function* serializeMessageSaga(message: Message, spaceDek?: AesGcmCryptoKey): SagaIterator<SerializedMessage> {
    const { id: localId, conversationId } = message;

    let spaceDek_: AesGcmCryptoKey;
    if (spaceDek) {
        spaceDek_ = spaceDek;
    } else {
        const conversation: Conversation | undefined = yield select(selectConversationById(conversationId));
        if (!conversation) {
            throw new Error(
                `serializeMessageSaga ${localId}: cannot get space dek: cannot find parent conversation ${conversationId}`
            );
        }
        const { spaceId } = conversation;

        const space: Space | undefined = yield select(selectSpaceById(spaceId));
        if (!space) {
            throw new Error(
                `serializeMessageSaga ${localId}: cannot get space dek: cannot find parent space ${spaceId}`
            );
        }
        spaceDek_ = yield call(getSpaceDek, space);
    }

    const serializedMessage: SerializedMessage | undefined = yield call(serializeMessage, message, spaceDek_);
    if (!serializedMessage) {
        throw new Error(`serializeMessageSaga ${localId}: cannot serialize message ${localId}`);
    }
    return cleanSerializedMessage(serializedMessage);
}

export function* deserializeMessageSaga(
    serializedMessage: SerializedMessage,
    spaceDek?: AesGcmCryptoKey
): SagaIterator<Message> {
    const { id: localId, conversationId } = serializedMessage;

    let spaceDek_: AesGcmCryptoKey;
    if (spaceDek) {
        spaceDek_ = spaceDek;
    } else {
        const conversation: Conversation | undefined = yield select(selectConversationById(conversationId));
        if (!conversation) {
            throw new Error(
                `deserializeMessageSaga ${localId}: cannot get space dek: cannot find parent conversation ${conversationId}`
            );
        }
        const { spaceId } = conversation;

        const space: Space | undefined = yield select(selectSpaceById(spaceId));
        if (!space) {
            throw new Error(
                `deserializeMessageSaga ${localId}: cannot get space dek: cannot find parent space ${spaceId}`
            );
        }
        spaceDek_ = yield call(getSpaceDek, space);
    }

    console.log(`deserializeMessageSaga ${localId}: deserializing message`);
    const deserializedMessage: Message | null = yield call(deserializeMessage, serializedMessage, spaceDek_);
    console.log(`deserializeMessageSaga ${localId}: got deserialized message result`, deserializedMessage);
    if (!deserializedMessage) {
        throw new Error(`deserializeMessageSaga ${localId}: cannot deserialize message ${localId}`);
    }
    return cleanMessage(deserializedMessage);
}

/*** loggers ***/

export function* logPushMessageSuccess({ payload }: { payload: PushMessageSuccess }): SagaIterator<any> {
    console.log('Saga triggered: logPushMessageSuccess', payload);
    console.log('push message success', payload);
}

export function* logPushMessageFailure({ payload }: { payload: PushMessageRequest }): SagaIterator<any> {
    console.log('Saga triggered: logPushMessageFailure', payload);
    console.error('push message failure', payload);
}

export function* logPushMessageNoop({ payload }: { payload: PushMessageRequest }): SagaIterator<any> {
    console.log('Saga triggered: logPushMessageNoop', payload);
    console.log('push message noop', payload);
}

export function* logPullMessageFailure({ payload: remoteMessage }: { payload: RemoteMessage }): SagaIterator<any> {
    console.log('Saga triggered: logPullMessageFailure', remoteMessage);
    const { id } = remoteMessage;
    console.error(`get message ${id} failure`);
}

/*** sync: local -> remote ***/

/**
 * Resolves the server ID a reply needs before it can upload. If the ID is missing, an eligible
 * parent gets an upload request and the reply waits briefly for the result.
 *
 * If the ID is still missing, registers the reply for a later mapping event. Returns undefined
 * when there was no terminal failure, or throws ClientError when the parent reports one.
 */
function* getParentMessageRemoteId(
    parentId: MessageId,
    childId: MessageId,
    priority: Priority,
    waitingUploads: WaitingMessageUploads
): SagaIterator<RemoteId | undefined> {
    const mapped: RemoteId | undefined = yield select(selectRemoteIdFromLocal('message', parentId));
    if (mapped) {
        return mapped;
    }

    const dbApi: DbApi = yield getContext('dbApi');
    const row: SerializedMessage | undefined = yield call([dbApi, dbApi.getMessageById], parentId);
    const parent: Message | undefined = yield select(selectMessageById(parentId));

    let failed = false;
    // A Redux-only prompt may still be collecting attachments for its first upload.
    if (row?.dirty && !row.deleted && parent && !parent.placeholder) {
        // Subscribe before requesting the retry so a fast parent failure is still captured.
        const failures = yield actionChannel(
            (action: unknown) => pushMessageFailure.match(action) && action.payload.id === parentId
        );
        try {
            yield put(pushMessageRequest({ id: parentId, priority, retryIfIdle: true }));
            const { remoteId, failure } = yield race({
                remoteId: call(waitForMapping, 'message', parentId),
                failure: take(failures),
                timeout: delay(PARENT_MESSAGE_MAPPING_TIMEOUT_MS),
            });
            if (remoteId) {
                return remoteId;
            }
            failed = Boolean(failure);
        } finally {
            failures.close();
        }
    }

    // A mapping may have arrived while reading IndexedDB or as the wait ended.
    const latest: RemoteId | undefined = yield select(selectRemoteIdFromLocal('message', parentId));
    if (latest) {
        return latest;
    }
    // Let the parent mapping wake this reply later instead of repeatedly polling for the ID.
    const children = waitingUploads.get(parentId) ?? new Set<MessageId>();
    children.add(childId);
    waitingUploads.set(parentId, children);
    if (failed) {
        throw new ClientError('The parent message could not be uploaded');
    }
}

/**
 * Removes the waiting list for a newly learned parent ID and requeues its replies in the background.
 * A reply must still exist in Redux and be ready to upload when the mapping arrives.
 */
export function* resumeUploadsWaitingForParent(
    waitingUploads: WaitingMessageUploads,
    { payload }: ReturnType<typeof addIdMapEntry>
): SagaIterator {
    if (payload.type !== 'message') {
        return;
    }
    const children = waitingUploads.get(payload.localId);
    waitingUploads.delete(payload.localId);
    for (const id of children ?? []) {
        const child: Message | undefined = yield select(selectMessageById(id));
        if (child && !child.placeholder) {
            yield put(pushMessageRequest({ id, priority: 'background' }));
        }
    }
}

/**
 * Removes deleted replies from their parents' waiting lists. When all messages are cleared,
 * drops the entire in-memory index.
 */
export function forgetWaitingMessageUploads(
    waitingUploads: WaitingMessageUploads,
    action: ReturnType<typeof deleteMessage> | ReturnType<typeof deleteAllMessages>
): void {
    if (deleteAllMessages.match(action)) {
        waitingUploads.clear();
        return;
    }
    for (const [parentId, children] of waitingUploads) {
        children.delete(action.payload);
        if (!children.size) {
            waitingUploads.delete(parentId);
        }
    }
}

function* httpPostMessage(
    serializedMessage: SerializedMessage,
    priority: Priority,
    remoteConversationId: RemoteId,
    remoteParentId?: RemoteId
): SagaIterator<IdMapEntry> {
    console.log('Saga triggered: httpPostMessage', serializedMessage);
    const type: ResourceType = 'message';
    const { id: localId, conversationId: localConversationId } = serializedMessage;
    const messageToApi = convertNewMessageToApi(serializedMessage, remoteConversationId, remoteParentId);
    const record: RecoveryRecord | undefined = yield call(getGenerationRecovery, localConversationId);
    if (record?.message.id === localId && record.checkpoint.phase === 'completed') {
        // The message POST deletes replay buffers, so its generated images must be stored first.
        for (const attachment of record.message.attachments ?? []) {
            if (!isGeneratedImageAttachment(attachment)) {
                continue;
            }
            const remoteAttachmentId: RemoteId | undefined = yield select(
                selectRemoteIdFromLocal('attachment', attachment.id)
            );
            if (!remoteAttachmentId) {
                yield put(pushAttachmentRequest({ id: attachment.id }));
                yield call(waitForMapping, 'attachment', attachment.id);
            }
        }
        messageToApi.GenerationJobs = [...(record.checkpoint.previousJobs ?? []), record.checkpoint].map((job) => ({
            JobID: job.jobId,
            Token: job.token,
        }));
    }
    const lumoApi: LumoApi = yield getContext('lumoApi');
    const remoteId = yield call([lumoApi, lumoApi.postMessage], messageToApi, priority);
    if (record?.message.id === localId && record.checkpoint.phase === 'completed') {
        yield call(removeGenerationRecovery, localConversationId, record.checkpoint.jobId);
    }
    const entry = { type, localId, remoteId };
    yield put(addIdMapEntry({ ...entry, saveToIdb: true }));
    return entry;
}

export function* pushMessage(
    { payload }: { payload: PushMessageRequest },
    waitingUploads: WaitingMessageUploads = new Map()
): SagaIterator<any> {
    console.log('Saga triggered: pushMessage', payload);
    const type: ResourceType = 'message';
    const { id: localId } = payload;
    const priority = payload.priority || 'urgent';

    // A generation can finish after navigation to another chat. Persistence belongs
    // to this message's conversation, not the mode of the currently displayed chat.
    const pendingMessage: Message | undefined = yield select(selectMessageById(localId));
    const conversation: Conversation | undefined = pendingMessage
        ? yield select(selectConversationById(pendingMessage.conversationId))
        : undefined;
    if (conversation?.ghost) {
        console.log('pushMessage: Ghost conversation, skipping persistence');
        yield put(pushMessageSuccess(payload));
        return;
    }

    let message: Message | undefined;

    try {
        const dbApi: DbApi = yield getContext('dbApi');
        const idbMessage: SerializedMessage | undefined = yield call([dbApi, dbApi.getMessageById], localId);

        // Deletion case — must run before the Redux lookup so tombstones cleared on
        // reload (e.g. space cascade soft-delete) do not require a hydrated message.
        if (idbMessage) {
            // If there is an object in IDB and it has deleted+dirty flags, we push the deletion and exit
            const { deleted, dirty } = idbMessage;
            if (deleted) {
                if (dirty) {
                    // DELETE
                    {
                    } // noop: we don't delete messages remotely, only their containing conv/space
                    // Clear the dirty flag in IDB, marking the deletion was synced
                    const updated: boolean = yield call(clearDirtyIfUnchanged, idbMessage);
                    // Delete from redux, and if it was done before, it's a noop
                    yield put(deleteMessage(localId));
                    if (updated) {
                        yield put(pushMessageSuccess(payload));
                    } else {
                        yield put(pushMessageNeedsRetry(payload));
                    }
                    return;
                } else {
                    // deletion was already synced, noop
                    yield put(pushMessageNoop(payload));
                    return;
                }
            }
        }

        message = yield select(selectMessageById(localId));
        if (!message) {
            throw new Error(`cannot find ${type} ${localId} in Redux`);
        }

        if (message.placeholder) {
            console.log('pushMessage: message has a placeholder flag, not pushing now, will retry later');
            yield put(pushMessageNeedsRetry(payload));
            return;
        }

        const serializedMessage: SerializedMessage = yield call(serializeMessageSaga, message);

        const remoteId = yield select((s: LumoState) => s.idmap.local2remote[type][localId]);
        if (remoteId) {
            // Existing messages are immutable on the server. Keep local-only updates without reopening the queue.
            try {
                yield call([dbApi, dbApi.updateMessage], serializedMessage, { dirty: false });
            } catch (e) {
                yield call(reportLocalSaveFailure, 'pushMessage', e);
            }
            yield put(pushMessageNoop(payload));
            return;
        }

        // Keep a local copy pending sync before waiting for any server IDs.
        const savedLocally: boolean = yield call(saveDirtyMessage, serializedMessage);
        const remoteConversationId: RemoteId = yield call(waitForMapping, 'conversation', message.conversationId);
        const remoteParentId: RemoteId | undefined = message.parentId
            ? yield call(getParentMessageRemoteId, message.parentId, localId, priority, waitingUploads)
            : undefined;
        if (message.parentId && !remoteParentId) {
            // The mapping watcher requeues the reply when we learn the parent's server ID.
            return;
        }
        // It can only be POST, we don't edit messages for now.
        const entry = yield call(callWithRetry, httpPostMessage, [
            serializedMessage,
            priority,
            remoteConversationId,
            remoteParentId,
        ]);

        // Clear the dirty flag unless it changed in the meantime
        const updated = !savedLocally || (yield call(clearDirtyIfUnchanged, serializedMessage));
        if (!updated) {
            throw new Error(
                'POST message was successful, but clearing the dirty flag failed due to message having changed since posting'
            );
        }
        yield put(pushMessageSuccess({ ...payload, entry }));
    } catch (e) {
        // Retry unless it's a 4xx client error (in which case we expect retrying to fail again).
        // Special case: if 409, we try to re-fetch data to resolve the missing pieces (in this case a local-to-remote
        // id mapping).
        console.error(e);
        if (isConflictClientError(e)) {
            // 409 Conflict. We end up here because the server has a remote id for this resource (so it is rejecting our
            // POST request) but locally we don't actually know what is that remote id. Indeed, we only ever POST when
            // we don't have a local-to-remote id mapping.
            // To solve this, we ask for the conversation object, containing the message listing, in the hope that the
            // problematic message will be in the list (which is likely).
            // And in that list, it will contain both the remote id and the local id (aka tag). Recording the
            // local-to-remote id mapping will stop this message from being POSTed again because, as we said above, we
            // only POST resources having no id mapping.
            // Recording that id mapping is done as part of the normal flow of processing the pullConversation response.
            const conversationId = message?.conversationId;
            if (conversationId) {
                yield put(pullConversationRequest({ id: conversationId }));
            }
            yield put(pushMessageNeedsRetry(payload));
        } else if (isLimitReachedError(e)) {
            yield put(
                addResourceLimitError({
                    resource: 'messages',
                    limit: MAX_MESSAGES_PER_CONVERSATION,
                    conversationId: message?.conversationId,
                    serverMessage: e.serverMessage,
                    code: e.code,
                })
            );
            yield put(pushMessageFailure({ ...payload, error: `${e}` }));
        } else if (isClientError(e)) {
            yield put(pushMessageFailure({ ...payload, error: `${e}` }));
        } else {
            yield put(pushMessageNeedsRetry(payload));
        }
    }
}

export function* retryPushMessage({ payload }: { payload: PushMessageRequest }): SagaIterator<any> {
    console.log('Saga triggered: retryPushMessage', payload);
    yield delay(RETRY_PUSH_EVERY_MS);
    yield put(pushMessageRequest({ ...payload, priority: 'background', retryIfIdle: true }));
}

/*** sync: remote -> local ***/

export function* refreshMessageFromRemote(
    { payload: remoteMessage }: { payload: RemoteMessage },
    snapshotSpaceId?: SpaceId
): SagaIterator<Message | undefined> {
    console.log('Saga triggered: refreshMessageFromRemote', remoteMessage);
    const type = 'message';
    const dbApi: DbApi = yield getContext('dbApi');
    const { id: localId, conversationId: localConversationId, remoteId } = remoteMessage;

    const mapping = addIdMapEntry({ type, localId, remoteId, saveToIdb: true });
    if (!snapshotSpaceId) {
        yield put(mapping);
    }

    // Background sync can receive a message before its parents. A snapshot starts from existing parents and
    // must fail if they disappear during the fetch, since they may never be added again.
    const localConversation: Conversation | undefined = snapshotSpaceId
        ? yield select(selectConversationById(localConversationId))
        : yield call(waitForConversation, localConversationId);
    if (!localConversation || (snapshotSpaceId && localConversation.spaceId !== snapshotSpaceId)) {
        throw new Error('Conversation is unavailable locally');
    }
    const localSpace: Space | undefined = snapshotSpaceId
        ? yield select(selectSpaceById(snapshotSpaceId))
        : yield call(waitForSpace, localConversation.spaceId);
    if (!localSpace) {
        throw new Error('Conversation space is unavailable locally');
    }
    const spaceDek: AesGcmCryptoKey = yield call(getSpaceDek, localSpace);
    const deserializedRemoteMessage: Message | null = yield call(deserializeMessage, remoteMessage, spaceDek);
    if (!deserializedRemoteMessage) {
        console.error(`refreshMessageFromRemote: cannot deserialize message ${localId} from remote`);
        if (!snapshotSpaceId) {
            yield put(messageDecryptionFailed(remoteMessage));
        }
        return;
    }
    const cleanRemote = cleanMessage(deserializedRemoteMessage);
    const localMessage: Message | undefined = yield select(selectMessageById(localId));
    if (localMessage) {
        const cleanLocal = cleanMessage(localMessage);
        if (localMessage.placeholder) {
            console.log('refreshMessageFromRemote: Redux message is placeholder, noop');
            return;
        }
        if (!snapshotSpaceId && isEqual(cleanRemote, cleanLocal)) {
            console.log('refreshMessageFromRemote: received message is the same as the one in Redux, noop');
            return;
        }
    }

    // Compare with object in IDB
    const idbMessage: SerializedMessage | undefined = yield call([dbApi, dbApi.getMessageById], localId);
    if (snapshotSpaceId) {
        if (idbMessage?.deleted) {
            throw new Error('Conversation message was deleted locally');
        }
        // An edit or a local decrypt may have completed while we fetched and read the database.
        const latest: Message | undefined = yield select(selectMessageById(localId));
        if (latest?.placeholder) {
            return;
        }
        if (latest && !isEmptyMessagePriv(latest)) {
            return latest;
        }
        if (idbMessage?.dirty) {
            throw new Error('Conversation message has pending local changes');
        }
    }
    if (idbMessage) {
        if (!snapshotSpaceId && idbMessage.dirty) {
            console.log(
                `message ${localId}: idb object is dirty, but we received a remote object: clearing dirty flag`
            );
            yield call([dbApi, dbApi.updateMessage], idbMessage, { dirty: false }); // IDB
        }
        if (idbMessage.encrypted && !remoteMessage.encrypted) {
            console.log(`message ${localId}: remote object is shallow while IDB object is filled, noop`);
            return;
        }
        const cleanSerializedRemote = cleanSerializedMessage(remoteMessage);
        const cleanSerializedLocal = cleanSerializedMessage(idbMessage);
        if (!snapshotSpaceId && isEqual(cleanSerializedRemote, cleanSerializedLocal)) {
            console.log('refreshMessageFromRemote: received message is the same as the one in IDB, noop');
            return;
        }
    }

    // Fetch shallow attachments if they exist
    const attachments = cleanRemote.attachments ?? [];
    for (const shallowAttachment of attachments) {
        const { id, spaceId } = shallowAttachment;
        if (spaceId) {
            const request: PullAttachmentRequest = { id, spaceId };
            yield fork(considerRequestingFullAttachment, { payload: request });
        } else {
            console.log('refreshShallowAttachmentFromRemote: attachment has no space id, cannot pull full attachment');
        }
    }

    if (snapshotSpaceId) {
        const parent: Conversation | undefined = yield select(selectConversationById(localConversationId));
        if (parent?.spaceId !== snapshotSpaceId || !(yield select(selectSpaceById(snapshotSpaceId)))) {
            throw new Error('Conversation is unavailable locally');
        }
        yield put(mapping);
    }

    // Update locally
    yield put(addMessage(cleanRemote)); // Redux
    yield call([dbApi, dbApi.updateMessage], remoteMessage, { dirty: false }); // IDB
    return cleanRemote;
}

export function* pullMessage({ payload: shallowRemoteMessage }: { payload: RemoteMessage }): SagaIterator<void> {
    console.log('Saga triggered: getMessage', shallowRemoteMessage);
    try {
        const lumoApi: LumoApi = yield getContext('lumoApi');
        const {
            conversationId: localConversationId,
            id: localId,
            parentId: localParentId,
            remoteConversationId,
            remoteId,
        } = shallowRemoteMessage;
        const fullRemoteMessage: RemoteMessage | null = yield call(
            [lumoApi, lumoApi.getMessage],
            remoteId,
            localConversationId,
            localParentId,
            remoteConversationId
        );
        if (!fullRemoteMessage) {
            console.log(`Message ${localId} has been deleted remotely, noop`);
            return;
        }
        yield put(pullMessageSuccess(fullRemoteMessage));
    } catch (e) {
        console.error('Error pulling message:', e);
        yield put(pullMessageFailure(shallowRemoteMessage));
    }
}

export function* processPullMessageResult({ payload: remoteMessage }: { payload: RemoteMessage }): SagaIterator<any> {
    console.log('Saga triggered: processGetMessage', remoteMessage);
    console.log('get message success' /* , payload */);
    if (remoteMessage.deleted) {
        // Messages are deleted with the space that contains it using a cascade deletion
        // No need to delete it here
    } else {
        yield put(locallyRefreshMessageFromRemoteRequest(remoteMessage));
        if (!remoteMessage.encrypted) {
            yield fork(considerRequestingFullMessage, { payload: remoteMessage });
        }
    }
}
