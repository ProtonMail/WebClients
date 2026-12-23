import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { shallowEqual } from 'react-redux';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import type { RefObjectReact18Compat } from '@proton/atoms/helpers/RefObjectReact18Compat';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { AgentPickerModal } from '../../features/agents/AgentPickerModal';
import { ComposerAgentBar } from '../../features/agents/ComposerAgentBar';
import { ConversationStarters } from '../../features/agents/ConversationStarters';
import { SketchOverlay } from '../../features/drawingcanvas';
import { useChatLimitGate } from '../../hooks/useChatLimitGate';
import useComposerInput from '../../hooks/useComposerInput';
import { useConversationAgent } from '../../hooks/useConversationAgent';
import { useDictationLanguage } from '../../hooks/useDictationLanguage';
import type { DriveSDKMethods } from '../../hooks/useDriveSDK';
import { useDriveSDK } from '../../hooks/useDriveSDK';
import type { HandleSendMessage } from '../../hooks/useLumoActions';
import { useMessagesLimitStatus } from '../../hooks/useResourceLimitStatus';
import { useStagedFileAnalysisShortfall } from '../../hooks/useStagedFileAnalysisShortfall';
import type { ComposerDraftKey } from '../../providers/ComposerDraftProvider';
import { useComposerDrafts } from '../../providers/ComposerDraftProvider';
import { useDragArea } from '../../providers/DragAreaProvider';
import { useGhostChat } from '../../providers/GhostChatProvider';
import { useIsGuest } from '../../providers/IsGuestProvider';
import { useWebSearch } from '../../providers/WebSearchProvider';
import { useLumoDispatch, useLumoSelector } from '../../redux/hooks';
import { selectProvisionalAttachments, selectSpaceById } from '../../redux/selectors';
import { upsertAttachment } from '../../redux/slices/core/attachments';
import { generationRegistry } from '../../services/generation/generationRegistry';
import type { Attachment, Message } from '../../types';
import { ComposerMode, SpaceType } from '../../types';
import type { DictationLanguage } from '../../util/dictationLanguages';
import { base64ToFile } from '../../util/imageHelpers';
import { notifyMobileAppLoaded } from '../../util/mobileAppNotification';
import { createAttachmentFromPastedContent, getPasteConversionMessage } from '../../util/pastedContentHelper';
import { FileAnalysisLimitCard } from '../Conversation/FileAnalysisLimitUpsell';
import DesktopApprovalCards from '../Conversation/messageChain/message/DesktopToolApproval/DesktopApprovalCards';
import GuestDisclaimer from '../Notifications/GuestDisclaimer';
import { GuestNotificationCard } from '../Notifications/GuestNotificationCard';
import { ModelSwitchNotificationCard } from '../Notifications/ModelSwitchNotificationCard';
import { ComposerAttachmentArea } from './ComposerAttachmentArea';
import { ComposerEditorArea } from './ComposerEditorArea';
import { ComposerExpirationBanner } from './ComposerExpirationBanner';
import { ComposerImageLimitUpsell } from './ComposerImageLimitUpsell';
import { ComposerLimitBanner } from './ComposerLimitBanner';
import { ComposerModelLimitUpsell } from './ComposerModelLimitUpsell';
import { ComposerNativeNotificationPermissionBanner } from './ComposerNativeNotificationPermissionBanner';
import { ComposerPreInputPortalRoot } from './ComposerPreInputPortal';
import { ComposerToolbar } from './ComposerToolbar';
import { DictationLanguageModal } from './DictationLanguageModal';
import { useExcelSheetSelection } from './ExcelSheetSelectionModal';
import { useAllRelevantAttachments } from './hooks/useAllRelevantAttachments';
import { useComposerWithImageGeneration } from './hooks/useComposerWithImageGeneration';
import { useDictation } from './hooks/useDictation';
import { useEditorQuery } from './hooks/useEditorQuery';
import { useFileHandling } from './hooks/useFileHandling';
import { useNativeComposerCustomLumoApi } from './hooks/useNativeComposerCustomLumoApi';
import { useNativeComposerFeatureFlagsApi } from './hooks/useNativeComposerFeatureFlagsApi';
import { useNativeComposerFileApi } from './hooks/useNativeComposerFileApi';
import { useNativeComposerLumoStateApi } from './hooks/useNativeComposerLumoStateApi';
import { useNativeComposerSkillsApi } from './hooks/useNativeComposerSkillsApi';
import { useNativeComposerHostVisibilityApi } from './hooks/useNativeComposerVisibilityApi';
import { getSendScope, useQueuedComposerSend } from './hooks/useQueuedComposerSend';
import { shouldShowLegalDisclaimer } from './legalDisclaimer';

import './ComposerComponent.scss';

/**
 * All Drive SDK operations and user identity needed by the inner composer.
 * Only constructed for authenticated users.
 */
type DriveContext = {
    browseFolderChildren: DriveSDKMethods['browseFolderChildren'];
    downloadFile: DriveSDKMethods['downloadFile'];
    uploadFile: DriveSDKMethods['uploadFile'];
    userId?: string;
};

/** Inner props that include optional Drive context for authenticated users */
type ComposerComponentInnerProps = ComposerComponentProps & {
    driveContext?: DriveContext;
};

export type ComposerComponentProps = {
    composerMode: ComposerMode;
    draftKey?: ComposerDraftKey;
    handleSendMessage: HandleSendMessage;
    onAbort?: () => void;
    isGenerating?: boolean;
    isProcessingAttachment: boolean;
    className?: string;
    fixedOnSmallScreen?: boolean;
    inputContainerRef?: RefObjectReact18Compat<HTMLDivElement>;
    setIsEditorFocused?: (isEditorFocused: boolean) => void;
    isEditorFocused?: boolean;
    setIsEditorEmpty?: (isEditorEmpty: boolean) => void;
    messageChain?: Message[]; // Optional for MainContainer (no conversation yet)
    handleOpenFiles?: () => void; // Optional for MainContainer (no files management needed)
    onShowDriveBrowser?: () => void; // Optional for Drive browser functionality
    onOpenFilePreview?: (attachment: Attachment) => void;
    canShowLegalDisclaimer?: boolean;
    initialQuery?: string; // Guest ?q= / #q= — populate and auto-execute (see ConversationPageComponent)
    prefillQuery?: string; // Query to prefill without auto-executing
    spaceId?: string; // Optional space ID to include space-level attachments
    autoOpenSketch?: boolean; // Auto-open the sketch canvas on mount
    canShowLumoUpsellToggle?: boolean;
    canShowGuestNotificationCard?: boolean;
    placeholder?: string;
    optionalElementBelowComposer?: React.ReactNode;
    /** Minimal agent surface: hides image creation, sketch and Drive upload from the composer. */
    isAgent?: boolean;
};

/**
 * Inner component that handles the actual composer logic.
 * Receives an optional driveContext — has no direct knowledge of guest vs authenticated state.
 */
const ComposerComponentInner = ({
    composerMode,
    draftKey,
    handleSendMessage,
    onAbort,
    isGenerating,
    isProcessingAttachment,
    className,
    fixedOnSmallScreen = false,
    inputContainerRef,
    setIsEditorFocused,
    isEditorFocused,
    setIsEditorEmpty,
    messageChain = [],
    handleOpenFiles,
    onShowDriveBrowser,
    onOpenFilePreview,
    canShowLegalDisclaimer,
    initialQuery,
    prefillQuery,
    spaceId,
    autoOpenSketch,
    placeholder,
    canShowGuestNotificationCard = false,
    optionalElementBelowComposer,
    isAgent = false,
    driveContext,
}: ComposerComponentInnerProps) => {
    const { registerFileDropHandler } = useDragArea();
    const provisionalAttachments = useLumoSelector(selectProvisionalAttachments, shallowEqual);
    const { isWebSearchButtonToggled } = useWebSearch();
    const hasAttachments = provisionalAttachments.length > 0;
    const composerContainerRef = useRef<HTMLElement | null>(null);
    const [showDrawingModal, setShowDrawingModal] = useState(false);
    const [pendingSketchDescription, setPendingSketchDescription] = useState<string | null>(null);
    const {
        requestSheetSelection: handleSelectExcelSheets,
        modal: excelSheetSelectionModal,
        isOpen: isSheetModalOpen,
    } = useExcelSheetSelection();
    const { isGhostChatMode } = useGhostChat();
    const dispatch = useLumoDispatch();
    const { createNotification } = useNotifications();
    const isGuest = useIsGuest();
    const { isBlocked: isChatLimitBlocked, ensureTierError } = useChatLimitGate();
    // A staged file whose reading needs more Lite questions than are left: explain, and hold the send.
    const stagedFileAnalysisShortfall = useStagedFileAnalysisShortfall(provisionalAttachments);
    const isFileAnalysisBlocked = stagedFileAnalysisShortfall !== undefined;
    const conversationId = messageChain?.[0]?.conversationId;
    const { isAtLimit: isMessageLimitReached } = useMessagesLimitStatus(conversationId);
    const isConversationClosed = Boolean(conversationId) && isMessageLimitReached;

    const { selectedAspectRatio, handleAspectRatioChange, isCreateImageMode, setIsCreateImageMode, buildImageOptions } =
        useComposerWithImageGeneration({
            composerMode,
            handleSendMessage,
            onAbort: onAbort ?? (() => {}),
        });
    const handleCreateImageModeChange = useCallback(
        (enabled: boolean) => {
            setIsCreateImageMode(enabled);
        },
        [setIsCreateImageMode]
    );

    // Tell the native mobile shells (iOS/Android) the app is interactive once the real
    // composer is on screen. This is the authoritative "ready" signal that dismisses the
    // native loading placeholder. It must fire HERE — not earlier from the app shell — because
    // the composer mounting is what proves the lazy-loaded UI has actually rendered; firing
    // sooner makes native reveal a still-loading (blank) web view on slow networks.
    useEffect(() => {
        notifyMobileAppLoaded();
    }, []);

    // Agents are hidden inside projects: a project already injects its own instructions,
    // so layering an agent persona on top would be redundant and confusing.
    const composerSpace = useLumoSelector(selectSpaceById(spaceId ?? ''));
    const canUseAgents =
        !isGuest && composerSpace?.spaceType !== SpaceType.Project && composerSpace?.spaceType !== SpaceType.Schedule;

    // Conversation starters for the active agent, surfaced on a fresh, empty conversation.
    const { activeAgent } = useConversationAgent(messageChain?.[0]?.conversationId);
    const agentStarters = activeAgent?.conversationStarters ?? [];

    const allRelevantAttachments = useAllRelevantAttachments(messageChain, provisionalAttachments, spaceId);

    const {
        handleFileProcessing,
        handleFilesSelected,
        handleBrowseDrive,
        handleDeleteAttachment,
        handleFilesFromNative,
        fileUploadMode,
    } = useFileHandling({
        messageChain,
        onShowDriveBrowser,
        spaceId,
        uploadToDrive: driveContext?.uploadFile,
        onSelectExcelSheets: handleSelectExcelSheets,
    });

    const handleDrawSketch = useCallback(() => {
        setShowDrawingModal(true);
    }, []);

    // Auto-open sketch canvas when navigated from gallery with ?sketch=1
    useEffect(() => {
        if (autoOpenSketch) {
            setShowDrawingModal(true);
        }
    }, [autoOpenSketch]);

    const nativeComposerVisibilityApi = useNativeComposerHostVisibilityApi({
        hideComposer: showDrawingModal || isSheetModalOpen || isConversationClosed,
    });
    const showWebComposer = nativeComposerVisibilityApi.showWebComposer();
    const webDraftKey = showWebComposer ? draftKey : undefined;
    const drafts = useComposerDrafts();
    const editorScope = useMemo(() => ({ drafts, webDraftKey }), [drafts, webDraftKey]);
    useNativeComposerFeatureFlagsApi();
    useNativeComposerCustomLumoApi(messageChain?.[0]?.conversationId, canUseAgents);

    // registers a hook that updates the native composer state
    useNativeComposerFileApi(
        composerMode,
        provisionalAttachments,
        messageChain && messageChain.length !== 0,
        handleFilesFromNative,
        handleBrowseDrive,
        handleDrawSketch,
        handleDeleteAttachment
    );

    const handleDrawingExport = useCallback(
        async (imageData: string, _mode: string, description: string) => {
            const file = base64ToFile(imageData, `sketch-${Date.now()}.png`);
            await handleFileProcessing(file);
            setPendingSketchDescription(description.trim());
        },
        [handleFileProcessing]
    );

    const isAutocompleteActiveRef = useRef(false);

    const handleFocus = useCallback(() => {
        setIsEditorFocused?.(true);
    }, [setIsEditorFocused]);

    const handleBlur = useCallback(() => {
        setIsEditorFocused?.(false);
    }, [setIsEditorFocused]);

    const handlePasteLargeContent = useCallback(
        (pastedContent: string) => {
            const attachment = createAttachmentFromPastedContent(pastedContent);
            dispatch(upsertAttachment(attachment));
            const lineCount = pastedContent.split('\n').length;
            const charCount = pastedContent.length;
            const message = getPasteConversionMessage(lineCount, charCount);
            createNotification({ text: message, type: 'info' });
        },
        [dispatch, createNotification]
    );

    const canSendMessage = useCallback(
        (value: string) => {
            if (
                isGenerating ||
                (conversationId !== undefined && generationRegistry.isInProgress(conversationId)) ||
                (!value.trim() && !hasAttachments) ||
                isConversationClosed ||
                isFileAnalysisBlocked
            ) {
                return false;
            }
            if (isChatLimitBlocked) {
                ensureTierError();
                return false;
            }
            return true;
        },
        [
            conversationId,
            ensureTierError,
            hasAttachments,
            isChatLimitBlocked,
            isConversationClosed,
            isFileAnalysisBlocked,
            isGenerating,
        ]
    );

    const sendComposerMessage = useCallback<HandleSendMessage>(
        async (value, webSearchEnabled, imageOptions) => {
            if (composerInput.textareaRef.current?.value === value) composerInput.clear();
            await handleSendMessage(value, webSearchEnabled, imageOptions);
        },
        [handleSendMessage]
    );

    const { submit, isWaitingToSend } = useQueuedComposerSend(
        getSendScope(conversationId, webDraftKey, showWebComposer, messageChain.at(-1)?.id, provisionalAttachments),
        isProcessingAttachment,
        canSendMessage,
        sendComposerMessage
    );

    useEffect(() => {
        if (!isWaitingToSend) return registerFileDropHandler(handleFileProcessing);
    }, [registerFileDropHandler, handleFileProcessing, isWaitingToSend]);

    const sendGenerateMessage = useCallback(
        (value: string) => {
            submit(value, isWebSearchButtonToggled, buildImageOptions());
        },
        [buildImageOptions, isWebSearchButtonToggled, submit]
    );

    const composerInput = useComposerInput({
        onSubmitCallback: sendGenerateMessage,
        draftKey: webDraftKey,
        isGenerating,
        isAutocompleteActiveRef,
        onFocus: handleFocus,
        onBlur: handleBlur,
        onPasteLargeContent: handlePasteLargeContent,
        canSubmitWithoutText: hasAttachments,
    });

    const { isEmpty, clear, textareaRef, setValue, handleSubmit } = composerInput;
    useNativeComposerSkillsApi({
        accountId: driveContext?.userId,
        context: JSON.stringify([composerMode, conversationId, spaceId]),
        enabled: canUseAgents && !isConversationClosed,
        setDraft: setValue,
    });

    // The dictation transcript is mutable (segments are replace-in-place), so each update carries
    // the full current transcript rather than an incremental delta. Combine it with whatever the
    // user had typed before dictation started (the base), inserting a separating space when the
    // base doesn't already end in whitespace. The transcript can start with a leading space, so
    // strip it when there's no base text to attach to. While dictating, the textarea is read-only
    // and send is disabled so the frozen base cannot diverge from what the user sees or get replayed
    // after a successful send clears the composer.
    const valueBeforeDictationRef = useRef('');

    const handleTranscriptUpdate = useCallback(
        (transcript: string) => {
            const base = valueBeforeDictationRef.current;
            const trimmed = transcript.replace(/^\s+/, '');
            const needsSpace = base !== '' && !/\s$/.test(base);
            setValue(trimmed === '' ? base : `${base}${needsSpace ? ' ' : ''}${trimmed}`);
            setTimeout(() => {
                const textarea = textareaRef.current;
                if (textarea) {
                    textarea.focus();
                    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
                }
            }, 0);
        },
        [setValue, textareaRef]
    );
    const {
        language: dictationLanguage,
        hasChosenLanguage: hasChosenDictationLanguage,
        setLanguage: setDictationLanguage,
    } = useDictationLanguage();
    const {
        isDictating,
        isConnected: isDictationConnected,
        dictationError,
        toggleDictation,
        getAudioLevel,
    } = useDictation({
        editorScope,
        onTranscriptUpdate: handleTranscriptUpdate,
        language: dictationLanguage,
    });

    const [dictationLanguageModalProps, setDictationLanguageModalOpen, renderDictationLanguageModal] = useModalState();

    const handleStartDictation = useCallback(() => {
        // First use: ask for a language before starting; the choice is applied when confirmed.
        if (!isDictating && !hasChosenDictationLanguage) {
            setDictationLanguageModalOpen(true);
            return;
        }
        valueBeforeDictationRef.current = textareaRef.current?.value ?? '';
        toggleDictation();
    }, [hasChosenDictationLanguage, isDictating, setDictationLanguageModalOpen, textareaRef, toggleDictation]);

    const handleConfirmDictationLanguage = useCallback(
        (selected: DictationLanguage) => {
            setDictationLanguage(selected);
            // useDictation reads the language when the session opens; defer until the setting has propagated.
            setTimeout(() => {
                valueBeforeDictationRef.current = textareaRef.current?.value ?? '';
                toggleDictation();
            }, 0);
        },
        [setDictationLanguage, textareaRef, toggleDictation]
    );

    const handleAcceptDictation = useCallback(() => {
        toggleDictation();
        textareaRef.current?.focus();
    }, [textareaRef, toggleDictation]);

    const handleCancelDictation = useCallback(() => {
        toggleDictation();
        setValue(valueBeforeDictationRef.current);
        setTimeout(() => {
            const textarea = textareaRef.current;
            if (textarea) {
                textarea.focus();
                textarea.setSelectionRange(textarea.value.length, textarea.value.length);
            }
        }, 0);
    }, [setValue, textareaRef, toggleDictation]);

    const canSubmit = !isEmpty || hasAttachments;
    const sendIsDisabled =
        !(isGenerating ?? false) &&
        (!canSubmit || isWaitingToSend || isChatLimitBlocked || isFileAnalysisBlocked || isDictating);
    const canShowSendButton = (isGenerating ?? false) || canSubmit || isWaitingToSend;

    // Update parent component when empty state changes
    useEffect(() => {
        setIsEditorEmpty?.(isEmpty);
    }, [isEmpty, setIsEditorEmpty]);

    // Populate textarea with query once per unique value
    const handleInitialQueryReady = useCallback(async () => {
        const currentValue = textareaRef.current?.value ?? '';
        if (!currentValue.trim()) return;
        if (isChatLimitBlocked) {
            ensureTierError();
            return;
        }
        clear();
        // ?q= auto-send: 4th arg enables SECBTY-2015 external-tool restriction (see helper.ts).
        await handleSendMessage(currentValue, isWebSearchButtonToggled, undefined, true);
    }, [textareaRef, clear, handleSendMessage, isWebSearchButtonToggled, isChatLimitBlocked, ensureTierError]);

    useEditorQuery(initialQuery, textareaRef, setValue, isProcessingAttachment, handleInitialQueryReady, editorScope);
    useEditorQuery(prefillQuery, textareaRef, setValue, isProcessingAttachment);

    // Handle paste events to attach images from clipboard
    useEffect(() => {
        if (isWaitingToSend) return;
        const handlePaste = async (e: ClipboardEvent) => {
            if (!e.clipboardData?.items) return;
            const imageItems = Array.from(e.clipboardData.items).filter((item) => item.type.startsWith('image/'));
            if (imageItems.length === 0) return;
            e.preventDefault();
            for (const item of imageItems) {
                const file = item.getAsFile();
                if (file) await handleFileProcessing(file);
            }
        };

        const container = composerContainerRef.current;
        if (container) {
            container.addEventListener('paste', handlePaste);
            return () => container.removeEventListener('paste', handlePaste);
        }
    }, [handleFileProcessing, isWaitingToSend]);

    // Auto-submit after sketch export: set description as textarea content and send
    useEffect(() => {
        if (pendingSketchDescription === null || isProcessingAttachment) return;

        if (pendingSketchDescription) {
            setValue(pendingSketchDescription);
        }

        const timer = setTimeout(() => {
            if (pendingSketchDescription) {
                void sendGenerateMessage(pendingSketchDescription);
            }
            setPendingSketchDescription(null);
        }, 100);

        return () => clearTimeout(timer);
    }, [pendingSketchDescription, isProcessingAttachment, setValue, sendGenerateMessage]);

    const showLegalDisclaimer = shouldShowLegalDisclaimer({
        canShowLegalDisclaimer: canShowLegalDisclaimer ?? false,
        canShowWebComposer: showWebComposer,
        isEditorFocused: isEditorFocused ?? false,
        isEditorEmpty: isEmpty,
    });

    useNativeComposerLumoStateApi(isGenerating);

    const composerPreInputContent = (
        <>
            {isGuest && canShowGuestNotificationCard && (
                <GuestNotificationCard
                    messageChain={messageChain}
                    conversationId={messageChain?.[0]?.conversationId}
                    isGenerating={isGenerating}
                />
            )}

            <ModelSwitchNotificationCard messageChain={messageChain} isGenerating={isGenerating} />

            <ComposerModelLimitUpsell composerMode={composerMode} />

            {composerMode !== ComposerMode.GALLERY && <ComposerImageLimitUpsell composerMode={composerMode} />}

            {stagedFileAnalysisShortfall && (
                <FileAnalysisLimitCard shortfall={stagedFileAnalysisShortfall} stage="staged" />
            )}

            <ComposerLimitBanner
                conversationId={messageChain?.[0]?.conversationId}
                spaceId={spaceId}
                onOpenFiles={handleOpenFiles}
            />

            <ComposerExpirationBanner conversationId={messageChain?.[0]?.conversationId} />

            {composerMode === ComposerMode.NEW_CONVERSATION && isEmpty && agentStarters.length > 0 && (
                <ConversationStarters
                    starters={agentStarters}
                    onSelect={(text) => {
                        void sendGenerateMessage(text);
                    }}
                    className="justify-center"
                />
            )}

            {composerMode === ComposerMode.CONVERSATION && (
                <ComposerNativeNotificationPermissionBanner messageChain={messageChain} spaceId={spaceId} />
            )}

            <DesktopApprovalCards conversationId={conversationId} />

            <ComposerPreInputPortalRoot />
        </>
    );

    return (
        <>
            <div className="flex flex-column gap-3 w-full">
                {/*
                 * Banners stay outside the fixed input section so they remain in document
                 * flow on mobile home/gallery (className may include fixed bottom-0).
                 * Also kept outside the native-composer visibility wrapper so limit cards
                 * stay visible and dismissible when the native composer is active.
                 */}
                <div
                    className={clsx(
                        'composer-pre-input flex flex-column flex-nowrap items-stretch gap-3',
                        fixedOnSmallScreen && showWebComposer && 'composer-pre-input--fixed-editor'
                    )}
                >
                    {composerPreInputContent}
                </div>

                {!isConversationClosed && (
                    <div
                        style={{ visibility: showWebComposer ? 'visible' : 'hidden' }}
                        className="shrink-0 w-full"
                        ref={inputContainerRef}
                    >
                        <section
                            ref={composerContainerRef}
                            className={clsx(
                                fixedOnSmallScreen && 'composer-fixed-input fixed z-20 md:static md:w-full',
                                'flex flex-column flex-nowrap min-h-custom items-center gap-2',
                                className,
                                isGhostChatMode && 'ghost-mode'
                            )}
                            style={{
                                '--min-h-custom': '4.375rem' /* 70px */,
                                // Reserve the hidden input's footprint below banners; the native editor overlays it.
                                position: showWebComposer ? undefined : 'static',
                            }}
                            aria-label={c('collider_2025: Info').t`Ask anything to ${LUMO_SHORT_APP_NAME}`}
                        >
                            <h2 className="sr-only">{c('collider_2025: Info')
                                .t`Ask anything to ${LUMO_SHORT_APP_NAME}`}</h2>

                            {showLegalDisclaimer && <GuestDisclaimer />}

                            <div className="composer-input-glow-wrapper w-full">
                                <div
                                    className={clsx(
                                        'lumo-input-container relative w-full p-2 border lumo-border-mid radius-28 lumo-bg-panel-elevated lumo-elevation-1 duration-150 lumo-easing-standard',
                                        isGhostChatMode && 'ghost-mode'
                                    )}
                                >
                                    {canUseAgents && (
                                        <ComposerAgentBar conversationId={messageChain?.[0]?.conversationId} />
                                    )}
                                    {hasAttachments && (
                                        <ComposerAttachmentArea
                                            removalDisabled={isWaitingToSend}
                                            spaceId={spaceId}
                                            provisionalAttachments={provisionalAttachments}
                                            allRelevantAttachments={allRelevantAttachments}
                                            messageChain={messageChain}
                                            onDeleteAttachment={handleDeleteAttachment}
                                            onViewFile={onOpenFilePreview ?? (() => {})}
                                            onOpenFiles={handleOpenFiles}
                                        />
                                    )}
                                    <ComposerEditorArea
                                        composerInput={composerInput}
                                        canShowSendButton={canShowSendButton}
                                        sendIsDisabled={sendIsDisabled}
                                        isDictating={isDictating}
                                        isGenerating={isGenerating ?? false}
                                        isWaitingToSend={isWaitingToSend}
                                        onAbort={onAbort}
                                        onSubmit={handleSubmit}
                                        spaceId={spaceId}
                                        messageChain={messageChain}
                                        isAutocompleteActiveRef={isAutocompleteActiveRef}
                                        browseFolderChildren={driveContext?.browseFolderChildren}
                                        downloadFile={driveContext?.downloadFile}
                                        userId={driveContext?.userId}
                                        placeholder={placeholder}
                                    />
                                    <ComposerToolbar
                                        uploadsDisabled={isWaitingToSend}
                                        composerMode={composerMode}
                                        onFilesSelected={handleFilesSelected}
                                        onBrowseDrive={handleBrowseDrive}
                                        onDrawSketch={handleDrawSketch}
                                        fileUploadMode={fileUploadMode}
                                        selectedAspectRatio={selectedAspectRatio}
                                        onAspectRatioChange={handleAspectRatioChange}
                                        isCreateImageMode={isCreateImageMode}
                                        onCreateImageModeChange={handleCreateImageModeChange}
                                        canUseAgents={canUseAgents}
                                        isAgent={isAgent}
                                        isDictating={isDictating}
                                        isDictationConnected={isDictationConnected}
                                        dictationError={dictationError}
                                        onToggleDictation={handleStartDictation}
                                        onCancelDictation={handleCancelDictation}
                                        onAcceptDictation={handleAcceptDictation}
                                        getDictationAudioLevel={getAudioLevel}
                                    />
                                </div>
                            </div>
                            {optionalElementBelowComposer && (
                                <div className="mt-1.5">{optionalElementBelowComposer}</div>
                            )}
                            {/* {isGuest && (
                        <TermsAndConditions className={clsx('m-0', isAgent ? 'text-center' : 'hidden md:block')} />
                    )} */}
                        </section>
                    </div>
                )}
            </div>

            <SketchOverlay
                isOpen={showDrawingModal}
                onClose={() => setShowDrawingModal(false)}
                onExport={handleDrawingExport}
                mode="blank"
            />
            {renderDictationLanguageModal && (
                <DictationLanguageModal
                    {...dictationLanguageModalProps}
                    initialLanguage={dictationLanguage}
                    onConfirm={handleConfirmDictationLanguage}
                />
            )}
            {canUseAgents && <AgentPickerModal conversationId={messageChain?.[0]?.conversationId} />}
            {excelSheetSelectionModal}
        </>
    );
};

/**
 * Wrapper for authenticated users. Calls useDriveSDK once for all operations
 * and assembles a DriveContext object passed to the inner component.
 */
const ComposerComponentWithDrive = (props: ComposerComponentProps) => {
    const { browseFolderChildren, downloadFile, uploadFile } = useDriveSDK();
    const [user] = useUser();

    const driveContext: DriveContext = {
        browseFolderChildren,
        downloadFile,
        uploadFile,
        userId: user?.ID,
    };

    return <ComposerComponentInner {...props} driveContext={driveContext} />;
};

/**
 * Main exported component. isGuest is read exactly once here to decide which
 * wrapper renders — ComposerComponentInner has no awareness of guest vs authenticated.
 */
export const ComposerComponent = (props: ComposerComponentProps) => {
    const isGuest = useIsGuest();
    return isGuest ? <ComposerComponentInner {...props} /> : <ComposerComponentWithDrive {...props} />;
};
