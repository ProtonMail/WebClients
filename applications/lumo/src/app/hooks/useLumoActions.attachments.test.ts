import { act, renderHook } from '@testing-library/react';

import { useNativeComposerPromptApi } from '../components/Composer/hooks/useNativeComposerPromptApi';
import * as attachmentContext from '../llm/attachments';
import { generationRegistry, OPERATION_IN_PROGRESS_MESSAGE } from '../services/generation/generationRegistry';
import type { Message, Space } from '../types';
import { LUMO_API_ERRORS, Role, SpaceType } from '../types';
import { useLumoActions } from './useLumoActions';

vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification: vi.fn() }) }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => vi.fn() }));
vi.mock('../components/Conversation/helper', () => ({}));
vi.mock('../util/telemetry', () => ({ sendMessageSendEvent: vi.fn(), sendNewMessageDataEvent: vi.fn() }));
vi.mock('../providers/GhostChatProvider', () => ({ useGhostChat: () => ({}) }));
vi.mock('../providers/IsGuestProvider', () => ({ useIsGuest: () => false }));
vi.mock('../providers/ModelTierProvider', () => ({ useModelTier: () => ({}) }));
vi.mock('../services/errors/useActionErrorHandler', () => ({
    useActionErrorHandler: () => ({ handleActionError: vi.fn() }),
}));
vi.mock('./useLumoPlan', () => ({ useLumoPlan: () => ({}) }));
vi.mock('./useChatLimitGate', () => ({ useChatLimitGate: () => ({}) }));
vi.mock('./useConversationErrors', () => ({ useConversationErrors: () => ({}) }));
vi.mock('./useConversationState', () => ({
    useConversationState: () => ({ ensureConversationAndSpace: () => ({ conversationId: 'chat', spaceId: 'space' }) }),
}));
vi.mock('./useLumoFlags', () => ({ useLumoFlags: () => ({}) }));
vi.mock('./usePersonalization', () => ({ usePersonalization: () => ({}) }));
vi.mock('./usePreferredSiblings', () => ({ default: () => ({ preferredSiblings: [] }) }));
vi.mock('./useResourceLimitStatus', () => ({ useMessagesLimitStatus: () => ({}) }));
vi.mock('../redux/hooks', () => ({
    useLumoDispatch: () => vi.fn(),
    useLumoSelector: (selector: (value: typeof state) => unknown) => selector(state),
}));

const createdAt = '2026-01-01T00:00:00Z';
const space: Space = {
    id: 'space',
    spaceType: SpaceType.Default,
    createdAt,
    updatedAt: createdAt,
    spaceKey: crypto.getRandomValues(new Uint8Array(32)).toBase64(),
};
const file = { id: 'file', filename: 'report.txt', uploadedAt: createdAt };
const question: Message = {
    id: 'question',
    role: Role.User,
    conversationId: 'chat',
    createdAt,
    content: 'Read this',
    attachments: [file],
};
const answer: Message = {
    id: 'answer',
    role: Role.Assistant,
    conversationId: 'chat',
    createdAt,
    parentId: question.id,
    content: 'Done',
};
const messages = { question, answer };
const state = {
    messages,
    conversations: {},
    contextFilters: { filters: [] },
    idmap: { local2remote: { attachment: {} } },
    attachmentLoadingState: {},
    attachments: {},
};

afterEach(() => vi.restoreAllMocks());

it('does not accept a draft while its send is waiting for the generation lock or if the lock is denied', async () => {
    const lock = Promise.withResolvers<AbortController>();
    vi.spyOn(generationRegistry, 'startExclusive').mockReturnValueOnce(lock.promise);
    state.attachments = { file: { ...file, spaceId: space.id, markdown: 'Restored text' } };
    state.attachmentLoadingState = {};
    const { result } = renderHook(() =>
        useLumoActions({
            user: undefined,
            conversationId: 'chat',
            space,
            messageMap: messages,
            provisionalAttachments: [],
            navigateCallback: vi.fn(),
        })
    );
    const accepted = vi.fn();
    const send = result.current.handleSendMessage('Keep this draft', false, undefined, undefined, undefined, accepted);
    expect(generationRegistry.startExclusive).toHaveBeenCalledWith('chat');
    expect(accepted).not.toHaveBeenCalled();

    await act(async () => {
        lock.reject(new Error(OPERATION_IN_PROGRESS_MESSAGE));
        await send;
    });
    expect(accepted).not.toHaveBeenCalled();
});

it('retains the draft when send preparation fails after acquiring the lock', async () => {
    const controller = new AbortController();
    const lock = vi.spyOn(generationRegistry, 'startExclusive').mockResolvedValueOnce(controller);
    const prepare = vi.spyOn(attachmentContext, 'addContextToMessages').mockRejectedValueOnce(new Error('Load failed'));
    const { result } = renderHook(() =>
        useLumoActions({
            user: undefined,
            conversationId: 'chat',
            space,
            messageMap: {},
            provisionalAttachments: [],
            navigateCallback: vi.fn(),
        })
    );
    const accepted = vi.fn();
    await act(async () => {
        await result.current.handleSendMessage('Keep this draft', false, undefined, undefined, undefined, accepted);
    });
    expect(lock).toHaveBeenCalledWith('chat');
    expect(prepare).toHaveBeenCalledOnce();
    expect(accepted).not.toHaveBeenCalled();
});

it('keeps a queued send pending if history needs restoration when the lock is granted', async () => {
    const grant = Promise.withResolvers<AbortController>();
    const start = vi
        .spyOn(generationRegistry, 'startExclusive')
        .mockReturnValueOnce(grant.promise)
        .mockResolvedValueOnce(new AbortController());
    const prepare = vi.spyOn(attachmentContext, 'addContextToMessages').mockRejectedValueOnce(new Error('Load failed'));
    const restoredFile = { ...file, spaceId: space.id, markdown: 'Restored text' };
    state.idmap.local2remote.attachment = { file: 'remote' };
    state.attachments = { file: restoredFile };
    state.attachmentLoadingState = {};
    const { result, rerender } = renderHook(() =>
        useLumoActions({
            user: undefined,
            conversationId: 'chat',
            space,
            messageMap: messages,
            provisionalAttachments: [],
            navigateCallback: vi.fn(),
        })
    );
    const accepted = vi.fn();
    const settled = vi.fn();
    const { signal } = new AbortController();
    const send = result.current
        .handleSendMessage('Keep this draft', false, undefined, undefined, undefined, accepted, signal)
        .then(settled);
    expect(start).toHaveBeenCalledExactlyOnceWith('chat', { waitForLock: signal });

    state.attachments = {};
    state.attachmentLoadingState = { file: { loading: true } };
    rerender();
    await act(async () => grant.resolve(new AbortController()));
    expect(prepare).not.toHaveBeenCalled();
    expect(settled).not.toHaveBeenCalled();
    expect(accepted).not.toHaveBeenCalled();

    state.attachments = { file: restoredFile };
    state.attachmentLoadingState = {};
    rerender();
    await send;
    expect(start).toHaveBeenCalledTimes(2);
    expect(prepare).toHaveBeenCalledOnce();
    expect(accepted).not.toHaveBeenCalled();
});

it.each(['regenerate', 'retry'])('prevents %s from starting a generation with incomplete context', async (action) => {
    const start = vi
        .spyOn(generationRegistry, 'startExclusive')
        .mockRejectedValue(new Error(OPERATION_IN_PROGRESS_MESSAGE));
    state.attachments = {};
    state.attachmentLoadingState = {};
    state.idmap.local2remote.attachment = {};
    const { result, rerender } = renderHook(() =>
        useLumoActions({
            user: undefined,
            conversationId: 'chat',
            space,
            messageMap: messages,
            provisionalAttachments: [],
            navigateCallback: vi.fn(),
        })
    );
    const submit = () => {
        if (action === 'regenerate') return result.current.handleRegenerateMessage(answer, false);
        return result.current.handleRetryGeneration({
            conversationId: 'chat',
            errorTitle: 'Error',
            errorMessage: 'Retry',
            errorType: LUMO_API_ERRORS.GENERATION_ERROR,
            actionParams: { actionType: 'send', newMessageContent: 'Read this', isWebSearchButtonToggled: false },
        });
    };
    await act(async () => {
        await submit();
    });
    expect(start).not.toHaveBeenCalled();
    state.idmap.local2remote.attachment = { file: 'remote' };
    state.attachmentLoadingState = { file: { loading: true } };
    rerender();
    await act(async () => {
        await submit();
    });
    expect(start).not.toHaveBeenCalled();
    state.attachments = { file: { ...file, spaceId: space.id, markdown: 'Restored text' } };
    state.attachmentLoadingState = {};
    rerender();
    await act(async () => {
        await submit();
    });
    expect(start).toHaveBeenCalledWith('chat');
});

it.each(['edit', 'regenerate'])('guards an earlier %s even after the tip has summarized its upload', async (action) => {
    const start = vi
        .spyOn(generationRegistry, 'startExclusive')
        .mockRejectedValue(new Error(OPERATION_IN_PROGRESS_MESSAGE));
    const recent = { ...question, id: 'recent', parentId: answer.id, attachments: [] };
    const boundary: Message = {
        ...answer,
        id: 'summary',
        parentId: recent.id,
        compaction: {
            summary: 'Earlier discussion',
            summarizedMessageIds: [question.id, answer.id],
            keptMessageIds: [recent.id],
            createdAt,
            stats: {
                tokensBefore: 100,
                tokensAfter: 10,
                tokensRemoved: 90,
                summarizedMessageCount: 2,
                keptMessageCount: 1,
                clearedToolResultCount: 0,
                appliedStrategies: ['llm_summary'],
                usedLlmSummary: true,
            },
        },
    };
    state.attachments = {};
    state.attachmentLoadingState = { file: { loading: true } };
    const { result, rerender } = renderHook(() =>
        useLumoActions({
            user: undefined,
            conversationId: 'chat',
            space,
            messageMap: { ...messages, recent, summary: boundary },
            provisionalAttachments: [],
            navigateCallback: vi.fn(),
        })
    );
    expect(result.current.attachmentRestore.blocked).toBe(false);
    const accepted = vi.fn();
    const { handleEditMessage, handleRegenerateMessage } = result.current;
    const submit = () =>
        action === 'edit'
            ? handleEditMessage(question, 'Updated question', false, accepted)
            : handleRegenerateMessage(answer, false);
    await act(async () => {
        await submit();
    });
    expect(start).not.toHaveBeenCalled();
    expect(accepted).not.toHaveBeenCalled();
    state.attachments = { file: { ...file, spaceId: space.id, markdown: 'Restored text' } };
    state.attachmentLoadingState = {};
    rerender();
    await act(async () => {
        await submit();
    });
    expect(start).toHaveBeenCalledWith('chat');
    if (action === 'edit') expect(accepted).toHaveBeenCalledOnce();
});

it.each(['native composer', 'suggested question', 'URL auto-send'])(
    'sends from %s exactly once after restoration finishes',
    async (source) => {
        const start = vi
            .spyOn(generationRegistry, 'startExclusive')
            .mockRejectedValue(new Error(OPERATION_IN_PROGRESS_MESSAGE));
        state.attachments = {};
        state.attachmentLoadingState = { file: { loading: true } };
        const { result, rerender } = renderHook(() => {
            const actions = useLumoActions({
                user: undefined,
                conversationId: 'chat',
                space,
                messageMap: messages,
                provisionalAttachments: [],
                navigateCallback: vi.fn(),
            });
            useNativeComposerPromptApi(actions.handleSendMessage, actions.handleAbort);
            return actions;
        });
        await act(async () => {
            if (source === 'native composer') {
                window.dispatchEvent(
                    new CustomEvent('lumo:sendPrompt', {
                        detail: { text: 'What does it say?', webSearchEnabled: false },
                    })
                );
            } else {
                await result.current.handleSendMessage(
                    'What does it say?',
                    false,
                    undefined,
                    source === 'URL auto-send'
                );
            }
        });
        expect(start).not.toHaveBeenCalled();
        await act(async () => {
            state.attachments = { file: { ...file, spaceId: space.id, markdown: 'Restored text' } };
            state.attachmentLoadingState = {};
            rerender();
        });
        rerender();
        expect(start).toHaveBeenCalledExactlyOnceWith('chat');
    }
);

it('discards a deferred send when the conversation changes', async () => {
    const start = vi
        .spyOn(generationRegistry, 'startExclusive')
        .mockRejectedValue(new Error(OPERATION_IN_PROGRESS_MESSAGE));
    state.attachments = {};
    state.attachmentLoadingState = { file: { loading: true } };
    const { result, rerender } = renderHook(
        (id: string) =>
            useLumoActions({
                user: undefined,
                conversationId: id,
                space,
                messageMap: id === 'chat' ? messages : {},
                provisionalAttachments: [],
                navigateCallback: vi.fn(),
            }),
        { initialProps: 'chat' }
    );
    await act(async () => {
        await result.current.handleSendMessage('For the original chat', false);
    });
    rerender('another-chat');
    expect(start).not.toHaveBeenCalled();
});
