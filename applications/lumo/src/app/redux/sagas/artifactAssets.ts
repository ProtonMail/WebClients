import type { SagaIterator } from 'redux-saga';
import { call, delay, getContext, put, race, select } from 'redux-saga/effects';

import {
    artifactTypeSupportsAssetSync,
    buildArtifactAssetFile,
    preparedFileToBytes,
} from '../../components/Conversation/artifact/buildArtifactAssetFile';
import type { ParsedArtifact } from '../../components/Conversation/artifact/parseArtifacts';
import type { DbApi } from '../../indexedDb/db';
import type { GeneratedUpload } from '../../indexedDb/localFlagsDb';
import type { LumoApi } from '../../remote/api';
import type { Attachment, Conversation } from '../../types';
import { selectConversationById, selectRemoteIdFromLocal } from '../selectors';
import type { SyncArtifactAssetRequest } from '../slices/artifactAssetSync';
import {
    addAttachment,
    locallyDeleteAttachmentFromLocalRequest,
    locallyDeleteAttachmentFromRemoteRequest,
    newAttachmentId,
} from '../slices/core/attachments';
import {
    pushConversationRequest,
    type pushConversationSuccess,
    setConversationArtifactAsset,
} from '../slices/core/conversations';
import { getArtifactSyncKey, pendingArtifactSyncKeys, syncingArtifactKeys } from './artifactAssetSyncState';
import { findGeneratedFile, uploadGeneratedFile } from './attachments';

const UPLOAD_TIMEOUT_MS = 30_000;

function* syncArtifactAsset({ payload }: { payload: SyncArtifactAssetRequest }): SagaIterator<void> {
    const { conversationId, artifactId, messageId, title, type, content, language } = payload;

    if (!artifactTypeSupportsAssetSync(type)) {
        return;
    }

    const conversation: Conversation | undefined = yield select(selectConversationById(conversationId));
    if (!conversation?.spaceId) {
        return;
    }

    const existingPointer = conversation.artifactAssets?.[artifactId];
    if (existingPointer?.syncedMessageId === messageId) {
        return;
    }

    const parsed: ParsedArtifact = {
        id: artifactId,
        type,
        title,
        content,
        language,
    };

    let prepared;
    try {
        prepared = yield call(buildArtifactAssetFile, parsed);
    } catch (error) {
        console.error('syncArtifactAsset: failed to build file', { conversationId, artifactId, error });
        return;
    }

    const bytes = preparedFileToBytes(prepared.data);
    const dbApi: DbApi = yield getContext('dbApi');
    const upload: GeneratedUpload = yield call(
        dbApi.localFlags.reserveGeneratedUpload,
        conversationId,
        messageId,
        payload.positionInMessage,
        existingPointer?.attachmentId,
        newAttachmentId(),
        payload.earlierVersions
    );
    const attachmentId = upload.id;

    const attachment: Attachment = {
        id: attachmentId,
        spaceId: conversation.spaceId,
        filename: prepared.fileName,
        mimeType: prepared.mimeType,
        uploadedAt: new Date().toISOString(),
        rawBytes: bytes.length,
        role: 'assistant',
        generatedArtifactAsset: {
            conversationId,
            artifactId,
            artifactType: type,
            artifactTitle: title,
        },
    };

    const uploaded: Attachment | undefined = yield call(uploadGeneratedFile, { ...attachment, data: bytes }, upload);
    if (!uploaded) {
        return;
    }

    yield put(addAttachment(uploaded));
    yield put(
        setConversationArtifactAsset({
            id: conversationId,
            artifactId,
            pointer: { attachmentId, syncedMessageId: messageId },
        })
    );
    yield put(pushConversationRequest({ id: conversationId }));
}

function references(conversation: Conversation, id: string) {
    return Object.values(conversation.artifactAssets ?? {}).some(({ attachmentId }) => attachmentId === id);
}

function* retireSupersededUploads(
    conversation: Conversation,
    savedId: string,
    candidates: Set<string>,
    uploads: Map<string, GeneratedUpload>
): SagaIterator<void> {
    const api: LumoApi = yield getContext('lumoApi');
    const spaceId: string | undefined = yield select(selectRemoteIdFromLocal('space', conversation.spaceId));
    if (!spaceId) {
        return;
    }
    for (const wait of [0, 5000, 30000]) {
        if (!candidates.size) {
            return;
        }
        if (wait) {
            yield delay(wait);
        }
        for (const candidate of candidates) {
            const orphan = uploads.get(candidate);
            if (!orphan) {
                candidates.delete(candidate);
                continue;
            }
            try {
                const remoteId: string | undefined = yield call(findGeneratedFile, candidate, spaceId, orphan);
                if (!remoteId) {
                    continue;
                }
                const live: Conversation | undefined = yield select(selectConversationById(conversation.id));
                if (!live || live.spaceId !== conversation.spaceId || !references(live, savedId)) {
                    return;
                }
                if (!references(live, candidate)) {
                    yield call([api, api.deleteAttachment], remoteId, 'background');
                    yield put(locallyDeleteAttachmentFromRemoteRequest(candidate));
                    candidates.delete(candidate);
                }
            } catch {
                console.warn('Could not retire a superseded generated file');
            }
        }
    }
}

export function* reconcileGeneratedUploads({
    payload: { id, savedArtifactIds },
}: ReturnType<typeof pushConversationSuccess>): SagaIterator<void> {
    if (!savedArtifactIds?.length) {
        return;
    }
    try {
        const dbApi: DbApi = yield getContext('dbApi');
        const rows: GeneratedUpload[] = yield call(dbApi.localFlags.generatedUploads, id);
        const uploads = new Map(rows.map((row) => [row.id, row]));
        for (const savedId of savedArtifactIds) {
            const saved = uploads.get(savedId);
            if (!saved?.previousId && !saved?.superseded?.length) {
                continue;
            }
            const conversation: Conversation | undefined = yield select(selectConversationById(id));
            if (!conversation?.spaceId || !references(conversation, savedId)) {
                continue;
            }
            const candidates = new Set<string>();
            const visited = new Set<string>(savedArtifactIds);
            let row: GeneratedUpload | undefined = saved;
            while (row) {
                for (const candidate of row.superseded ?? []) {
                    if (!visited.has(candidate) && !references(conversation, candidate)) {
                        candidates.add(candidate);
                    }
                }
                const previous: string | undefined = row.previousId;
                if (!previous || visited.has(previous) || references(conversation, previous)) {
                    break;
                }
                visited.add(previous);
                yield put(locallyDeleteAttachmentFromLocalRequest(previous));
                row = uploads.get(previous);
            }
            if (candidates.size) {
                yield call(retireSupersededUploads, conversation, savedId, candidates, uploads);
            }
            yield call(dbApi.localFlags.finishGeneratedCleanup, saved, [...candidates]);
        }
    } catch {
        console.warn('Could not reconcile generated file uploads');
    }
}

export function* clearGeneratedUploads({ payload }: { payload?: string }): SagaIterator<void> {
    const dbApi: DbApi = yield getContext('dbApi');
    try {
        yield call(dbApi.localFlags.clearGeneratedUploads, payload);
    } catch {
        console.warn('Could not clear local generated file IDs');
    }
}

const pendingArtifactSyncRequests = new Map<string, SyncArtifactAssetRequest>();

/**
 * Runs `syncArtifactAsset` one at a time per creation. The pointer that dedupes a version and names
 * the attachment to replace is only written once an upload finishes, so two overlapping runs would
 * both upload and both delete the same previous attachment, leaving one upload orphaned in Library.
 * A request arriving mid-upload waits; only the newest waiting one runs, against the updated pointer.
 */
export function* syncArtifactAssetSerialized({ payload }: { payload: SyncArtifactAssetRequest }): SagaIterator<void> {
    const key = getArtifactSyncKey(payload);
    if (syncingArtifactKeys.has(key)) {
        pendingArtifactSyncRequests.set(key, payload);
        pendingArtifactSyncKeys.add(key);
        return;
    }

    syncingArtifactKeys.add(key);
    try {
        let next: SyncArtifactAssetRequest | undefined = payload;
        const earlier: [string, number][] = [];
        while (next) {
            try {
                yield race({
                    sync: call(syncArtifactAsset, {
                        payload: { ...next, earlierVersions: [...(next.earlierVersions ?? []), ...earlier] },
                    }),
                    timeout: delay(UPLOAD_TIMEOUT_MS),
                });
            } catch (error) {
                console.error('syncArtifactAsset: failed', {
                    conversationId: next.conversationId,
                    artifactId: next.artifactId,
                    error,
                });
            }
            earlier.push([next.messageId, next.positionInMessage]);
            next = pendingArtifactSyncRequests.get(key);
            pendingArtifactSyncRequests.delete(key);
            pendingArtifactSyncKeys.delete(key);
        }
    } finally {
        syncingArtifactKeys.delete(key);
        pendingArtifactSyncRequests.delete(key);
        pendingArtifactSyncKeys.delete(key);
    }
}
