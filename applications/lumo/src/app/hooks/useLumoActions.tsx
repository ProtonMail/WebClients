import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { useHandler } from '@proton/hooks/useHandler';
import { isDesktopEnvironment } from '@proton/lumo-api-client/core/desktop-tools';
import { GenerationInterruptedError, ToolRetryConfirmationRequiredError } from '@proton/lumo-api-client/core/recovery';
import type { User } from '@proton/shared/lib/interfaces/User';

import { buildArtifactActionLlmPrompt } from '../components/Conversation/artifact/artifactActionPrompts';
import { messageHasCreateArtifactToolCall } from '../components/Conversation/artifact/artifactGenerationState';
import { markArtifactTelemetryLiveMessage } from '../components/Conversation/artifact/artifactVersionTelemetry';
import { CREATE_ARTIFACT_TOOL_NAME } from '../components/Conversation/artifact/createArtifactTool';
import type { ArtifactType } from '../components/Conversation/artifact/parseArtifacts';
import {
    formatPersonalization,
    regenerateMessage,
    retrySendMessage,
    sendMessage,
} from '../components/Conversation/helper';
import type { AesGcmCryptoKey } from '../crypto/types';
import { formatAskUserQuestionsToolResponseForModel } from '../features/client-tools/askUserQuestionsTool/askUserQuestionsTool';
import { formatCreateScheduleToolResponseForModel } from '../features/client-tools/createScheduleTool/createScheduleTool';
import { useLumoPlan } from '../hooks/useLumoPlan';
import { addContextToMessages, fillAttachmentData } from '../llm/attachments';
import { addToolCallBlock, addToolResultBlock } from '../messageHelpers';
import { buildLinearChain } from '../messageTree';
import { useGhostChat } from '../providers/GhostChatProvider';
import { useIsGuest } from '../providers/IsGuestProvider';
import { useModelTier } from '../providers/ModelTierProvider';
import { useLumoDispatch, useLumoSelector } from '../redux/hooks';
import {
    selectAttachments,
    selectAttachmentsBySpaceId,
    selectContextFilters,
    selectConversationById,
    selectMessageAttachmentIds,
} from '../redux/selectors';
import { clearProvisionalAttachments, upsertAttachment } from '../redux/slices/core/attachments';
import type { MessageMap } from '../redux/slices/core/messages';
import { addMessage, createDate, newMessageId, pushMessageRequest } from '../redux/slices/core/messages';
import type { ConversationError } from '../redux/slices/meta/errors';
import { useActionErrorHandler } from '../services/errors/useActionErrorHandler';
import {
    clearFileAnalysisLimitNotice,
    isFileAnalysisLimitError,
    setFileAnalysisLimitNotice,
} from '../services/fileAnalysisAllowance';
import { SEND_PAGE_IMAGES_MAX_WAIT_MS, ensureRecentPdfPageImages } from '../services/files/pdfPageImages';
import { cancelConversationGeneration, isAbortError } from '../services/generation/abortGeneration';
import {
    OPERATION_IN_PROGRESS_MESSAGE,
    USER_STOP_ABORT_REASON,
    generationRegistry,
} from '../services/generation/generationRegistry';
import { SearchService } from '../services/search/searchService';
import type {
    ActionParams,
    ArtifactActionMeta,
    Attachment,
    ConversationId,
    CreateScheduleToolResponse,
    ErrorContext,
    ImageGenerationOptions,
    Message,
    QuestionAnswer,
    RetryStrategy,
    Space,
    SpaceId,
} from '../types';
import { ConversationStatus, Role, SpaceType, getSpaceDek } from '../types';
import {
    fillAttachmentFromSearchIndex,
    refreshAttachmentFromSearchIndex,
    resolveReferencedFilesForSend,
} from '../util/resolveProjectFiles';
import { sendMessageGenerationAbortedEvent, sendMessageSendEvent, sendNewMessageDataEvent } from '../util/telemetry';
import { useChatLimitGate } from './useChatLimitGate';
import { useConversationErrors } from './useConversationErrors';
import { useConversationState } from './useConversationState';
import { useLumoFlags } from './useLumoFlags';
import { usePersonalization } from './usePersonalization';
import usePreferredSiblings from './usePreferredSiblings';
import { useMessagesLimitStatus } from './useResourceLimitStatus';
import { useRestoreConversationAttachments } from './useRestoreConversationAttachments';

// Constants
const OPERATION_MESSAGES = {
    NO_USER_MESSAGE_FOR_RETRY: 'No user message found for retry',
    NO_PARENT_EXISTS: 'No parent exists',
    NO_PARENT_MESSAGE: 'Message to regenerate has no parent',
    SPACE_ID_REQUIRED: 'Space ID is required for regeneration',
    MISSING_SPACE_OR_CONVERSATION: 'Cannot retry: missing space or conversation ID',
} as const;

interface Props {
    user: User | undefined;
    conversationId: ConversationId;
    space?: Space;
    messageMap: MessageMap;
    provisionalAttachments: Attachment[]; //added attachments that have not been submitted yet and do not have associated messageId
    navigateCallback: (conversationId: ConversationId) => void;
}

export type HandleSendMessage = (
    newMessage: string,
    isWebSearchButtonToggled: boolean,
    imageOptions?: ImageGenerationOptions,
    isFromQueryParam?: boolean,
    artifactRevisionTargetId?: string,
    onAccepted?: () => void,
    waitForLock?: AbortSignal
) => Promise<void>;
export type HandleSendCreateScheduleToolResponse = (
    createScheduleToolResponse: CreateScheduleToolResponse,
    isWebSearchButtonToggled: boolean
) => Promise<void>;
export type HandleSendAskUserQuestionsToolResponse = (
    answers: QuestionAnswer[],
    isWebSearchButtonToggled: boolean
) => Promise<void>;
export type HandleSendArtifactAction = (meta: ArtifactActionMeta, isWebSearchButtonToggled: boolean) => Promise<void>;
export type HandleRegenerateMessage = (
    message: Message,
    isWebSearchButtonToggled: boolean,
    retryStrategy?: RetryStrategy,
    customInstructions?: string
) => Promise<void>;
export type HandleEditMessage = (
    originalMessage: Message,
    newContent: string,
    isWebSearchButtonToggled: boolean,
    onAccepted?: () => void
) => Promise<void>;
export type HandleSaveManualArtifactEdit = (params: {
    artifactId: string;
    artifactType: ArtifactType;
    artifactTitle: string;
    newContent: string;
}) => void;

export const useLumoActions = ({
    user,
    conversationId,
    space,
    messageMap,
    provisionalAttachments,
    navigateCallback,
}: Props) => {
    const dispatch = useLumoDispatch();
    const api = useApi();
    const { createNotification } = useNotifications();
    const messageChainRef = useRef<HTMLDivElement | null>(null);
    const { preferredSiblings, preferSibling, getSiblingInfo } = usePreferredSiblings(messageMap);
    const { hasConversationErrors, clearErrors } = useConversationErrors(conversationId);
    const { isBlocked: isChatLimitBlocked, ensureTierError } = useChatLimitGate();
    const { isAtLimit: isMessageLimitReached } = useMessagesLimitStatus(conversationId);
    const {
        answerNow: ffAnswerNow,
        smoothRendering: ffSmoothRendering,
        resumableGeneration: ffResumableGeneration,
        externalTools: ffExternalTools,
        imageTools: ffImageTools,
        memory: ffMemory,
        artifactsView: ffArtifactsView,
        artifactSlides: ffArtifactSlides,
        askUserQuestionsTool: ffAskUserQuestionsTool,
        retrievalTools: ffRetrievalTools,
        createScheduleTool: ffCreateScheduleTool,
        schedules: ffSchedules,
        visualizationInstructions: ffVisualizationInstructions,
        skills: ffSkills,
    } = useLumoFlags();
    const contextFilters = useLumoSelector(selectContextFilters);
    const conversation = useLumoSelector(selectConversationById(conversationId));
    const allAttachments = useLumoSelector(selectAttachments);
    const messageAttachmentIds = useLumoSelector(selectMessageAttachmentIds);
    const lumoUserSettings = useLumoSelector((state) => state.lumoUserSettings);
    const { handleActionError } = useActionErrorHandler();
    const { personalization } = usePersonalization();
    const attachmentMap = useLumoSelector(selectAttachmentsBySpaceId(space?.id));

    // Custom hooks
    const { isGhostChatMode: isGhostMode } = useGhostChat();
    const isGuest = useIsGuest();
    const { hasLumoPlus } = useLumoPlan();
    const { isThinkingEnabled, modelTier } = useModelTier();
    const { ensureConversationAndSpace } = useConversationState({
        conversationId,
        spaceId: space?.id,
    });
    // Generation lifecycle is owned by an app-level registry (keyed by conversation id) rather
    // than by this component. This lets an in-flight generation survive navigation/unmount; it is
    // only cancelled on an explicit user stop. "In progress" is scoped to the current conversation.
    const isOperationInProgress = () => !!conversationId && generationRegistry.isInProgress(conversationId);

    const messageChain = buildLinearChain(messageMap, null, preferredSiblings);

    const spaceId = space?.id;
    const attachmentRestore = useRestoreConversationAttachments(messageChain, spaceId, contextFilters, messageMap);
    const draftScope = JSON.stringify([conversationId, spaceId, provisionalAttachments.map(({ id }) => id)]);
    const sendScope = JSON.stringify([draftScope, messageChain.at(-1)?.id]);
    const deferredSend = useRef<
        | {
              scope: string;
              params: ActionParams;
              onAccepted?: () => void;
              waitForLock?: AbortSignal;
              settle?: (result?: Promise<void>) => void;
          }
        | undefined
    >(undefined);

    const cancelDeferredSend = useCallback(() => {
        const queued = deferredSend.current;
        deferredSend.current = undefined;
        queued?.settle?.();
    }, []);
    useEffect(() => cancelDeferredSend, [cancelDeferredSend]);

    /**
     * Fill shallow provisional attachments from the search index at send time.
     * Content for all indexed files (local and Drive) is resolved through the index.
     */
    const fillShallowProvisionals = async (
        attachments: Attachment[],
        messageContent: string,
        projectSpaceId?: SpaceId
    ): Promise<Attachment[]> => {
        const userId = user?.ID;
        if (!userId) {
            return attachments;
        }

        const searchService = SearchService.get(userId);
        await searchService.ensureManifestReady();

        return attachments.map((att) =>
            fillAttachmentFromSearchIndex(att, searchService, projectSpaceId, messageContent)
        );
    };

    // Helper to load and deduplicate attachments from message history
    const loadAttachments = async (
        messages: Message[],
        user: User | undefined,
        spaceDek: AesGcmCryptoKey | undefined
    ): Promise<Attachment[]> => {
        const allAttachments: Attachment[] = [];
        const seenIds = new Set<string>();

        for (const message of messages) {
            if (message.attachments && message.attachments.length > 0) {
                console.log(
                    `Loading attachments for message ${message.id}] (content=${message.content?.slice(50)}`,
                    message.attachments
                );
                // Filter out already-seen attachments to avoid redundant loading
                const unseenAttachments = message.attachments.filter(
                    (a) => !seenIds.has(a.id) && !attachmentRestore.shouldOmit(a.id)
                );

                if (unseenAttachments.length > 0) {
                    const filled = await fillAttachmentData(
                        unseenAttachments,
                        attachmentMap,
                        user,
                        spaceDek,
                        space?.id
                    );
                    allAttachments.push(...filled);

                    // Mark as seen
                    filled.forEach((a) => seenIds.add(a.id));
                }
            }
        }

        await ensureRecentPdfPageImages(allAttachments, { maxWaitMs: SEND_PAGE_IMAGES_MAX_WAIT_MS });

        console.log('all attachments:', allAttachments);

        return allAttachments;
    };

    const handleSendAction = async (
        actionParams: ActionParams,
        conversationId: ConversationId,
        spaceId: SpaceId,
        spaceDek: AesGcmCryptoKey | undefined,
        signal: AbortSignal,
        onUserMessageAdded?: () => void
    ) => {
        const {
            newMessageContent,
            isWebSearchButtonToggled,
            imageOptions,
            artifactAction,
            askUserQuestionsToolResponse,
            createScheduleToolResponse,
            artifactRevisionTargetId,
            isFromQueryParam,
        } = actionParams;

        if (!newMessageContent?.trim() && provisionalAttachments.length === 0) return;

        const enableExternalTools = ffExternalTools && isWebSearchButtonToggled;
        const enableImageTools = ffImageTools;
        const enableSmoothing = ffSmoothRendering;

        const messagesWithContext = await addContextToMessages(messageChain, user, spaceDek);
        const historyAttachments = await loadAttachments(messagesWithContext, user, spaceDek);

        // Fill @mention provisional attachments from the search index.
        let filledAttachments = await fillShallowProvisionals(provisionalAttachments, newMessageContent ?? '', spaceId);

        // Refresh from the live search index and resolve text-only @mentions.
        if (user?.ID) {
            const searchService = SearchService.get(user.ID);
            await searchService.ensureManifestReady();
            filledAttachments = filledAttachments.map((att) =>
                refreshAttachmentFromSearchIndex(att, searchService, spaceId, newMessageContent ?? '')
            );
            const referencedAttachments = await resolveReferencedFilesForSend(
                newMessageContent ?? '',
                filledAttachments,
                user.ID,
                spaceId,
                historyAttachments
            );
            if (referencedAttachments.length > 0) {
                filledAttachments = [...filledAttachments, ...referencedAttachments];
            }
        }

        // Write resolved content back to Redux so the attachment chip shows "preview" content
        // when the user clicks it on the sent message. Mark sent @mention files so they survive
        // clearProvisionalAttachments.
        for (const att of filledAttachments) {
            const wasProvisional = provisionalAttachments.find((p) => p.id === att.id);
            const needsPersist =
                att.markdown && (!wasProvisional?.markdown || att.conversationContext || att.driveNodeId);
            if (needsPersist) {
                dispatch(
                    upsertAttachment({
                        ...att,
                        conversationContext: att.conversationContext ?? !att.spaceId,
                    })
                );
            }
        }

        const allConversationAttachments = [...historyAttachments, ...filledAttachments];

        await dispatch(
            sendMessage({
                applicationContext: {
                    api,
                    signal,
                },
                newMessageData: {
                    content: newMessageContent ?? '',
                    attachments: filledAttachments,
                    ...(artifactAction && { artifactAction }),
                    ...(askUserQuestionsToolResponse && { askUserQuestionsToolResponse }),
                    ...(createScheduleToolResponse && { createScheduleToolResponse }),
                    ...(artifactRevisionTargetId && { artifactRevisionTargetId }),
                },
                conversationContext: {
                    spaceId,
                    conversationId,
                    allConversationAttachments,
                    messageChain: messagesWithContext,
                    contextFilters,
                },
                uiContext: {
                    enableAskUserQuestionsTool: ffAskUserQuestionsTool,
                    enableRetrievalTools: ffRetrievalTools,
                    enableCreateScheduleTool: ffSchedules && ffCreateScheduleTool && isDesktopEnvironment(),
                    enableGenerationRecovery: ffResumableGeneration,
                    enableExternalTools,
                    enableImageTools,
                    enableReasoning: isThinkingEnabled,
                    enableAnswerNow: ffAnswerNow,
                    modelTier,
                    navigateCallback,
                    onUserMessageAdded,
                    enableSmoothing,
                    isGhostMode,
                    imageAspectRatio: imageOptions?.aspectRatio,
                    canvasModeActive: false,
                    isFromQueryParam,
                },
                settingsContext: {
                    personalization,
                    isMemoryFeatureEnabled: ffMemory,
                    isArtifactsViewFeatureEnabled: ffArtifactsView,
                    isArtifactSlidesFeatureEnabled: ffArtifactSlides,
                    hasLumoPlus,
                    isVisualizationInstructionsFeatureEnabled: ffVisualizationInstructions,
                    isGuestUser: isGuest,
                    isSkillsFeatureEnabled: ffSkills,
                },
            })
        );

        // Clear composer provisionals now that the message has been sent.
        // Preserve attachments bound to messages (e.g. @mentioned Drive files).
        dispatch(
            clearProvisionalAttachments({
                preserveIds: [...messageAttachmentIds, ...filledAttachments.map((a) => a.id)],
            })
        );
    };

    const handleRetryAction = async (
        finalConversationId: ConversationId,
        finalSpaceId: SpaceId,
        spaceDek: AesGcmCryptoKey | undefined,
        signal: AbortSignal,
        isWebSearchButtonToggled: boolean
    ) => {
        // For retry, find the last user message in the conversation and reuse it
        const lastUserMessage = messageChain
            .slice()
            .reverse()
            .find((msg) => msg.role === Role.User);

        if (!lastUserMessage) {
            throw new Error(OPERATION_MESSAGES.NO_USER_MESSAGE_FOR_RETRY);
        }

        const parentMessageChain = buildLinearChain(messageMap, lastUserMessage.parentId, preferredSiblings);
        const messagesWithContext = await addContextToMessages(
            [...parentMessageChain, lastUserMessage],
            user,
            spaceDek
        );

        // Load all attachments from conversation history
        const historyAttachments = await loadAttachments(messagesWithContext, user, spaceDek);

        // Get personalization data for retry from saved user settings (not unsaved Redux state)
        // TODO can I delete this?
        const savedPersonalization = lumoUserSettings?.personalization;
        let personalizationPrompt: string | undefined;

        if (savedPersonalization?.enableForNewChats) {
            personalizationPrompt = formatPersonalization(savedPersonalization);
            console.log('Retry: Generated personalization prompt from saved settings:', personalizationPrompt);
        } else {
            console.log('Retry: Personalization not enabled or no saved personalization data');
        }

        // Get project instructions from space if this is a project conversation
        let projectInstructions: string | undefined;
        if (space?.spaceType === SpaceType.Project && space?.projectInstructions) {
            projectInstructions = space.projectInstructions;
        }

        await dispatch(
            retrySendMessage({
                applicationContext: {
                    api,
                    signal,
                },
                conversationContext: {
                    spaceId: finalSpaceId,
                    conversationId: finalConversationId,
                    allConversationAttachments: historyAttachments,
                    messageChain: messagesWithContext,
                    contextFilters,
                },
                projectContext: {
                    isProject: space?.spaceType === SpaceType.Project,
                    projectInstructions,
                    allAttachments,
                },
                uiContext: {
                    enableAskUserQuestionsTool: ffAskUserQuestionsTool,
                    enableRetrievalTools: ffRetrievalTools,
                    enableCreateScheduleTool: ffSchedules && ffCreateScheduleTool && isDesktopEnvironment(),
                    enableGenerationRecovery: ffResumableGeneration,
                    // Pin the freshly created assistant message so the regenerated answer is the
                    // one displayed. Without this, the new assistant is added as a hidden sibling
                    // of the failed attempt and the retry does nothing.
                    updateSibling: preferSibling,
                    enableExternalTools: isWebSearchButtonToggled && ffExternalTools,
                    enableReasoning: isThinkingEnabled,
                    enableAnswerNow: ffAnswerNow,
                    modelTier,
                    navigateCallback,
                    isGhostMode,
                    enableSmoothing: ffSmoothRendering,
                    enableImageTools: ffImageTools,
                },
                settingsContext: {
                    personalization,
                    isArtifactsViewFeatureEnabled: ffArtifactsView,
                    isArtifactSlidesFeatureEnabled: ffArtifactSlides,
                    isVisualizationInstructionsFeatureEnabled: ffVisualizationInstructions,
                    isGuestUser: isGuest,
                    isSkillsFeatureEnabled: ffSkills,
                },
                retryData: {
                    lastUserMessage,
                },
            })
        );
    };

    const handleEditAction = async (
        actionParams: ActionParams,
        conversationId: ConversationId,
        spaceId: SpaceId,
        originalMessage: Message,
        spaceDek: AesGcmCryptoKey | undefined,
        signal: AbortSignal
    ) => {
        const { newMessageContent, isWebSearchButtonToggled } = actionParams;
        if (!newMessageContent) {
            return;
        }

        const parentMessageChain = buildLinearChain(messageMap, originalMessage.parentId, preferredSiblings);
        const messagesWithContext = await addContextToMessages(parentMessageChain, user, spaceDek);

        // Load all attachments from conversation history and combine with edited message attachments
        const historyAttachments = await loadAttachments(messagesWithContext, user, spaceDek);
        const editedMessageAttachments = await fillAttachmentData(
            originalMessage.attachments ?? [],
            attachmentMap,
            user,
            spaceDek,
            space?.id
        );
        const allAttachments = [
            ...historyAttachments,
            ...editedMessageAttachments.filter((attachment) => !attachmentRestore.shouldOmit(attachment.id)),
        ];
        await ensureRecentPdfPageImages(editedMessageAttachments, { maxWaitMs: SEND_PAGE_IMAGES_MAX_WAIT_MS });

        await dispatch(
            sendMessage({
                applicationContext: {
                    api,
                    signal,
                },
                newMessageData: {
                    content: newMessageContent,
                    attachments: editedMessageAttachments,
                },
                conversationContext: {
                    spaceId: spaceId,
                    conversationId: conversationId,
                    allConversationAttachments: allAttachments,
                    messageChain: messagesWithContext,
                    contextFilters,
                },
                uiContext: {
                    enableAskUserQuestionsTool: ffAskUserQuestionsTool,
                    enableRetrievalTools: ffRetrievalTools,
                    enableCreateScheduleTool: ffSchedules && ffCreateScheduleTool && isDesktopEnvironment(),
                    enableGenerationRecovery: ffResumableGeneration,
                    isEdit: true,
                    editOriginalContent: originalMessage.content,
                    updateSibling: preferSibling,
                    enableExternalTools: isWebSearchButtonToggled && ffExternalTools,
                    enableImageTools: ffImageTools,
                    enableReasoning: isThinkingEnabled,
                    enableAnswerNow: ffAnswerNow,
                    modelTier,
                    navigateCallback,
                    enableSmoothing: ffSmoothRendering,
                    isGhostMode,
                },
                settingsContext: {
                    personalization,
                    isArtifactsViewFeatureEnabled: ffArtifactsView,
                    isArtifactSlidesFeatureEnabled: ffArtifactSlides,
                    isVisualizationInstructionsFeatureEnabled: ffVisualizationInstructions,
                    isGuestUser: isGuest,
                    isSkillsFeatureEnabled: ffSkills,
                },
            })
        );
    };

    // Function to add retry instructions based on strategy
    const getRetryInstructions = (strategy: RetryStrategy, customInstructions?: string): string => {
        switch (strategy) {
            case 'try_again':
                return 'Please try again with the same approach.';
            case 'add_details':
                return 'Please provide a more detailed and comprehensive response with additional information, examples, and explanations.';
            case 'more_concise':
                return 'Please provide a shorter, more concise response that focuses on the key points only.';
            case 'think_longer':
                return 'Please take more time to carefully consider your response. Think through the problem step by step and provide a more thoughtful, well-reasoned answer.';
            case 'custom':
                return customInstructions || 'Please improve your response based on the user feedback.';
            case 'simple':
            default:
                return '';
        }
    };

    const handleRegenerateAction = async (
        originalMessage: Message,
        spaceDek: AesGcmCryptoKey | undefined,
        signal: AbortSignal,
        isWebSearchButtonToggled: boolean,
        retryStrategy: RetryStrategy = 'simple',
        customInstructions?: string
    ) => {
        if (!originalMessage.parentId) {
            throw new Error(OPERATION_MESSAGES.NO_PARENT_EXISTS);
        }

        const parentMessage = messageMap[originalMessage.parentId];
        if (!parentMessage) {
            console.warn(OPERATION_MESSAGES.NO_PARENT_MESSAGE);
            return;
        }

        const conversationId = originalMessage.conversationId;
        const parentMessageChain = buildLinearChain(messageMap, originalMessage.parentId, preferredSiblings);
        const messagesWithContext = await addContextToMessages(parentMessageChain, user, spaceDek);
        const retryInstructions = getRetryInstructions(retryStrategy, customInstructions);

        // Load all attachments from conversation history
        const allAttachments = await loadAttachments(messagesWithContext, user, spaceDek);

        // Create a new placeholder assistant message
        const assistantMessageId = newMessageId();
        const assistantMessage: Message = {
            id: assistantMessageId,
            parentId: parentMessage.id,
            createdAt: createDate(),
            content: '',
            role: Role.Assistant,
            placeholder: true,
            conversationId,
        };

        dispatch(addMessage(assistantMessage));

        // Set this message as preferred so it gets displayed instead of its earlier siblings
        preferSibling(assistantMessage);

        const enableExternalTools = ffExternalTools && isWebSearchButtonToggled;
        const enableImageTools = ffImageTools;

        if (!spaceId) {
            throw new Error(OPERATION_MESSAGES.SPACE_ID_REQUIRED);
        }

        await dispatch(
            regenerateMessage({
                applicationContext: {
                    api,
                    signal,
                },
                conversationContext: {
                    spaceId,
                    conversationId,
                    allConversationAttachments: allAttachments,
                    messageChain: messagesWithContext,
                    contextFilters,
                },
                uiContext: {
                    enableAskUserQuestionsTool: ffAskUserQuestionsTool,
                    enableRetrievalTools: ffRetrievalTools,
                    enableCreateScheduleTool: ffSchedules && ffCreateScheduleTool && isDesktopEnvironment(),
                    enableGenerationRecovery: ffResumableGeneration,
                    enableExternalTools,
                    enableImageTools,
                    enableReasoning: isThinkingEnabled,
                    enableAnswerNow: ffAnswerNow,
                    modelTier,
                    navigateCallback,
                    isGhostMode,
                    enableSmoothing: ffSmoothRendering,
                },
                settingsContext: {
                    personalization,
                    isArtifactsViewFeatureEnabled: ffArtifactsView,
                    isArtifactSlidesFeatureEnabled: ffArtifactSlides,
                    isVisualizationInstructionsFeatureEnabled: ffVisualizationInstructions,
                    isGuestUser: isGuest,
                    isSkillsFeatureEnabled: ffSkills,
                },
                regenerateData: {
                    assistantMessageId,
                    retryInstructions,
                },
            })
        );
    };

    const blockedForHistory = (lastMessageId: string | undefined) => {
        const history = buildLinearChain(messageMap, lastMessageId, preferredSiblings);
        if (attachmentRestore.checkHistory(history)) return false;
        createNotification({
            type: 'warning',
            text: c('collider_2025:Info').t`An attachment for this message is not ready. Try again once it has loaded.`,
        });
        return true;
    };

    const deferSend = (actionParams: ActionParams, onAccepted?: () => void, waitForLock?: AbortSignal) => {
        const scope = waitForLock ? draftScope : sendScope;
        if (deferredSend.current?.scope === scope && !deferredSend.current.waitForLock?.aborted) return;
        cancelDeferredSend();
        if (waitForLock) {
            return new Promise<void>((resolve) => {
                const settle = (result?: Promise<void>) => {
                    waitForLock.removeEventListener('abort', cancelDeferredSend);
                    resolve(result);
                };
                deferredSend.current = { scope, params: actionParams, onAccepted, waitForLock, settle };
                waitForLock.addEventListener('abort', cancelDeferredSend, { once: true });
            });
        }
        deferredSend.current = { scope, params: actionParams, onAccepted };
    };
    const getCurrentSendState = useHandler(() => ({
        draftScope,
        handleSendAction,
        deferSend,
        attachmentRestore,
        canSend: (params: ActionParams) => {
            if (!validateActionParams(params) || isMessageLimitReached) return false;
            if (isChatLimitBlocked) ensureTierError();
            return !isChatLimitBlocked;
        },
    }));

    const handleMessageAction = async (
        actionParams: ActionParams,
        onAccepted?: () => void,
        waitForLock?: AbortSignal
    ) => {
        if (waitForLock?.aborted) return;
        const { actionType, originalMessage, retryStrategy = 'simple', customRetryInstructions } = actionParams;
        const isWebSearchButtonToggled = actionParams.isWebSearchButtonToggled;

        // Validate input parameters
        if (!validateActionParams(actionParams)) {
            console.warn(`Invalid parameters for action: ${actionType}`);
            return;
        }

        if (isMessageLimitReached) return;
        if (actionType === 'edit' && blockedForHistory(originalMessage?.id)) return;
        if (actionType === 'regenerate' && blockedForHistory(originalMessage?.parentId)) return;

        if (isChatLimitBlocked) {
            ensureTierError();
            return;
        }

        if (actionType === 'send' && attachmentRestore.blocked) {
            return deferSend(actionParams, onAccepted, waitForLock);
        }

        if (hasConversationErrors) {
            clearErrors();
        }

        const ensuredConversation = ensureConversationAndSpace();
        if (!ensuredConversation) {
            return;
        }

        if (actionType === 'edit') onAccepted?.();
        const { conversationId: finalConversationId, spaceId: finalSpaceId } = ensuredConversation;

        // Register the generation in the app-level registry, keyed by the final conversation id.
        // This must happen after the conversation exists so abort/stop and the in-progress guard
        // resolve to the right conversation, and so the generation outlives this component.
        let abortController: AbortController;
        try {
            abortController = waitForLock
                ? await generationRegistry.startExclusive(finalConversationId, { waitForLock })
                : await generationRegistry.startExclusive(finalConversationId);
        } catch (error: any) {
            if (error?.message === OPERATION_IN_PROGRESS_MESSAGE || isAbortError(error)) {
                return;
            }
            throw error;
        }
        const { signal } = abortController;
        // Create error context with guaranteed conversationId
        const errorContext: ErrorContext = {
            actionType,
            conversationId: finalConversationId,
            actionParams,
        };

        try {
            let sendAction = handleSendAction;
            if (waitForLock) {
                const current = getCurrentSendState();
                if (
                    signal.aborted ||
                    waitForLock.aborted ||
                    current.draftScope !== draftScope ||
                    !current.canSend(actionParams)
                ) {
                    return;
                }
                if (current.attachmentRestore.blocked) {
                    const deferred = current.deferSend(actionParams, onAccepted, waitForLock);
                    generationRegistry.finish(finalConversationId, abortController);
                    return await deferred;
                }
                sendAction = current.handleSendAction;
            }
            clearFileAnalysisLimitNotice(finalConversationId);
            // Send telemetry for user prompt actions
            sendNewMessageDataEvent(
                actionType,
                !conversationId, // isNewConversation when conversationId is undefined
                isWebSearchButtonToggled,
                provisionalAttachments.length > 0,
                isGhostMode
            );
            const spaceDek = space && (await getSpaceDek(space));

            if (actionType === 'send') {
                await sendAction(actionParams, finalConversationId, finalSpaceId, spaceDek, signal, onAccepted);
            }
            if (actionType === 'edit') {
                await handleEditAction(
                    actionParams,
                    finalConversationId,
                    finalSpaceId,
                    originalMessage!,
                    spaceDek,
                    signal
                );
            }
            if (actionType === 'regenerate') {
                await handleRegenerateAction(
                    originalMessage!,
                    spaceDek,
                    signal,
                    isWebSearchButtonToggled,
                    retryStrategy,
                    customRetryInstructions
                );
            }
        } catch (error: any) {
            const stoppedByUser = signal.reason === USER_STOP_ABORT_REASON;
            if (stoppedByUser || isAbortError(error)) {
                dispatch((d, getState) =>
                    cancelConversationGeneration(d, getState, finalConversationId, {
                        skipSignalAbort: true,
                        stoppedByUser,
                    })
                );
            } else if (
                error instanceof GenerationInterruptedError ||
                error instanceof ToolRetryConfirmationRequiredError
            ) {
                return;
            } else if (isFileAnalysisLimitError(error)) {
                // Nothing was sent to the model: close the empty reply as Stop would, and explain why.
                dispatch((d, getState) =>
                    cancelConversationGeneration(d, getState, finalConversationId, { skipSignalAbort: true })
                );
                setFileAnalysisLimitNotice(finalConversationId, error.shortfall);
            } else {
                handleActionError(error, errorContext);
            }
        } finally {
            generationRegistry.finish(finalConversationId, abortController);
        }
    };

    const getBusy = () => !!conversationId && generationRegistry.isBusy(conversationId);
    const generationBusy = useSyncExternalStore(generationRegistry.subscribe, getBusy, getBusy);
    const resumeSend = useHandler(handleMessageAction);
    useEffect(() => {
        const queued = deferredSend.current;
        if (!queued) return;
        const scope = queued.waitForLock ? draftScope : sendScope;
        if (queued.scope !== scope || queued.waitForLock?.aborted) {
            cancelDeferredSend();
        } else if (!attachmentRestore.blocked && !(queued.waitForLock && generationBusy)) {
            deferredSend.current = undefined;
            const result = resumeSend(queued.params, queued.onAccepted, queued.waitForLock);
            queued.settle?.(result);
        }
    }, [attachmentRestore.blocked, cancelDeferredSend, draftScope, generationBusy, resumeSend, sendScope]);

    const handleSendMessage: HandleSendMessage = async (
        messageContent: string,
        isWebSearchButtonToggled: boolean,
        imageOptions?: ImageGenerationOptions,
        isFromQueryParam?: boolean,
        artifactRevisionTargetId?: string,
        onAccepted?: () => void,
        waitForLock?: AbortSignal
    ) => {
        if (waitForLock?.aborted) return;
        sendMessageSendEvent();

        return handleMessageAction(
            {
                actionType: 'send',
                newMessageContent: messageContent,
                isWebSearchButtonToggled,
                imageOptions,
                isFromQueryParam,
                artifactRevisionTargetId,
            },
            onAccepted,
            waitForLock
        );
    };

    const handleSendCreateScheduleToolResponse: HandleSendCreateScheduleToolResponse = async (
        createScheduleToolResponse,
        isWebSearchButtonToggled
    ) => {
        sendMessageSendEvent();
        return handleMessageAction({
            actionType: 'send',
            newMessageContent: formatCreateScheduleToolResponseForModel(createScheduleToolResponse),
            isWebSearchButtonToggled,
            createScheduleToolResponse,
        });
    };

    const handleSendAskUserQuestionsToolResponse: HandleSendAskUserQuestionsToolResponse = async (
        askUserQuestionsToolResponse,
        isWebSearchButtonToggled
    ) => {
        sendMessageSendEvent();
        return handleMessageAction({
            actionType: 'send',
            newMessageContent: formatAskUserQuestionsToolResponseForModel(askUserQuestionsToolResponse),
            isWebSearchButtonToggled,
            askUserQuestionsToolResponse,
        });
    };

    const handleSendArtifactAction: HandleSendArtifactAction = async (
        meta: ArtifactActionMeta,
        isWebSearchButtonToggled: boolean
    ) => {
        if (!ffArtifactsView) {
            return;
        }

        sendMessageSendEvent();

        return handleMessageAction({
            actionType: 'send',
            newMessageContent: buildArtifactActionLlmPrompt(meta),
            isWebSearchButtonToggled,
            artifactAction: meta,
            // Explain only answers in chat — it doesn't revise the artifact.
            artifactRevisionTargetId: meta.kind === 'explain' ? undefined : meta.artifactId,
        });
    };

    const handleRegenerateMessage: HandleRegenerateMessage = async (
        message: Message,
        isWebSearchButtonToggled: boolean,
        retryStrategy = 'simple',
        customInstructions?: string
    ) => {
        if (!message || isOperationInProgress()) {
            return;
        }
        return handleMessageAction({
            actionType: 'regenerate',
            originalMessage: message,
            isWebSearchButtonToggled,
            retryStrategy,
            customRetryInstructions: customInstructions,
        });
    };

    const handleEditMessage: HandleEditMessage = async (
        originalMessage: Message,
        newContent: string,
        isWebSearchButtonToggled: boolean,
        onAccepted
    ) => {
        if (!newContent || isOperationInProgress()) {
            return;
        }
        return handleMessageAction(
            {
                actionType: 'edit',
                newMessageContent: newContent,
                originalMessage,
                isWebSearchButtonToggled,
            },
            onAccepted
        );
    };

    // Saves a direct, manual edit of an artifact's content as a new version, without involving
    // the LLM. Modeled on the compaction boundary message (`compactionFlow.ts`'s
    // `compactAndBranch`), not on `handleMessageAction`: this must NOT create an assistant
    // placeholder or trigger a generation saga — it's a synchronous, non-generating message
    // insertion. The message extends the current chain tip directly (only reachable from the UI
    // while viewing an artifact's latest version, so there's no sibling to fork against).
    const handleSaveManualArtifactEdit: HandleSaveManualArtifactEdit = ({
        artifactId,
        artifactType,
        artifactTitle,
        newContent,
    }) => {
        if (!ffArtifactsView || isMessageLimitReached) {
            return;
        }

        const tip = messageChain[messageChain.length - 1];
        if (!tip) {
            return;
        }

        const toolCallPayload = {
            name: CREATE_ARTIFACT_TOOL_NAME,
            arguments: { id: artifactId, type: artifactType, title: artifactTitle, content: newContent },
        };
        const toolResultPayload = {
            ok: true,
            message: "Artifact content updated by the user's manual edit — don't repeat it in your reply.",
        };
        const blocks = addToolResultBlock(
            addToolCallBlock([], JSON.stringify(toolCallPayload)),
            JSON.stringify(toolResultPayload)
        );

        const manualEdit: Message = {
            id: newMessageId(),
            parentId: tip.id,
            conversationId,
            createdAt: createDate(),
            role: Role.User,
            status: 'succeeded',
            placeholder: false,
            blocks,
            artifactManualEdit: { artifactId, artifactTitle, artifactType },
        };

        markArtifactTelemetryLiveMessage(manualEdit.id);
        dispatch(addMessage(manualEdit));
        dispatch(pushMessageRequest({ id: manualEdit.id }));
    };

    const handleAbort = () => {
        cancelDeferredSend();
        if (!conversationId) {
            return;
        }

        const isGenerating = conversation?.status === ConversationStatus.GENERATING;
        if (!isGenerating && !isOperationInProgress()) {
            return;
        }

        const lastMessage = messageChain.at(-1);
        sendMessageGenerationAbortedEvent({
            artifactInFlight: lastMessage?.role === Role.Assistant && messageHasCreateArtifactToolCall(lastMessage),
        });
        dispatch((d, getState) => cancelConversationGeneration(d, getState, conversationId));
    };

    // For retry actions initiated in ErrorCard component due to generation errors
    const handleRetryGeneration = async (error: ConversationError) => {
        if (!error.actionParams || isOperationInProgress() || isMessageLimitReached) {
            return;
        }

        if (error.actionParams.actionType === 'send') {
            const lastUser = messageChain.findLast((message) => message.role === Role.User);
            if (lastUser && blockedForHistory(lastUser.id)) return;
            // Reuse the existing retry action logic
            try {
                const spaceDek = space && (await getSpaceDek(space));
                const finalConversationId = error.conversationId;
                const finalSpaceId = spaceId;

                if (!finalSpaceId || !finalConversationId) {
                    console.warn(OPERATION_MESSAGES.MISSING_SPACE_OR_CONVERSATION);
                    return;
                }

                const abortController = await generationRegistry.startExclusive(finalConversationId);
                const { signal } = abortController;

                try {
                    await handleRetryAction(
                        finalConversationId,
                        finalSpaceId,
                        spaceDek,
                        signal,
                        error.actionParams.isWebSearchButtonToggled
                    );
                } catch (retryError) {
                    if (signal.reason !== USER_STOP_ABORT_REASON) {
                        throw retryError;
                    }
                    dispatch((d, getState) =>
                        cancelConversationGeneration(d, getState, finalConversationId, {
                            skipSignalAbort: true,
                            stoppedByUser: true,
                        })
                    );
                } finally {
                    generationRegistry.finish(finalConversationId, abortController);
                }
            } catch (retryError) {
                if (
                    retryError instanceof GenerationInterruptedError ||
                    retryError instanceof ToolRetryConfirmationRequiredError
                ) {
                    return;
                }
                const errorContext: ErrorContext = {
                    actionType: 'send',
                    conversationId: error.conversationId,
                    actionParams: error.actionParams,
                };
                handleActionError(retryError, errorContext);
            }
        } else {
            // For non-send actions, fall back to the original message action logic
            return handleMessageAction(error.actionParams);
        }
    };

    const validateActionParams = (actionParams: ActionParams): boolean => {
        const { actionType, newMessageContent, originalMessage } = actionParams;

        switch (actionType) {
            case 'send':
                return !!newMessageContent?.trim() || provisionalAttachments.length > 0;
            case 'edit':
                return !!(originalMessage && newMessageContent?.trim());
            case 'regenerate':
                return !!originalMessage;
            default:
                return false;
        }
    };

    return {
        attachmentRestore,
        messageChain,
        preferredSiblings,
        preferSibling,
        getSiblingInfo,
        handleRegenerateMessage: useHandler(handleRegenerateMessage),
        handleSendMessage,
        handleSendArtifactAction,
        handleSendAskUserQuestionsToolResponse,
        handleSendCreateScheduleToolResponse,
        handleSaveManualArtifactEdit,
        handleEditMessage: useHandler(handleEditMessage),
        handleAbort,
        messageChainRef,
        handleRetryGeneration,
    };
};
