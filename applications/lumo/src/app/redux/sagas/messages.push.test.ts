import type { UnknownAction } from '@reduxjs/toolkit';
import { runSaga } from 'redux-saga';

import { generateSpaceKeyBase64 } from '../../crypto';
import type { DbApi } from '../../indexedDb/db';
import type { Message, SerializedMessage } from '../../types';
import { Role, SpaceType } from '../../types';
import idMapReducer, { addIdMapEntry } from '../slices/core/idmap';
import { deleteMessage, pushMessageNoop, pushMessageRequest, pushMessageSuccess } from '../slices/core/messages';
import type { LumoState } from '../store';
import { forgetWaitingMessageUploads, pushMessage, resumeUploadsWaitingForParent } from './messages';

const messageId = 'msg-tombstone';
const conversationId = 'conv-1';

const createDeletedDirtyTombstone = (): SerializedMessage =>
    ({
        id: messageId,
        conversationId,
        createdAt: '2026-01-01T00:00:00.000Z',
        role: 'user',
        deleted: true,
        dirty: true,
    }) as SerializedMessage;

const createState = (): LumoState =>
    ({
        messages: {},
        conversations: {},
        ghostChat: { isGhostChatMode: false },
    }) as LumoState;

const runPushMessage = async (idbMessage: SerializedMessage | undefined, state = createState()) => {
    const dispatched: UnknownAction[] = [];
    const dbApi = {
        getMessageById: vi.fn(async () => idbMessage),
        updateMessage: vi.fn(async (_message: SerializedMessage, { dirty }: { dirty: boolean }) => {
            if (idbMessage) {
                idbMessage.dirty = dirty;
            }
        }),
    } as unknown as DbApi;

    await runSaga(
        {
            context: { dbApi },
            dispatch: (action: UnknownAction) => {
                dispatched.push(action);
            },
            getState: () => state,
        },
        pushMessage,
        { payload: { id: messageId } }
    ).toPromise();

    return { dispatched, dbApi };
};

describe('pushMessage saga', () => {
    it('clears dirty deleted tombstones without requiring the message in Redux', async () => {
        const tombstone = createDeletedDirtyTombstone();
        const { dispatched, dbApi } = await runPushMessage(tombstone);

        expect(dbApi.getMessageById).toHaveBeenCalledWith(messageId);
        expect(dbApi.updateMessage).toHaveBeenCalledWith(tombstone, { dirty: false });
        expect(dispatched).toEqual([deleteMessage(messageId), pushMessageSuccess({ id: messageId })]);
        expect(tombstone.dirty).toBe(false);
    });

    it('noops when a deleted tombstone is already synced', async () => {
        const tombstone = { ...createDeletedDirtyTombstone(), dirty: false };
        const { dispatched, dbApi } = await runPushMessage(tombstone);

        expect(dbApi.updateMessage).not.toHaveBeenCalled();
        expect(dispatched).toEqual([pushMessageNoop({ id: messageId })]);
    });
});

describe('replies waiting for a parent upload', () => {
    const parent: Message = {
        id: 'parent',
        conversationId,
        createdAt: '2026-01-01T00:00:00.000Z',
        role: Role.User,
    };
    const reply = (id: string): Message => ({ ...parent, id, parentId: parent.id, content: 'Follow-up' });
    const parentMapping = addIdMapEntry({
        type: 'message',
        localId: parent.id,
        remoteId: 'remote-parent',
        saveToIdb: true,
    });

    it('parks a reply after the parent wait times out and requeues it when the parent maps', async () => {
        const child = reply('child');
        const { createdAt } = parent;
        const spaceId = 'space-1';
        const state = {
            ...createState(),
            messages: { [parent.id]: parent, [child.id]: child },
            conversations: {
                [conversationId]: { id: conversationId, spaceId, title: 'Chat', createdAt, updatedAt: createdAt },
            },
            spaces: {
                [spaceId]: {
                    id: spaceId,
                    spaceType: SpaceType.Default,
                    spaceKey: generateSpaceKeyBase64(),
                    createdAt,
                    updatedAt: createdAt,
                },
            },
            idmap: idMapReducer(
                undefined,
                addIdMapEntry({
                    type: 'conversation',
                    localId: conversationId,
                    remoteId: 'remote-conversation',
                    saveToIdb: false,
                })
            ),
        } satisfies LumoState;
        const dbApi = {
            getMessageById: vi.fn(async (id: string) => (id === parent.id ? { ...parent, dirty: true } : undefined)),
            updateMessage: vi.fn(async () => {}),
        };
        const postMessage = vi.fn();
        const requestParent = pushMessageRequest({ id: parent.id, priority: 'urgent', retryIfIdle: true });
        const parentRequested = Promise.withResolvers<void>();
        const dispatch = vi.fn((action: UnknownAction) => {
            if (pushMessageRequest.match(action) && action.payload.id === parent.id) {
                parentRequested.resolve();
            }
        });
        const waitingUploads = new Map<string, Set<string>>();
        const env = { getState: () => state, dispatch };

        vi.useFakeTimers();
        const task = runSaga(
            { ...env, context: { dbApi, lumoApi: { postMessage } } },
            pushMessage,
            pushMessageRequest({ id: child.id }),
            waitingUploads
        );
        try {
            await parentRequested.promise;
            await vi.advanceTimersByTimeAsync(29_999);
            expect(task.isRunning()).toBe(true);
            await vi.advanceTimersByTimeAsync(1);
            await task.toPromise();

            expect(dbApi.updateMessage).toHaveBeenCalledExactlyOnceWith(
                expect.objectContaining({ id: child.id, encrypted: expect.anything() }),
                { dirty: true }
            );
            expect(postMessage).not.toHaveBeenCalled();
            expect(dispatch.mock.calls).toEqual([[requestParent]]);
            expect(waitingUploads.get(parent.id)).toEqual(new Set([child.id]));

            state.idmap = idMapReducer(state.idmap, parentMapping);
            await runSaga(env, resumeUploadsWaitingForParent, waitingUploads, parentMapping).toPromise();
            expect(dispatch).toHaveBeenLastCalledWith(pushMessageRequest({ id: child.id, priority: 'background' }));
            expect(waitingUploads.has(parent.id)).toBe(false);
        } finally {
            task.cancel();
            vi.useRealTimers();
        }
    });

    it('requeues only the surviving reply when another waiting reply was deleted', async () => {
        const removed = reply('removed');
        const sibling = reply('sibling');
        const waitingUploads = new Map([[parent.id, new Set([removed.id, sibling.id])]]);
        const state = { ...createState(), messages: { [sibling.id]: sibling } } satisfies LumoState;
        const dispatch = vi.fn();

        forgetWaitingMessageUploads(waitingUploads, deleteMessage(removed.id));
        expect(waitingUploads.get(parent.id)).toEqual(new Set([sibling.id]));

        await runSaga(
            { dispatch, getState: () => state },
            resumeUploadsWaitingForParent,
            waitingUploads,
            parentMapping
        ).toPromise();

        expect(dispatch).toHaveBeenCalledExactlyOnceWith(
            pushMessageRequest({ id: sibling.id, priority: 'background' })
        );
        expect(waitingUploads.has(parent.id)).toBe(false);
    });
});

describe('background message persistence in ghost mode', () => {
    it('processes a normal conversation while a ghost chat is visible', async () => {
        const state = {
            ...createState(),
            ghostChat: { isGhostChatMode: true },
            conversations: { [conversationId]: { ghost: false } },
        } as unknown as LumoState;
        const tombstone = createDeletedDirtyTombstone();
        const { dispatched, dbApi } = await runPushMessage(tombstone, state);
        expect(dbApi.updateMessage).toHaveBeenCalledWith(tombstone, { dirty: false });
        expect(dispatched).toEqual([deleteMessage(messageId), pushMessageSuccess({ id: messageId })]);
    });

    it('never persists a ghost conversation while a normal chat is visible', async () => {
        const state = {
            ...createState(),
            messages: { [messageId]: { conversationId } },
            conversations: { [conversationId]: { ghost: true } },
        } as unknown as LumoState;
        const { dispatched, dbApi } = await runPushMessage(undefined, state);
        expect(dbApi.getMessageById).not.toHaveBeenCalled();
        expect(dbApi.updateMessage).not.toHaveBeenCalled();
        expect(dispatched).toEqual([pushMessageSuccess({ id: messageId })]);
    });
});
