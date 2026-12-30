import { createRef } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { useGenerationInProgress } from '../../../../hooks/useGenerationInProgress';
import { generationRegistry } from '../../../../services/generation/generationRegistry';
import type { Message } from '../../../../types';
import { Role } from '../../../../types';
import AssistantMessage from './AssistantMessage/AssistantMessage';
import UserMessage from './UserMessage/UserMessage';

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: vi.fn() }),
}));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => false }));
vi.mock('../../../../hooks/useChatLimitGate', () => ({ useChatLimitGate: () => ({ isBlocked: false }) }));
vi.mock('../../../../hooks/useCopyNotification', () => ({
    useCopyNotification: () => ({ showCopyNotification: vi.fn() }),
}));
vi.mock('../../../../hooks/useLumoFlags', () => ({ useLumoFlags: () => ({ artifactsView: true }) }));
vi.mock('../../../../providers', () => ({ useLumoTheme: () => ({ isDarkLumoTheme: false }) }));
vi.mock('../../../../providers/IsGuestProvider', () => ({ useIsGuest: () => true }));
vi.mock('../../../../providers/WebSearchProvider', () => ({
    useWebSearch: () => ({ isWebSearchButtonToggled: false }),
}));
vi.mock('../../../../redux/hooks', () => ({
    useLumoSelector: (select: (state: typeof reduxState) => unknown) => select(reduxState),
    useLumoDispatch: () => vi.fn(),
}));
vi.mock('../../../../util/telemetry', () => ({ sendMessageEditEvent: vi.fn() }));
vi.mock('../../../Files', () => ({ ReferenceFilesButton: () => null }));
vi.mock('../../../Files/Common', () => import('../../../Files/Common/AttachmentFileCard'));
vi.mock('../../../LumoAvatar/LumoAvatar/LumoAvatar', () => ({ default: () => null }));
vi.mock('../../../LumoIcon/LumoIcon', () => ({
    LumoIcon: (props: { 'aria-label'?: string }) => <span>{props['aria-label']}</span>,
}));
vi.mock('../../../Modals/AssistantFeedbackModal', () => ({ default: () => null }));
vi.mock('../../../Modals/LinkWarningModal', () => ({ default: () => null }));
vi.mock('../../../SiblingSelector', () => ({ default: () => null }));
vi.mock('../../artifact/ArtifactContext', () => ({ useArtifactContext: () => ({ resetPanelUserClosed: vi.fn() }) }));
vi.mock('../../artifact/ArtifactChip', () => ({
    ArtifactChip: ({ artifact }: { artifact: { title: string } }) => <div>{artifact.title}</div>,
}));
vi.mock('../../artifact/ArtifactChipLoading', () => ({ ArtifactChipLoading: () => null }));
vi.mock('../../artifact/ArtifactActionUserMessage', () => ({ ArtifactActionUserMessage: () => null }));
vi.mock('./actionToolbar/LumoCopyButton', () => ({ default: () => null }));
vi.mock('./askUserQuestions/AskUserQuestionsToolMessage', () => ({ AskUserQuestionsToolMessage: () => null }));
vi.mock('./createSchedule/CreateScheduleToolMessage', () => ({ CreateScheduleToolMessage: () => null }));
vi.mock('./toolCall/SourcesBlock', () => ({ SourcesButton: () => null }));
vi.mock('./AssistantMessage/SuggestedQuestions', () => ({ SuggestedQuestions: () => null }));
vi.mock('../../../LumoMarkdown/LazyMarkdownComponents', () => ({
    LazyProgressiveMarkdownRenderer: ({ content }: { content: string }) => <p>{content}</p>,
}));
vi.mock('./UserMessage/useNativeMessageEdit', () => ({ default: () => ({ startNativeEdit: vi.fn() }) }));
vi.mock('./useCollapsibleMessageContent', () => ({
    default: () => ({
        contentRef: { current: null },
        isCollapsed: false,
        showCollapseButton: false,
        toggleCollapse: vi.fn(),
    }),
}));

let reduxState: Record<string, unknown> = { attachments: {}, attachmentLoadingState: {} };
afterEach(() => {
    reduxState = { attachments: {}, attachmentLoadingState: {} };
    act(() => generationRegistry.abortAll());
});

it('keeps Edit and Regenerate disabled until Stop cleanup releases the conversation', () => {
    const userMessage = { id: 'question', conversationId: 'chat', role: Role.User, content: 'Original' } as Message;
    const assistantMessage = {
        id: 'answer',
        conversationId: 'chat',
        role: Role.Assistant,
        content: 'Partial answer',
        status: 'succeeded',
    } as Message;
    const edit = vi.fn();
    const retry = vi.fn();
    const ref = createRef<HTMLDivElement>();
    const siblingInfo = { idx: 0, count: 1, onPrev: vi.fn(), onNext: vi.fn() };
    const Messages = () => {
        const isGenerating = useGenerationInProgress('chat');
        return (
            <>
                <UserMessage
                    message={userMessage}
                    messageContent={userMessage.content}
                    siblingInfo={siblingInfo}
                    handleEditMessage={edit}
                    isGenerating={isGenerating}
                    onOpenFilePreview={vi.fn()}
                />
                <AssistantMessage
                    message={assistantMessage}
                    messageChain={[userMessage, assistantMessage]}
                    handleRegenerateMessage={vi.fn()}
                    siblingInfo={siblingInfo}
                    isLastMessage
                    isRunning={false}
                    onToggleMessageSource={vi.fn()}
                    onToggleFilesManagement={vi.fn()}
                    isGenerating={isGenerating}
                    messageChainRef={ref}
                    sourcesContainerRef={ref}
                    handleOpenSources={vi.fn()}
                    handleOpenFiles={vi.fn()}
                    onRetryPanelToggle={retry}
                />
            </>
        );
    };
    generationRegistry.start('chat');
    render(<Messages />);
    act(() => generationRegistry.abort('chat'));
    const editButton = screen.getByRole('button', { name: 'Edit' });
    const regenerateButton = screen.getByRole('button', { name: 'Regenerate' });
    expect(editButton).toBeDisabled();
    expect(regenerateButton).toBeDisabled();
    fireEvent.click(editButton);
    fireEvent.click(regenerateButton);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(retry).not.toHaveBeenCalled();

    act(() => generationRegistry.finish('chat'));
    expect(editButton).toBeEnabled();
    expect(regenerateButton).toBeEnabled();
    fireEvent.click(regenerateButton);
    expect(retry).toHaveBeenCalledWith('answer', true, regenerateButton);
    fireEvent.click(editButton);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Edited after Stop' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(edit).toHaveBeenCalledWith(userMessage, 'Edited after Stop', false, expect.any(Function));
    expect(screen.getByRole('textbox')).toHaveValue('Edited after Stop');
    act(() => edit.mock.calls[0][3]());
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
});

const canvasMessage = (toolCalls: unknown[], overrides: Partial<Message> = {}, onRetryPanelToggle = vi.fn()) => {
    const message: Message = {
        id: 'answer',
        conversationId: 'chat',
        createdAt: '2026-01-01T00:00:00Z',
        role: Role.Assistant,
        status: 'succeeded',
        reasoning: 'Planning the update.',
        blocks: toolCalls.map((toolCall) => ({ type: 'tool_call', content: JSON.stringify(toolCall), toolCall })),
        ...overrides,
    };
    return (
        <AssistantMessage
            message={message}
            messageChain={[message]}
            handleRegenerateMessage={vi.fn()}
            siblingInfo={{ idx: 0, count: 1, onPrev: vi.fn(), onNext: vi.fn() }}
            isLastMessage
            isRunning={false}
            onToggleMessageSource={vi.fn()}
            onToggleFilesManagement={vi.fn()}
            isGenerating={message.status === undefined}
            onRetryPanelToggle={onRetryPanelToggle}
            messageChainRef={createRef<HTMLDivElement>()}
            sourcesContainerRef={createRef<HTMLDivElement>()}
            handleOpenSources={vi.fn()}
            handleOpenFiles={vi.fn()}
        />
    );
};

it('shows a retry hint instead of a success summary when a canvas call never completes', () => {
    const announcement = { name: 'create_artifact' };
    const { rerender } = render(canvasMessage([announcement], { status: undefined }));
    expect(screen.queryByText(/couldn’t update the canvas/i)).toBeNull();

    const retry = vi.fn();
    rerender(canvasMessage([{ ...announcement, arguments: '{"title":"Demo","content":"' }], {}, retry));
    expect(screen.queryByText(/worked in your canvas/i)).toBeNull();
    expect(screen.getByText(/couldn’t update the canvas/i)).toBeInTheDocument();
    const regenerate = screen.getByRole('button', { name: 'Regenerate' });
    fireEvent.click(regenerate);
    expect(retry).toHaveBeenCalledWith('answer', true, regenerate);
});

it('reports a saved canvas call whose JSON ended before the arguments were complete', () => {
    render(canvasMessage([], { blocks: [{ type: 'tool_call', content: '{"name":"create_artifact","arguments":{' }] }));
    expect(screen.getByText(/couldn’t update the canvas/i)).toBeInTheDocument();
});

it('does not report a failed update after a correction in the same reply or a user stop', () => {
    const announcement = { name: 'create_artifact' };
    const corrected = { ...announcement, arguments: { id: 'demo', title: 'Demo', content: 'Updated' } };
    const { rerender } = render(canvasMessage([announcement, corrected]));
    expect(screen.getByText('Demo')).toBeInTheDocument();
    expect(screen.queryByText(/couldn’t update the canvas/i)).toBeNull();

    rerender(canvasMessage([announcement], { stoppedByUser: true }));
    expect(screen.queryByText(/couldn’t update the canvas/i)).toBeNull();
    expect(screen.getByText(/you stopped/i)).toBeInTheDocument();
});

it('replaces the loading card with the restored upload and opens its preview', () => {
    const file = { id: 'file', filename: 'sample.txt', mimeType: 'text/plain', uploadedAt: '2026-01-01T00:00:00Z' };
    const message: Message = {
        id: 'question',
        conversationId: 'chat',
        role: Role.User,
        createdAt: file.uploadedAt,
        attachments: [file],
    };
    const open = vi.fn();
    const card = () => (
        <UserMessage
            message={message}
            messageContent=""
            siblingInfo={{ idx: 0, count: 1, onPrev: vi.fn(), onNext: vi.fn() }}
            handleEditMessage={vi.fn()}
            isGenerating={false}
            onOpenFilePreview={open}
        />
    );
    const restored = { ...file, markdown: 'Restored text' };
    reduxState = { attachments: {}, attachmentLoadingState: { file: { loading: true } } };
    const { rerender, container } = render(card());
    const skeleton = screen.getByTestId('skeleton-loader');
    const dimensions = (element: Element) =>
        ['--w-custom', '--h-custom'].map((prop) => getComputedStyle(element).getPropertyValue(prop));
    const fileCard = skeleton.closest('.file-card')!;
    expect(screen.getByText(file.filename)).toBeInTheDocument();
    expect(screen.getByText('Text File')).toBeInTheDocument();
    expect(fileCard.querySelector('.file-card-footer')).toHaveClass('border-top');
    fireEvent.click(screen.getByText(file.filename));
    expect(open).not.toHaveBeenCalled();
    const size = dimensions(fileCard);
    expect(size).toEqual(['9rem', '6.5rem']);
    reduxState = { attachments: { file: restored }, attachmentLoadingState: {} };
    rerender(card());
    expect(screen.queryByTestId('skeleton-loader')).toBeNull();
    expect(dimensions(container.querySelector('.file-card')!)).toEqual(size);
    fireEvent.click(screen.getByText(file.filename));
    expect(open).toHaveBeenCalledWith(restored);
});
