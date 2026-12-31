import { act, renderHook } from '@testing-library/react';

import { sendMessage } from '../components/Conversation/helper';
import { generationRegistry } from '../services/generation/generationRegistry';
import type { Message } from '../types';
import { Role } from '../types-api';
import { useLumoActions } from './useLumoActions';

const { chatLimitBlocked, ensureTierError, dispatch } = vi.hoisted(() => ({
    chatLimitBlocked: vi.fn(),
    ensureTierError: vi.fn(),
    dispatch: vi.fn(),
}));

vi.mock('@proton/app-context/useApi', () => ({ useApi: () => vi.fn() }));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification: vi.fn() }) }));
vi.mock('../redux/hooks', () => ({ useLumoDispatch: () => dispatch, useLumoSelector: () => ({}) }));
vi.mock('../components/Conversation/helper', () => ({
    formatPersonalization: vi.fn(),
    regenerateMessage: vi.fn(),
    retrySendMessage: vi.fn(),
    sendMessage: vi.fn(() => ({ type: 'send-message' })),
}));
vi.mock('../llm/attachments', () => ({
    addContextToMessages: async (messages: Message[]) => messages,
    fillAttachmentData: async () => [],
}));
vi.mock('../services/files/pdfPageImages', () => ({
    ensureRecentPdfPageImages: vi.fn(),
    SEND_PAGE_IMAGES_MAX_WAIT_MS: 1000,
}));
vi.mock('../providers/GhostChatProvider', () => ({ useGhostChat: () => ({ isGhostChatMode: false }) }));
vi.mock('../providers/IsGuestProvider', () => ({ useIsGuest: () => true }));
vi.mock('../providers/ModelTierProvider', () => ({
    useModelTier: () => ({ modelTier: 'lumo-lite', isThinkingEnabled: false }),
}));
vi.mock('./useLumoPlan', () => ({ useLumoPlan: () => ({ hasLumoPlus: false }) }));
vi.mock('./useLumoFlags', () => ({ useLumoFlags: () => ({ externalTools: true }) }));
vi.mock('./usePersonalization', () => ({ usePersonalization: () => ({}) }));
vi.mock('./useConversationErrors', () => ({ useConversationErrors: () => ({ hasConversationErrors: false }) }));
vi.mock('./useConversationState', () => ({
    useConversationState: () => ({
        ensureConversationAndSpace: () => ({ conversationId: 'conversation', spaceId: 'space' }),
    }),
}));
vi.mock('./useChatLimitGate', () => ({
    useChatLimitGate: () => ({ isBlocked: chatLimitBlocked(), ensureTierError }),
}));
vi.mock('./useResourceLimitStatus', () => ({ useMessagesLimitStatus: () => ({ isAtLimit: false }) }));
vi.mock('../services/errors/useActionErrorHandler', () => ({
    useActionErrorHandler: () => ({
        handleActionError: (error: unknown) => {
            throw error;
        },
    }),
}));
vi.mock('../util/telemetry', () => ({ sendNewMessageDataEvent: vi.fn() }));

afterEach(() => {
    generationRegistry.abortAll();
    vi.clearAllMocks();
});

it.each([false, true])(
    'uses current send eligibility in an edit callback retained by a message (blocked: %s)',
    async (blocked) => {
        chatLimitBlocked.mockReturnValue(!blocked);
        const message: Message = {
            id: 'question',
            conversationId: 'conversation',
            role: Role.User,
            content: 'Original question',
            createdAt: '2026-12-22T12:00:00Z',
        };
        const props = {
            user: undefined,
            conversationId: 'conversation',
            messageMap: { [message.id]: message },
            provisionalAttachments: [],
            navigateCallback: vi.fn(),
        };
        const { result, rerender } = renderHook(() => useLumoActions(props));
        const edit = result.current.handleEditMessage;
        chatLimitBlocked.mockReturnValue(blocked);
        rerender();

        const onAccepted = vi.fn();
        await act(async () => edit(message, 'Edited question', true, onAccepted));

        if (blocked) {
            expect(sendMessage).not.toHaveBeenCalled();
            expect(onAccepted).not.toHaveBeenCalled();
            expect(ensureTierError).toHaveBeenCalledOnce();
        } else {
            expect(onAccepted).toHaveBeenCalledOnce();
            expect(sendMessage).toHaveBeenCalledWith(
                expect.objectContaining({
                    newMessageData: { content: 'Edited question', attachments: [] },
                    uiContext: expect.objectContaining({ isEdit: true, enableExternalTools: true }),
                })
            );
        }
        expect(result.current.handleEditMessage).toBe(edit);
    }
);
