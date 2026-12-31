import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, fireEvent, render, screen } from '@testing-library/react';

import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import { useFlag } from '@proton/unleash/useFlag';

import { IsGuestProvider } from '../../../../../providers/IsGuestProvider';
import { LumoPlanProvider } from '../../../../../providers/LumoPlanProvider';
import { ModelTierContext } from '../../../../../providers/modelTierContext';
import messagesReducer, { finishMessage } from '../../../../../redux/slices/core/messages';
import errorsReducer from '../../../../../redux/slices/meta/errors';
import { setRemainingLimits } from '../../../../../services/usageLimitsStore';
import type { Message } from '../../../../../types';
import { Role } from '../../../../../types-api';
import AssistantFeedbackModal from '../../../../Modals/AssistantFeedbackModal';
import AssistantMessage from './AssistantMessage';
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: vi.fn() }),
}));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: vi.fn(() => false) }));
vi.mock('../../../../Modals/AssistantFeedbackModal', () => ({
    default: vi.fn(({ happinessPromptEligible }) =>
        happinessPromptEligible === undefined ? <button>Thumbs feedback</button> : null
    ),
}));
vi.mock('../../../../../providers/WebSearchProvider', () => ({
    useWebSearch: () => ({ isWebSearchButtonToggled: false }),
}));
vi.mock('@proton/lumo-plans/useLumoPlanState', () => ({
    useLumoPlanState: () => ({ user: undefined, state: undefined }),
}));
vi.mock('../askUserQuestions/AskUserQuestionsToolMessage', () => ({ AskUserQuestionsToolMessage: () => null }));
vi.mock('../../../../LumoAvatar/LumoAvatar/LumoAvatar', () => ({ default: () => null }));

const loadingMessage: Message = {
    id: 'response',
    parentId: 'request',
    conversationId: 'conversation',
    createdAt: '2026-11-09T12:00:00Z',
    content: '',
    role: Role.Assistant,
    placeholder: true,
};

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useFlag).mockReturnValue(false);
    setRemainingLimits({ lite: 1, max: 1 });
});

function renderResponse(message: Message, isGenerating = false, { isGuest = true, isLastMessage = false } = {}) {
    const store = configureStore({
        reducer: {
            errors: errorsReducer,
            attachments: () => ({}),
            contextFilters: () => ({ filters: [] }),
        },
    });
    const onRetryPanelToggle = vi.fn();
    render(
        <Provider store={store} context={ProtonStoreContext}>
            <IsGuestProvider isGuest={isGuest}>
                <LumoPlanProvider>
                    <ModelTierContext.Provider
                        value={{
                            modelTier: 'lumo-lite',
                            setModelTier: vi.fn(),
                            setModelTierWithoutPersist: vi.fn(),
                            responseMode: 'fast',
                            setResponseMode: vi.fn(),
                            setResponseModeWithoutPersist: vi.fn(),
                            isThinkingEnabled: false,
                        }}
                    >
                        <AssistantMessage
                            message={message}
                            isRunning={isGenerating}
                            isGenerating={isGenerating}
                            isLastMessage={isLastMessage}
                            siblingInfo={{ idx: 0, count: 1, onPrev: vi.fn(), onNext: vi.fn() }}
                            messageChainRef={{ current: null }}
                            sourcesContainerRef={{ current: null }}
                            handleRegenerateMessage={vi.fn()}
                            handleOpenSources={vi.fn()}
                            handleOpenFiles={vi.fn()}
                            messageChain={[message]}
                            onToggleMessageSource={vi.fn()}
                            onToggleFilesManagement={vi.fn()}
                            onRetryPanelToggle={onRetryPanelToggle}
                        />
                    </ModelTierContext.Provider>
                </LumoPlanProvider>
            </IsGuestProvider>
        </Provider>
    );

    return onRetryPanelToggle;
}

it('allows reopening regenerate after a response stream fails', () => {
    // The stream finish callback dispatches this action when the transport fails.
    const messages = messagesReducer(
        { response: loadingMessage },
        finishMessage({
            messageId: 'response',
            conversationId: 'conversation',
            spaceId: 'space',
            content: '',
            role: Role.Assistant,
            status: 'failed',
        })
    );
    const onRetryPanelToggle = renderResponse(messages.response);

    const regenerate = screen.getByRole('button', { name: 'Regenerate' });
    expect(regenerate).toBeEnabled();
    fireEvent.click(regenerate);
    expect(onRetryPanelToggle).toHaveBeenCalledWith('response', true, regenerate);
});

it('keeps regenerate disabled while a response is still streaming', () => {
    renderResponse(loadingMessage, true);

    expect(screen.getByRole('button', { name: 'Regenerate' })).toBeDisabled();
});

it('allows regenerate after a successful response', () => {
    renderResponse({ ...loadingMessage, placeholder: false, status: 'succeeded' });

    expect(screen.getByRole('button', { name: 'Regenerate' })).toBeEnabled();
});

it('keeps regenerate disabled when the selected model allocation is exhausted', () => {
    setRemainingLimits({ lite: 0, max: 1 });
    renderResponse({ ...loadingMessage, placeholder: false, status: 'failed' });

    expect(screen.getByRole('button', { name: 'Regenerate' })).toBeDisabled();
});

it.each(['Completed answer', '', '   '])('keeps thumbs independent of an eligible poll (content: %j)', (content) => {
    vi.mocked(useFlag).mockImplementation((flag) => flag === 'LumoHappinessPrompt');
    renderResponse({ ...loadingMessage, content, placeholder: false, status: 'succeeded' }, false, {
        isGuest: false,
        isLastMessage: true,
    });
    const pollProps = vi
        .mocked(AssistantFeedbackModal)
        .mock.calls.find(([props]) => props.happinessPromptEligible)?.[0];
    const thumbsProps = vi
        .mocked(AssistantFeedbackModal)
        .mock.calls.find(([props]) => props.happinessPromptEligible === undefined)?.[0];
    expect(pollProps?.happinessPromptEligible).toBe(true);
    expect(screen.getByRole('button', { name: 'Thumbs feedback' })).toBeVisible();
    act(() => pollProps!.setFeedbackSubmitted(true));
    expect(vi.mocked(AssistantFeedbackModal).mock.lastCall?.[0].feedbackSubmitted).toBe(true);
    expect(
        vi
            .mocked(AssistantFeedbackModal)
            .mock.calls.findLast(([props]) => props.happinessPromptEligible === undefined)?.[0].feedbackSubmitted
    ).toBe(false);
    act(() => thumbsProps!.setFeedbackSubmitted(true));
    expect(
        vi
            .mocked(AssistantFeedbackModal)
            .mock.calls.findLast(([props]) => props.happinessPromptEligible === undefined)?.[0].feedbackSubmitted
    ).toBe(true);
});

it.each([false, true])(
    'keeps a completed answer eligible while background conversation work is busy (%s)',
    (isGenerating) => {
        renderResponse(
            { ...loadingMessage, content: 'Completed answer', placeholder: false, status: 'succeeded' },
            isGenerating,
            {
                isGuest: false,
                isLastMessage: true,
            }
        );
        const pollProps = vi
            .mocked(AssistantFeedbackModal)
            .mock.calls.find(([props]) => props.happinessPromptEligible !== undefined)?.[0];
        expect(pollProps?.happinessPromptEligible).toBe(true);
    }
);

it.each([
    { status: undefined, isLastMessage: true, isGenerating: true },
    { status: 'failed' as const, isLastMessage: true, isGenerating: false },
    { status: 'succeeded' as const, isLastMessage: false, isGenerating: true },
])('excludes an unfinished, failed or superseded answer (%j)', ({ status, isLastMessage, isGenerating }) => {
    renderResponse({ ...loadingMessage, content: 'Answer', placeholder: status === undefined, status }, isGenerating, {
        isGuest: false,
        isLastMessage,
    });
    const pollProps = vi
        .mocked(AssistantFeedbackModal)
        .mock.calls.find(([props]) => props.happinessPromptEligible !== undefined)?.[0];
    expect(pollProps?.happinessPromptEligible).toBe(false);
});
