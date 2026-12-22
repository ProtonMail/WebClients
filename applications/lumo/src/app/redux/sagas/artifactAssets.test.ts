import type { UnknownAction } from '@reduxjs/toolkit';
import { runSaga } from 'redux-saga';

import { CREATIONS_LIST_PAGE_SIZE } from '../../features/creations/creationsPagination';
import { LocalFlagsDb } from '../../indexedDb/localFlagsDb';
import { convertAssetFromApi } from '../../remote/conversion';
import type { NewAssetToApi } from '../../remote/types';
import { attachmentDataCache } from '../../services/attachmentDataCache';
import type { SyncArtifactAssetRequest } from '../slices/artifactAssetSync';
import { addAttachment, locallyDeleteAttachmentFromLocalRequest } from '../slices/core/attachments';
import {
    pushConversationRequest,
    pushConversationSuccess,
    setConversationArtifactAsset,
} from '../slices/core/conversations';
import { addIdMapEntry } from '../slices/core/idmap';
import type { LumoState } from '../store';
import { hasPendingArtifactSync } from './artifactAssetSyncState';
import { reconcileGeneratedUploads, syncArtifactAssetSerialized } from './artifactAssets';
import { ConflictClientError } from './sagaErrors';

vi.mock('../../components/Conversation/artifact/buildArtifactAssetFile', () => {
    return {
        artifactTypeSupportsAssetSync: () => {
            return true;
        },
        buildArtifactAssetFile: async ({ content }: { content: string }) => {
            return { data: content, fileName: 'snippet.js', mimeType: 'text/javascript' };
        },
        preparedFileToBytes: (data: string) => {
            return new TextEncoder().encode(data);
        },
    };
});

const conversationId = 'conv-1';
const artifactId = 'artifact-1';
const previousAttachmentId = 'attachment-p0';

const createRequest = (messageId: string): SyncArtifactAssetRequest => {
    return {
        conversationId,
        artifactId,
        messageId,
        positionInMessage: 0,
        title: 'Snippet',
        type: 'code',
        content: `console.log('${messageId}');`,
        language: 'javascript',
    };
};

let nextUser = 0;
const createHarness = (user = `artifact-user-${++nextUser}`) => {
    const completions: (() => void)[] = [];
    const postAttachment = vi.fn((asset: NewAssetToApi, _priority: string, _signal: AbortSignal) => {
        return new Promise<string>((resolve) => {
            completions.push(() => resolve(`remote-${asset.AssetTag}`));
        });
    });
    const listGeneratedAssets = vi.fn();
    const updateAttachment = vi.fn().mockResolvedValue(undefined);
    const getSpace = vi.fn().mockResolvedValue({ assets: [] });
    const getAttachment = vi.fn();
    const deleteAttachment = vi.fn().mockResolvedValue('deleted');
    const context = {
        lumoApi: { postAttachment, getSpace, getAttachment, deleteAttachment, listGeneratedAssets },
        dbApi: { updateAttachment, localFlags: new LocalFlagsDb(user) },
    };
    const dispatched: UnknownAction[] = [];
    const state = {
        idmap: {
            local2remote: {
                attachment: { [previousAttachmentId]: 'remote-previous' },
                space: { 'space-1': 'remote-space-1' },
            },
        },
        attachments: { [previousAttachmentId]: { id: previousAttachmentId, spaceId: 'space-1' } },
        spaces: { 'space-1': { id: 'space-1', spaceKey: new Uint8Array(32).toBase64() } },
        conversations: {
            [conversationId]: {
                id: conversationId,
                spaceId: 'space-1',
                artifactAssets: {
                    [artifactId]: { attachmentId: previousAttachmentId, syncedMessageId: 'msg-0' },
                },
            },
        },
    } as unknown as LumoState;

    const dispatch = (action: UnknownAction) => {
        dispatched.push(action);
        if (addAttachment.match(action)) {
            state.attachments[action.payload.id] = action.payload;
        }
        if (addIdMapEntry.match(action)) {
            const { type, localId, remoteId } = action.payload;
            state.idmap.local2remote[type][localId] = remoteId;
        }
        if (setConversationArtifactAsset.match(action)) {
            const { artifactId: id, pointer } = action.payload;
            const conversation = state.conversations[conversationId];
            conversation.artifactAssets = { ...conversation.artifactAssets, [id]: pointer };
        }
    };

    const run = (request: SyncArtifactAssetRequest) => {
        return runSaga({ context, dispatch, getState: () => state }, syncArtifactAssetSerialized, {
            payload: request,
        }).toPromise();
    };

    const acknowledge = (savedArtifactIds: string[]) => {
        return runSaga(
            { context, dispatch, getState: () => state },
            reconcileGeneratedUploads,
            pushConversationSuccess({ id: conversationId, savedArtifactIds })
        ).toPromise();
    };

    const uploadedIds = () => {
        return postAttachment.mock.calls.map(([asset]) => asset.AssetTag);
    };

    const deletedIds = () => {
        return dispatched.filter(locallyDeleteAttachmentFromLocalRequest.match).map((action) => action.payload);
    };

    const waitForUploads = (count: number) => vi.waitFor(() => expect(postAttachment).toHaveBeenCalledTimes(count));
    const succeed = (index: number) => completions[index]();

    return { state, run, acknowledge, uploadedIds, deletedIds, dispatched, waitForUploads, succeed, ...context };
};

describe('syncArtifactAssetSerialized', () => {
    it('uploads a version once when the same request arrives during its upload', async () => {
        const harness = createHarness();
        const first = harness.run(createRequest('msg-1'));
        await harness.waitForUploads(1);
        const second = harness.run(createRequest('msg-1'));

        expect(harness.uploadedIds()).toHaveLength(1);
        harness.succeed(0);
        await Promise.all([first, second]);

        expect(harness.uploadedIds()).toHaveLength(1);
        expect(harness.deletedIds()).toEqual([]);
        await harness.acknowledge([previousAttachmentId]);
        expect(harness.deletedIds()).toEqual([]);
        await harness.acknowledge(harness.uploadedIds());
        expect(harness.deletedIds()).toEqual([previousAttachmentId]);
        expect(harness.state.conversations[conversationId].artifactAssets?.[artifactId]).toEqual({
            attachmentId: harness.uploadedIds()[0],
            syncedMessageId: 'msg-1',
        });
    });

    it('syncs a newer version after the running upload and replaces the right attachment', async () => {
        const harness = createHarness();
        const first = harness.run(createRequest('msg-1'));
        await harness.waitForUploads(1);
        const second = harness.run(createRequest('msg-2'));

        expect(harness.uploadedIds()).toHaveLength(1);
        harness.succeed(0);
        await harness.waitForUploads(2);

        expect(harness.uploadedIds()).toHaveLength(2);
        harness.succeed(1);
        await Promise.all([first, second]);

        const [v1AttachmentId, v2AttachmentId] = harness.uploadedIds();
        expect(harness.uploadedIds()).toHaveLength(2);
        expect(v2AttachmentId).not.toBe(v1AttachmentId);
        expect(harness.deletedIds()).toEqual([]);
        await harness.acknowledge([v2AttachmentId]);
        expect(harness.deletedIds().sort()).toEqual([previousAttachmentId, v1AttachmentId].sort());
        expect(harness.state.conversations[conversationId].artifactAssets?.[artifactId]).toEqual({
            attachmentId: v2AttachmentId,
            syncedMessageId: 'msg-2',
        });
    });

    it('runs the newest queued version after a stalled upload times out and retires a late upload after acknowledgement', async () => {
        const harness = createHarness();
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        try {
            const first = harness.run(createRequest('msg-1'));
            await harness.waitForUploads(1);
            await harness.run(createRequest('msg-2'));
            await harness.run(createRequest('msg-3'));

            await vi.advanceTimersByTimeAsync(30_000);
            await harness.waitForUploads(2);
            expect(harness.lumoApi.postAttachment.mock.calls[0][2].aborted).toBe(true);
            expect(harness.deletedIds()).toEqual([]);
            harness.succeed(1);
            await first;
            harness.succeed(0);
            await vi.advanceTimersByTimeAsync(0);

            expect(hasPendingArtifactSync(conversationId)).toBe(false);
            expect(harness.uploadedIds()).toHaveLength(2);
            const [orphan, replacement] = harness.uploadedIds();
            harness.lumoApi.listGeneratedAssets.mockResolvedValue([]);
            harness.lumoApi.getSpace.mockResolvedValueOnce({ assets: [] }).mockResolvedValue({
                assets: [{ id: orphan, remoteId: 'remote-orphan' }],
            });
            expect(harness.deletedIds()).toEqual([]);
            expect(harness.lumoApi.deleteAttachment).not.toHaveBeenCalled();
            const cleanup = harness.acknowledge([replacement]);
            await vi.waitFor(() => expect(harness.lumoApi.listGeneratedAssets).toHaveBeenCalledTimes(1));
            expect(harness.lumoApi.deleteAttachment).not.toHaveBeenCalled();
            await vi.advanceTimersByTimeAsync(5000);
            await cleanup;
            expect(harness.lumoApi.deleteAttachment).toHaveBeenCalledWith('remote-orphan', 'background');
            expect(harness.deletedIds()).toEqual([previousAttachmentId]);
            expect(harness.state.conversations[conversationId].artifactAssets?.[artifactId]).toEqual({
                attachmentId: harness.uploadedIds()[1],
                syncedMessageId: 'msg-3',
            });
        } finally {
            vi.useRealTimers();
        }
    });

    it('releases the creation after failed retries and recovers the uploaded file after restart', async () => {
        const user = 'restart-user';
        const started = Math.floor(Date.now() / 1000);
        const harness = createHarness(user);
        const attemptTimes = [started - 3600, started - 2700, started - 1800, started - 900];
        const clock = vi.spyOn(Date, 'now');
        try {
            for (const attempt of attemptTimes) {
                clock.mockReturnValue(attempt * 1000);
                await harness.dbApi.localFlags.reserveGeneratedUpload(
                    conversationId,
                    'msg-1',
                    0,
                    previousAttachmentId,
                    'upload-reservation'
                );
            }
        } finally {
            clock.mockRestore();
        }
        harness.lumoApi.postAttachment.mockRejectedValue(new Error('response lost'));
        await harness.run(createRequest('msg-1'));
        const [id] = harness.uploadedIds();
        expect(id).toEqual(expect.any(String));
        expect(harness.uploadedIds()).toEqual([id, id, id]);
        expect(hasPendingArtifactSync(conversationId)).toBe(false);
        expect(harness.dbApi.updateAttachment).not.toHaveBeenCalled();
        expect(harness.deletedIds()).toEqual([]);
        expect(harness.dispatched.some(pushConversationRequest.match)).toBe(false);
        expect(harness.state.conversations[conversationId].artifactAssets?.[artifactId]).toEqual({
            attachmentId: previousAttachmentId,
            syncedMessageId: 'msg-0',
        });

        const originalPost = harness.lumoApi.postAttachment.mock.calls[0][0];
        const recover = (remoteId: string) =>
            convertAssetFromApi({ ...originalPost, ID: remoteId, CreateTime: new Date().toISOString() }, 'space-1');
        const retry = { ...createRequest('msg-1'), content: 'regenerated on restart' };

        const inSpace = createHarness(user);
        inSpace.lumoApi.postAttachment.mockRejectedValue(new ConflictClientError('already uploaded'));
        inSpace.lumoApi.getSpace.mockResolvedValue({ assets: [{ id, remoteId: 'existing-id' }] });
        inSpace.lumoApi.getAttachment.mockResolvedValue(recover('existing-id'));
        await inSpace.run(retry);
        expect(inSpace.uploadedIds()).toEqual([id]);
        expect(inSpace.lumoApi.listGeneratedAssets).not.toHaveBeenCalled();
        expect(inSpace.deletedIds()).toEqual([]);

        attachmentDataCache.delete(id);
        const restarted = createHarness(user);
        restarted.lumoApi.postAttachment.mockRejectedValue(new ConflictClientError('already uploaded'));
        const remoteCreated = attemptTimes[1];
        const page = Array.from({ length: CREATIONS_LIST_PAGE_SIZE }, (_, index) => ({
            AssetTag: 'unrelated-' + index,
            SpaceID: 'remote-space-1',
            CreateTime: new Date((remoteCreated - index) * 1000).toISOString(),
        }));
        restarted.lumoApi.listGeneratedAssets.mockImplementation(({ createTimeSince, createTimeUntil }) => {
            if (createTimeSince > remoteCreated || createTimeUntil < remoteCreated - CREATIONS_LIST_PAGE_SIZE) {
                return Promise.resolve([]);
            }
            if (createTimeUntil >= remoteCreated) {
                return Promise.resolve(page);
            }
            return Promise.resolve([
                { AssetTag: id, SpaceID: 'other-space', ID: 'wrong-space' },
                { AssetTag: id, SpaceID: 'remote-space-1', ID: 'recovered-remote-id' },
            ]);
        });
        restarted.lumoApi.getAttachment.mockResolvedValue(recover('recovered-remote-id'));
        await restarted.run(retry);
        expect(restarted.lumoApi.getAttachment).toHaveBeenCalledWith('recovered-remote-id', 'space-1');
        expect(new TextDecoder().decode(attachmentDataCache.getData(id))).toBe(createRequest('msg-1').content);

        expect(new Set(restarted.uploadedIds())).toEqual(new Set([id]));
        expect(restarted.lumoApi.getSpace).toHaveBeenCalledWith('remote-space-1');
        expect(restarted.dispatched).toContainEqual(
            addIdMapEntry({ type: 'attachment', localId: id, remoteId: 'recovered-remote-id', saveToIdb: true })
        );
        expect(restarted.dbApi.updateAttachment).toHaveBeenCalledTimes(1);
        expect(restarted.dbApi.updateAttachment).toHaveBeenCalledWith(expect.objectContaining({ id }), {
            dirty: false,
        });
        expect(restarted.state.conversations[conversationId].artifactAssets?.[artifactId]).toEqual({
            attachmentId: id,
            syncedMessageId: 'msg-1',
        });
        expect(restarted.deletedIds()).toEqual([]);
        await restarted.acknowledge([id]);
        expect(restarted.deletedIds()).toEqual([previousAttachmentId]);
    });
});
