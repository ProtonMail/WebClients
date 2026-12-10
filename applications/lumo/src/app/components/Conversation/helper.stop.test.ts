import type { UnknownAction } from '@reduxjs/toolkit';

import { retrieveDocumentContextForProject } from '../../lib/rag';
import conversationsReducer from '../../redux/slices/core/conversations';
import messagesReducer, { pushMessageRequest } from '../../redux/slices/core/messages';
import type { LumoDispatch, LumoState } from '../../redux/store';
import { cancelConversationGeneration } from '../../services/generation/abortGeneration';
import { generationRegistry } from '../../services/generation/generationRegistry';
import type { Message } from '../../types';
import { Role, SpaceType } from '../../types';
import { executeConversationTurn } from './helper';

vi.mock('../../lib/rag', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    retrieveDocumentContextForProject: vi.fn(),
}));

async function stopDuringRetrieval() {
    const conversationId = 'chat';
    const spaceId = 'project';
    const prompt: Message = { id: 'prompt', conversationId, role: Role.User, createdAt: '', content: 'Hello' };
    const reply: Message = {
        id: 'reply',
        parentId: prompt.id,
        conversationId,
        role: Role.Assistant,
        createdAt: '',
        placeholder: true,
    };
    const state = {
        conversations: { [conversationId]: { id: conversationId, spaceId } },
        spaces: { [spaceId]: { id: spaceId, spaceType: SpaceType.Project } },
        messages: {},
        attachments: {},
        composerActions: {},
    } as unknown as LumoState;
    const getState = () => state;
    const queuedMessageIds: string[] = [];
    const dispatch = ((action: UnknownAction | ReturnType<typeof executeConversationTurn>) => {
        if (typeof action === 'function') {
            return action(dispatch, getState);
        }
        state.messages = messagesReducer(state.messages, action);
        state.conversations = conversationsReducer(state.conversations, action);
        if (pushMessageRequest.match(action)) {
            queuedMessageIds.push(action.payload.id);
        }
        return action;
    }) as LumoDispatch;

    const retrievalStarted = Promise.withResolvers<void>();
    const retrieval = Promise.withResolvers<undefined>();
    vi.mocked(retrieveDocumentContextForProject).mockImplementationOnce(() => {
        retrievalStarted.resolve();
        return retrieval.promise;
    });

    const controller = generationRegistry.start(conversationId);
    try {
        const turn = dispatch(
            executeConversationTurn({
                applicationContext: { api: vi.fn(), signal: controller.signal },
                newMessageData: { content: 'Hello', attachments: [] },
                conversationContext: {
                    spaceId,
                    conversationId,
                    messageChain: [],
                    allConversationAttachments: [],
                    contextFilters: [],
                },
                uiContext: { enableExternalTools: false, enableImageTools: false },
                settingsContext: {},
                executionContext: { messages: { user: prompt, assistant: reply } },
            })
        );
        const settlement = expect(turn).rejects.toMatchObject({ name: 'AbortError' });
        await retrievalStarted.promise;
        cancelConversationGeneration(dispatch, getState, conversationId);
        retrieval.resolve(undefined);
        await settlement;

        return { prompt, reply: state.messages[reply.id], queuedMessageIds };
    } finally {
        generationRegistry.finish(conversationId, controller);
    }
}

it('queues the prompt before the stopped reply when preparation settles without streaming', async () => {
    const { prompt, reply, queuedMessageIds } = await stopDuringRetrieval();

    expect(queuedMessageIds).toEqual([prompt.id, reply.id]);
    expect(reply).toMatchObject({ parentId: prompt.id, placeholder: false, stoppedByUser: true });
});
