import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { useModalStateWithData } from '@proton/atoms/Modal/useModalState';
import { isDesktopEnvironment } from '@proton/lumo-api-client/core/desktop-tools';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { isTauriApp } from '@proton/shared/lib/helpers/desktop';
import { useFlag } from '@proton/unleash/useFlag';

import { ASK_USER_QUESTIONS_TOOL_NAME } from '../../../../../features/client-tools/askUserQuestionsTool/askUserQuestionsTool';
import { CREATE_SCHEDULE_TOOL_NAME } from '../../../../../features/client-tools/createScheduleTool/createScheduleTool';
import { useChatLimitGate } from '../../../../../hooks/useChatLimitGate';
import { useCopyNotification } from '../../../../../hooks/useCopyNotification';
import type { HandleRegenerateMessage } from '../../../../../hooks/useLumoActions';
import { useLumoFlags } from '../../../../../hooks/useLumoFlags';
import type { SearchItem, ToolCallName } from '../../../../../lib/toolCall/types';
import {
    findToolResultForCall,
    getMessageBlocks,
    getMessageContent,
    messagesEqualForRendering,
} from '../../../../../messageHelpers';
import { useIsGuest } from '../../../../../providers/IsGuestProvider';
import { useWebSearch } from '../../../../../providers/WebSearchProvider';
import type { ContentBlock, Message, MessageUsage, RetryStrategy, SiblingInfo } from '../../../../../types';
import { Role } from '../../../../../types-api';
import { isEmailLink } from '../../../../../util/emailLinks';
import { sendMessageCopyEvent } from '../../../../../util/telemetry';
import { isTrustedProtonLink, openTrustedLink } from '../../../../../util/trustedLinks';
import LumoButton from '../../../../Buttons/LumoButton';
import { ReferenceFilesButton } from '../../../../Files';
import LumoAvatar from '../../../../LumoAvatar/LumoAvatar/LumoAvatar';
import { LumoIcon } from '../../../../LumoIcon/LumoIcon';
import AssistantFeedbackModal from '../../../../Modals/AssistantFeedbackModal';
import EmailWarningModal from '../../../../Modals/EmailWarningModal';
import LinkWarningModal from '../../../../Modals/LinkWarningModal';
import SiblingSelector from '../../../../SiblingSelector';
import { ArtifactChip } from '../../../artifact/ArtifactChip';
import { ArtifactChipLoading } from '../../../artifact/ArtifactChipLoading';
import { useArtifactContext } from '../../../artifact/ArtifactContext';
import { getToolCallNameFromBlock, isArtifactGenerationLoading } from '../../../artifact/artifactGenerationState';
import {
    CREATE_ARTIFACT_NAME_PATTERN,
    CREATE_ARTIFACT_TOOL_NAME,
    extractCompleteArtifactsFromBlocks,
    getCompleteArtifactBlocksKey,
} from '../../../artifact/createArtifactTool';
import type { ParsedArtifact } from '../../../artifact/parseArtifacts';
import LumoCopyButton from '../actionToolbar/LumoCopyButton';
import { AskUserQuestionsToolMessage } from '../askUserQuestions/AskUserQuestionsToolMessage';
import { isAskUserQuestionsInvalidArgumentsBlock } from '../askUserQuestions/shouldShowAskUserQuestionsSkeleton';
import { CreateScheduleToolMessage } from '../createSchedule/CreateScheduleToolMessage';
import { SourcesButton } from '../toolCall/SourcesBlock';
import { extractSearchResults, parseToolCallBlock } from '../toolCall/toolCallUtils';
import { AnswerNowNotice } from './AnswerNowNotice';
import { SuggestedQuestions } from './SuggestedQuestions';
import { RenderBlocks } from './toolCallTimeline/RenderBlocks';

import './AssistantMessage.scss';

const ENABLE_DEBUG_INFO = false;

interface AssistantActionToolbarProps {
    message: Message;
    isFinishedGenerating: boolean;
    siblingInfo: SiblingInfo;
    handleRegenerate: (retryStrategy?: RetryStrategy, customInstructions?: string) => void;
    generationFailed: boolean;
    results: SearchItem[] | null;
    onToggleMessageSource: () => void;
    messageChain: Message[];
    onToggleFilesManagement: (message?: Message) => void;
    markdownContainerRef: React.MutableRefObject<HTMLDivElement | null>;
    onRetryPanelToggle?: (messageId: string, show: boolean, buttonRef?: HTMLElement) => void;
    retryButtonRef: React.RefObject<HTMLButtonElement | null>;
    isLastMessage: boolean;
    isGenerating: boolean;
    toolCallName?: ToolCallName | 'create_artifact';
    isWaitingForMax: boolean;
}

const AssistantActionToolbar = ({
    message,
    isFinishedGenerating,
    siblingInfo,
    generationFailed,
    results,
    onToggleMessageSource,
    messageChain,
    onToggleFilesManagement,
    markdownContainerRef,
    onRetryPanelToggle,
    retryButtonRef,
    isLastMessage,
    isGenerating,
    toolCallName,
    isWaitingForMax,
}: AssistantActionToolbarProps) => {
    const { isBlocked: isChatLimitBlocked } = useChatLimitGate();
    const isGuest = useIsGuest();
    const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
    const [happinessFeedbackSubmitted, setHappinessFeedbackSubmitted] = useState(false);
    const { showCopyNotification } = useCopyNotification(c('collider_2025:Notification').t`Copied to clipboard`);

    const isMessageEmpty = !message?.content || message?.content?.trim()?.length === 0;

    const handleCopy = () => {
        sendMessageCopyEvent();
        showCopyNotification();
    };

    return (
        <>
            <div className="flex flex-row flex-nowrap">
                {isLastMessage && (
                    <LumoAvatar
                        isGenerating={isGenerating && !isWaitingForMax}
                        toolCallName={isWaitingForMax ? undefined : toolCallName}
                    />
                )}
                <div
                    className={clsx([
                        'action-toolbar no-print w-full lumo-body-small',
                        'flex flex-row items-center flex-1 gap-3',
                        'justify-end items-center',
                    ])}
                >
                    <>
                        {!isGuest && !isWaitingForMax && (
                            <div className="flex flex-row flex-nowrap gap-3">
                                <AssistantFeedbackModal
                                    disabled={!isFinishedGenerating}
                                    setFeedbackSubmitted={setFeedbackSubmitted}
                                    feedbackSubmitted={feedbackSubmitted}
                                    message={message}
                                />
                            </div>
                        )}
                        {/* <div className="flex-1"></div> */}
                        <div className="flex flex-row flex-nowrap gap-3">
                            {!isWaitingForMax && (
                                <>
                                    <SiblingSelector siblingInfo={siblingInfo} />
                                    {results && <SourcesButton results={results} onClick={onToggleMessageSource} />}
                                    <ReferenceFilesButton
                                        messageChain={messageChain}
                                        message={message}
                                        onClick={onToggleFilesManagement}
                                    />
                                </>
                            )}
                            <LumoCopyButton
                                textToCopy={getMessageContent(message)}
                                containerRef={markdownContainerRef}
                                onSuccess={handleCopy}
                                disabled={!isFinishedGenerating || generationFailed || isMessageEmpty}
                                className="lumo-no-copy"
                                shape="ghost"
                            />
                            <LumoButton
                                buttonRef={retryButtonRef}
                                className="lumo-no-copy"
                                shape="ghost"
                                iconName="RefreshCw"
                                title={c('collider_2025:Action').t`Regenerate`}
                                tooltipPlacement="top"
                                onClick={() => {
                                    if (onRetryPanelToggle && retryButtonRef.current) {
                                        onRetryPanelToggle(message.id, true, retryButtonRef.current);
                                    }
                                }}
                                disabled={isGenerating || !isFinishedGenerating || isChatLimitBlocked}
                            />
                        </div>
                    </>
                </div>
            </div>
            {!isGuest && (
                <AssistantFeedbackModal
                    message={message}
                    disabled={false}
                    feedbackSubmitted={happinessFeedbackSubmitted}
                    setFeedbackSubmitted={setHappinessFeedbackSubmitted}
                    happinessPromptEligible={
                        // Recovery bookkeeping can briefly make the conversation busy after this answer completes.
                        isLastMessage && message.status === 'succeeded'
                    }
                />
            )}
        </>
    );
};

interface AssistantMessageProps {
    isLoading?: boolean;
    isRunning: boolean;
    message: Message;
    siblingInfo: SiblingInfo;
    messageChainRef: React.MutableRefObject<HTMLDivElement | null>;
    sourcesContainerRef: React.MutableRefObject<HTMLDivElement | null>;
    handleRegenerateMessage: HandleRegenerateMessage;
    isLastMessage?: boolean;
    handleOpenSources: (message: Message) => void;
    handleOpenFiles: (message?: Message) => void;
    messageChain: Message[];
    isGenerating: boolean;
    onToggleMessageSource: (message: Message) => void;
    onToggleFilesManagement: (message?: Message) => void;
    onRetryPanelToggle?: (messageId: string, show: boolean, buttonRef?: HTMLElement) => void;
}

// Add CSS to enforce consistent message width
// const messageContainerStyle = {
//     minWidth: '100%',
//     width: '100%',
//     maxWidth: '100%',
//     boxSizing: 'border-box' as const,
// };

function DebugInfo(props: {
    isLoading: boolean;
    hasToolCall: boolean;
    blocks: ContentBlock[];
    searchResults: SearchItem[];
    usage?: MessageUsage;
}) {
    if (!ENABLE_DEBUG_INFO) {
        return null;
    }
    const { usage } = props;
    return (
        <div className="p-2 border radius-8" style={{ fontFamily: 'monospace' }}>
            <p className="mb-1 lumo-color-glyph-mid">DEBUG INFO</p>
            <p className="m-0 lumo-color-glyph-mid">isLoading: {JSON.stringify(props.isLoading)}</p>
            <p className="m-0 lumo-color-glyph-mid">hasToolCall: {JSON.stringify(props.hasToolCall)}</p>
            <p className="break-all m-0 lumo-color-glyph-mid">blocks: {JSON.stringify(props.blocks.length)}</p>
            <p className="m-0 lumo-color-glyph-mid">searchResults: {JSON.stringify(props.searchResults !== null)}</p>
            {usage ? (
                <p className="break-all m-0 lumo-color-glyph-mid">
                    usage: prompt={usage.promptTokens ?? '—'} completion={usage.completionTokens ?? '—'} total=
                    {usage.totalTokens ?? '—'} files={usage.ctxFilesTokenEstimate ?? '—'} baseline=
                    {usage.promptTokens !== undefined ? usage.promptTokens - (usage.ctxFilesTokenEstimate ?? 0) : '—'}
                </p>
            ) : (
                <p className="m-0 lumo-color-glyph-mid">usage: none</p>
            )}
        </div>
    );
}

interface AssistantMessageArtifactSectionProps {
    completeArtifacts: ParsedArtifact[];
    isGenerating: boolean;
    isLastMessage: boolean;
    messageId: string;
    showArtifactGenerationLoading: boolean;
}

const AssistantMessageArtifactSection = ({
    completeArtifacts,
    isGenerating,
    isLastMessage,
    messageId,
    showArtifactGenerationLoading,
}: AssistantMessageArtifactSectionProps) => {
    const { resetPanelUserClosed } = useArtifactContext();
    const hasArtifacts = completeArtifacts.length > 0;

    const wasGeneratingRef = useRef(isGenerating);
    useEffect(() => {
        const generationStarted = !wasGeneratingRef.current && isGenerating;
        wasGeneratingRef.current = isGenerating;

        if (isLastMessage && generationStarted) {
            resetPanelUserClosed();
        }
    }, [isLastMessage, isGenerating, resetPanelUserClosed]);

    if (!showArtifactGenerationLoading && !hasArtifacts) {
        return null;
    }

    return (
        <div className="flex flex-column gap-1 mt-1">
            {showArtifactGenerationLoading && !hasArtifacts && <ArtifactChipLoading />}
            {completeArtifacts.map((artifact) => {
                return <ArtifactChip key={`${artifact.id}-${messageId}`} artifact={artifact} messageId={messageId} />;
            })}
        </div>
    );
};

const AssistantMessage = ({
    isLoading,
    isRunning: _isRunning,
    message,
    siblingInfo,
    messageChainRef: _messageChainRef,
    sourcesContainerRef,
    handleRegenerateMessage,
    isLastMessage = false,
    handleOpenSources,
    handleOpenFiles,
    messageChain,
    isGenerating,
    onRetryPanelToggle,
}: AssistantMessageProps) => {
    const { isWebSearchButtonToggled } = useWebSearch();
    const isFinishedGenerating = message?.status !== undefined;
    const generationFailed = message.status === 'failed';
    const doNotShowEmptyMessage = isGenerating;
    const [{ data: linkWarningUrl, ...linkWarningModalProps }, openLinkWarningModal, renderLinkWarningModal] =
        useModalStateWithData<string>();
    const [{ data: emailWarningUrl, ...emailWarningModalProps }, openEmailWarningModal, renderEmailWarningModal] =
        useModalStateWithData<string>();
    const markdownContainerRef = useRef<HTMLDivElement>(null);
    const retryButtonRef = useRef<HTMLButtonElement>(null);

    const showNextPromptSuggestionEnabled = useFlag('LumoShowNextPromptSuggestions');
    const { artifactsView: isArtifactsViewFlagEnabled } = useLumoFlags();

    // Get blocks for interleaved rendering
    const blocks = useMemo(
        () => getMessageBlocks(message),
        [message.blocks, message.content, message.toolCall, message.toolResult]
    );
    const hasContent = blocks.length > 0;

    // Extract create_artifact tool calls directly from the structured blocks — no text parsing.
    // In practice arguments arrive as a parsed object in one shot (see DESIGN.md); partial
    // string arguments are ignored until JSON completes.
    const artifactBlocksKey = useMemo(() => {
        return getCompleteArtifactBlocksKey(blocks);
    }, [blocks]);
    const completeArtifacts = useMemo(() => {
        return extractCompleteArtifactsFromBlocks(blocks);
    }, [artifactBlocksKey, blocks]);

    const hasArtifacts = completeArtifacts.length > 0;

    const parentUserMessage = useMemo(() => {
        if (!message.parentId) {
            return undefined;
        }

        const parent = messageChain.find((entry) => {
            return entry.id === message.parentId;
        });

        if (!parent || parent.role !== Role.User) {
            return undefined;
        }

        return parent;
    }, [message.parentId, messageChain]);

    const showArtifactGenerationLoading =
        isArtifactsViewFlagEnabled &&
        isArtifactGenerationLoading({
            isGenerating,
            isLastMessage,
            completeArtifacts,
            blocks,
            parentUserMessage,
        });

    // Hide tool calls and results rendered by dedicated UI outside the generic timeline:
    // - create_schedule: schedule draft.
    // - create_artifact: artifact chip, failure notice or stopped response.
    // - ask_user_questions with invalid arguments: an internal retry, so only the corrected call shows its step.
    const { hiddenToolBlocks, showArtifactFailure } = useMemo(() => {
        const hiddenBlocks = new Set<ContentBlock>();
        let hasArtifactCall = false;
        for (const block of blocks) {
            if (block.type !== 'tool_call') continue;

            const name = getToolCallNameFromBlock(block);
            const result = findToolResultForCall(blocks, block);
            const isArtifactTool =
                isArtifactsViewFlagEnabled &&
                (hasArtifacts || isFinishedGenerating) &&
                (name === CREATE_ARTIFACT_TOOL_NAME ||
                    (!name && !block.toolCall && CREATE_ARTIFACT_NAME_PATTERN.test(block.content)));
            if (isArtifactTool) hasArtifactCall = true;
            const isInvalidAskUserQuestions =
                name === ASK_USER_QUESTIONS_TOOL_NAME &&
                result !== undefined &&
                isAskUserQuestionsInvalidArgumentsBlock(result);
            if (name !== CREATE_SCHEDULE_TOOL_NAME && !isArtifactTool && !isInvalidAskUserQuestions) {
                continue;
            }

            hiddenBlocks.add(block);
            if (result) hiddenBlocks.add(result);
        }
        return {
            hiddenToolBlocks: hiddenBlocks,
            showArtifactFailure: hasArtifactCall && !hasArtifacts && !message.stoppedByUser,
        };
    }, [blocks, hasArtifacts, isArtifactsViewFlagEnabled, isFinishedGenerating, message.stoppedByUser]);

    // Extract search results for legacy sources button
    const searchResults = useMemo(() => extractSearchResults(blocks), [blocks]);

    // Check if any block is a tool call (for loading state)
    const hasToolCall = blocks.some((b) => b.type === 'tool_call');
    const lastToolCall = blocks.findLast((b) => b.type === 'tool_call');
    const lastToolCallParsed = lastToolCall?.type === 'tool_call' ? parseToolCallBlock(lastToolCall) : null;
    const lastToolCallName = (() => {
        if (lastToolCallParsed?.name) {
            return lastToolCallParsed.name;
        }

        if (!lastToolCall) {
            return undefined;
        }

        const rawName = getToolCallNameFromBlock(lastToolCall);
        if (rawName === CREATE_ARTIFACT_TOOL_NAME) {
            return CREATE_ARTIFACT_TOOL_NAME;
        }

        return undefined;
    })();

    const handleLinkClick = useCallback(
        (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
            e.preventDefault();

            if (isTrustedProtonLink(href)) {
                openTrustedLink(href);
                return;
            }

            if (isEmailLink(href)) {
                openEmailWarningModal(href);
            } else if (isTauriApp) {
                // Lumo desktop confirms links leaving Proton with a native dialog.
                window.open(href, '_blank', 'noopener,noreferrer');
            } else {
                openLinkWarningModal(href);
            }
        },
        [openLinkWarningModal, openEmailWarningModal]
    );

    const onToggleMessageSource = useCallback(() => {
        handleOpenSources(message);
    }, [handleOpenSources, message]);

    const handleRegenerate = useCallback(
        (retryStrategy: RetryStrategy = 'simple', customInstructions?: string) => {
            void handleRegenerateMessage(message, isWebSearchButtonToggled, retryStrategy, customInstructions);
        },
        [handleRegenerateMessage, message, isWebSearchButtonToggled]
    );

    // Hide message if it's loading and truly empty, except the last message while
    // generating — show the bubble immediately so the user gets feedback before
    // the first streamed token arrives.
    const shouldShow = !isLoading || hasContent || hasToolCall || (isGenerating && isLastMessage);

    const shouldShowNextPromptSuggestions =
        showNextPromptSuggestionEnabled && isLastMessage && isFinishedGenerating && !generationFailed;

    const isWaitingForMax = isGenerating && message.answerNowPrompt !== undefined;
    const actionToolbar = (
        <AssistantActionToolbar
            message={message}
            isFinishedGenerating={isFinishedGenerating}
            handleRegenerate={handleRegenerate}
            siblingInfo={siblingInfo}
            generationFailed={generationFailed}
            results={searchResults}
            onToggleMessageSource={onToggleMessageSource}
            messageChain={messageChain}
            onToggleFilesManagement={(filterMessage) => handleOpenFiles(filterMessage)}
            markdownContainerRef={markdownContainerRef}
            onRetryPanelToggle={onRetryPanelToggle}
            retryButtonRef={retryButtonRef}
            isLastMessage={isLastMessage}
            isGenerating={isGenerating}
            toolCallName={lastToolCallName}
            isWaitingForMax={isWaitingForMax}
        />
    );

    return (
        <>
            <div className="gap-2 relative w-full">
                {shouldShow && (
                    <div
                        className="assistant-msg-container flex flex-row flex-nowrap w-full p-bg-norm radius-16"
                        style={{
                            '--min-h-custom': '62px',
                        }}
                    >
                        <div className="w-full flex *:min-size-auto flex-nowrap items-start flex-column gap-2">
                            {isLastMessage && (
                                <AnswerNowNotice
                                    prompt={isWaitingForMax ? message.answerNowPrompt : undefined}
                                    conversationId={message.conversationId}
                                />
                            )}
                            <DebugInfo
                                isLoading={isLoading || false}
                                hasToolCall={hasToolCall}
                                blocks={blocks}
                                searchResults={searchResults ?? []}
                                usage={message.usage}
                            />
                            {isLoading && !hasToolCall && !isGenerating ? (
                                <div className="w-full pt-1" style={{ minHeight: '2em' }}>
                                    <div className="rectangle-skeleton keep-motion"></div>
                                </div>
                            ) : isWaitingForMax &&
                              !(hasContent || message.reasoning || hasToolCall || message.stoppedByUser) ? (
                                <div className="w-full">{actionToolbar}</div>
                            ) : (
                                <div className="w-full" style={{ minHeight: '2em' }}>
                                    {hasContent ||
                                    doNotShowEmptyMessage ||
                                    message.reasoning ||
                                    hasToolCall ||
                                    message.stoppedByUser ? (
                                        <>
                                            <RenderBlocks
                                                blocks={blocks}
                                                hiddenToolBlocks={hiddenToolBlocks}
                                                message={message}
                                                isGenerating={isGenerating}
                                                isLastMessage={isLastMessage}
                                                handleLinkClick={handleLinkClick}
                                                sourcesContainerRef={sourcesContainerRef}
                                                messageContentContainerRef={markdownContainerRef}
                                                reasoning={message.reasoning}
                                            />
                                            {isLastMessage && isDesktopEnvironment() && (
                                                <CreateScheduleToolMessage
                                                    blocks={blocks}
                                                    isGenerating={isGenerating}
                                                />
                                            )}
                                            {isLastMessage && (
                                                <AskUserQuestionsToolMessage
                                                    blocks={blocks}
                                                    isGenerating={isGenerating}
                                                />
                                            )}
                                            {showArtifactFailure && (
                                                <output className="lumo-no-copy block px-1 py-2 lumo-body-medium">
                                                    {c('collider_2025:Error')
                                                        .t`${LUMO_SHORT_APP_NAME} couldn’t update the canvas. Regenerate this response to try again.`}
                                                </output>
                                            )}
                                            {isArtifactsViewFlagEnabled && (
                                                <AssistantMessageArtifactSection
                                                    completeArtifacts={completeArtifacts}
                                                    isGenerating={isGenerating}
                                                    isLastMessage={isLastMessage}
                                                    messageId={message.id}
                                                    showArtifactGenerationLoading={showArtifactGenerationLoading}
                                                />
                                            )}
                                        </>
                                    ) : (
                                        <EmptyMessage />
                                    )}

                                    {actionToolbar}

                                    {shouldShowNextPromptSuggestions && message.suggestedQuestions && (
                                        <SuggestedQuestions questions={message.suggestedQuestions} />
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}
                {isLastMessage && isFinishedGenerating && (
                    <div className="w-full lumo-body-small text-right lumo-color-glyph-mid">
                        {c('collider_2025:Info').t`Conversation encrypted`}
                    </div>
                )}
                {/* <p>{message?.content}</p>
                <p>{message.toolCall}</p>
                <p>{message.toolResult}</p> */}
            </div>

            {renderEmailWarningModal && emailWarningUrl !== undefined && (
                <EmailWarningModal {...emailWarningModalProps} url={emailWarningUrl} />
            )}
            {renderLinkWarningModal && linkWarningUrl !== undefined && (
                <LinkWarningModal {...linkWarningModalProps} url={linkWarningUrl} />
            )}
        </>
    );
};

const EmptyMessage = () => (
    <>
        <div className="flex flex-row items-center gap-2 px-1 py-2 lumo-color-glyph-mid">
            <LumoIcon name="Info" size={16} />
            <p className="lumo-body-small">{c('collider_2025:Info').t`This message is empty. Sorry about that.`}</p>
        </div>
    </>
);

// Memoize to prevent unnecessary re-renders
export default memo(AssistantMessage, (prevProps, nextProps) => {
    return (
        messagesEqualForRendering(prevProps.message, nextProps.message) &&
        prevProps.message.suggestedQuestions?.length === nextProps.message.suggestedQuestions?.length &&
        prevProps.isGenerating === nextProps.isGenerating &&
        prevProps.isLastMessage === nextProps.isLastMessage
    );
});
