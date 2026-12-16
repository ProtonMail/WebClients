import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import type { LumoLocationState } from '../../entrypoint/lumoRoutes';
import { ScheduledTaskRunPanel } from '../../features/schedules/components/ScheduledTaskRunPanel';
import { useConversationPanelState } from '../../hooks/useConversationPanelState';
import { useIsLumoSmallScreen } from '../../hooks/useIsLumoSmallScreen';
import { useLumoFlags } from '../../hooks/useLumoFlags';
import { useRetryPanel } from '../../hooks/useRetryPanel';
import { LumoLayoutWithDrawer } from '../../layouts/LumoLayout';
import { useArtifactPanelHostActions } from '../../providers/ArtifactPanelHostProvider';
import type { ComposerDraftKey } from '../../providers/ComposerDraftProvider';
import { useConversationActions } from '../../providers/ConversationActionsProvider';
import { useRightPanel } from '../../providers/RightPanelProvider';
import { useWebSearch } from '../../providers/WebSearchProvider';
import { useLumoSelector } from '../../redux/hooks';
import { selectConversationErrors } from '../../redux/slices/meta/errors';
import type { Conversation } from '../../types';
import { ComposerMode, SpaceType } from '../../types';
import { canShowWebComposer } from '../../util/userAgent';
import { ComposerComponent } from '../Composer/ComposerComponent';
import { ComposerPreInputPortal } from '../Composer/ComposerPreInputPortal';
import { DriveFilePicker, type DriveFilePickerHandle } from '../Composer/DriveFilePicker';
import { FilesManagementView } from '../Files';
import { FilePreviewPanel } from '../Files/Common/FilePreviewPanel';
import { FloatingRetryPanel } from '../FloatingRetryPanel';
import ErrorCard from '../Notifications/ErrorCard';
import { ConversationSurvey } from '../Survey/ConversationSurvey';
import { FileAnalysisLimitUpsell } from './FileAnalysisLimitUpsell';
import { ImageLimitNotice } from './ImageLimitNotice';
import { ArtifactProvider, useArtifactContext } from './artifact/ArtifactContext';
import ArtifactPanel from './artifact/ArtifactPanel';
import { ArtifactPanelFullscreenOverlay } from './artifact/ArtifactPanelFullscreenOverlay';
import { ArtifactPanelMobileOverlay } from './artifact/ArtifactPanelMobileOverlay';
import { ArtifactPanelSlot } from './artifact/ArtifactPanelSlot';
import { getConversationArtifactsForDrawer } from './artifact/conversationArtifactDrawerList';
import { ConversationHeader } from './messageChain/ConversationHeader';
import { MessageChainComponent } from './messageChain/MessageChainComponent';
import { WebSearchSourcesView } from './messageChain/message/toolCall/WebSearchSourcesView';
import { useImageLimitInfo } from './useImageLimitInfo';
import { usePrefetchPdfPageImages } from './usePrefetchPdfPageImages';

import './ConversationComponent.scss';

interface ConversationComponentProps {
    isGenerating?: boolean;
    canStopGeneration: boolean;
    isProcessingAttachment: boolean;
    conversation?: Conversation;
    draftKey?: ComposerDraftKey;
    initialQuery?: string;
    prefillQuery?: string;
}

// Inner layout component — can access ArtifactContext
const ConversationLayout = ({
    conversation,
    draftKey,
    isGenerating,
    canStopGeneration,
    isProcessingAttachment,
    initialQuery,
    prefillQuery,
}: ConversationComponentProps) => {
    const {
        handleSendMessage,
        handleAbort,
        handleEditMessage,
        handleRegenerateMessage,
        getSiblingInfo,
        handleRetryGeneration,
        messageChain,
        messageChainRef,
    } = useConversationActions();

    const sourcesContainerRef = useRef<HTMLDivElement>(null);
    const filesContainerRef = useRef<HTMLDivElement>(null);
    const inputContainerRef = useRef<HTMLDivElement>(null);
    const composerContainerRef = useRef<HTMLDivElement>(null);
    const chatContainerRef = useRef<HTMLDivElement>(null);
    const artifactPanelContainerRef = useRef<HTMLDivElement>(null);
    const { setPanelFlexBasisPct } = useArtifactPanelHostActions();

    const { isWebSearchButtonToggled } = useWebSearch();

    const {
        openPanel,
        getDrawerTitle,
        handleOpenSources: openSourcesPanel,
        handleOpenFiles: openFilesPanel,
        handleShowDriveBrowser: showDriveBrowserPanel,
        handleShowFilesDrawer: showFilesDrawer,
        handleClosePanel,
        handleOpenFilePreview: openFilePreviewPanel,
        handleClearFilter,
    } = useConversationPanelState();

    const { close: closeRightDrawer, isOpen: isRightDrawerOpen } = useRightPanel();
    const { artifactsView: isArtifactsViewEnabled, nativeComposer: isNativeComposerEnabled } = useLumoFlags();
    const usesNativeComposer = !canShowWebComposer(isNativeComposerEnabled);

    const { isPanelOpen, isFullscreen, exitFullscreen, closePanel, openArtifact, registry } = useArtifactContext();

    const { retryPanelState, handleRetryPanelToggle, handleRetryPanelClose, handleRetry } = useRetryPanel({
        messageChain,
        handleRegenerateMessage,
        isWebSearchButtonToggled,
    });

    const conversationId = conversation?.id;
    const messageLoadFailures = useLumoSelector((state) => state.messageLoadFailures);
    const space = useLumoSelector((state) => (conversation ? state.spaces[conversation.spaceId] : undefined));
    const isScheduledRun = space?.spaceType === SpaceType.Schedule;
    const { key, state } = useLocation<LumoLocationState>();

    useEffect(() => {
        // Allow navigation to the run history to open the drawer as well as expand the run list inside it.
        if (
            isScheduledRun &&
            state?.rightPanelOpen === undefined &&
            state?.expandedScheduleRuns === conversation?.spaceId
        ) {
            showFilesDrawer();
        }
    }, [
        conversation?.spaceId,
        isScheduledRun,
        key,
        state?.expandedScheduleRuns,
        state?.rightPanelOpen,
        showFilesDrawer,
    ]);

    const { exceedsLimit: imageLimitExceeded, exceedsPageLimit: pageLimitExceeded } = useImageLimitInfo(messageChain);
    usePrefetchPdfPageImages(messageChain);

    const conversationErrors = useLumoSelector((state) =>
        conversationId ? selectConversationErrors(state, conversationId) : []
    );

    const { isSmallScreen: isArtifactMobileLayout } = useIsLumoSmallScreen();
    const [panelWidthPct, setPanelWidthPct] = useState(55);
    const panelWidthPctRef = useRef(panelWidthPct);
    panelWidthPctRef.current = panelWidthPct;
    const dragWidthPctRef = useRef(panelWidthPct);

    const drawerArtifacts = useMemo(() => {
        if (!isArtifactsViewEnabled) {
            return [];
        }
        return getConversationArtifactsForDrawer(registry);
    }, [isArtifactsViewEnabled, registry]);

    const handleOpenFiles = useCallback(
        (message?: Parameters<typeof openFilesPanel>[0]) => {
            if (isPanelOpen) {
                closePanel();
            }
            openFilesPanel(message);
        },
        [closePanel, isPanelOpen, openFilesPanel]
    );

    const driveFilePickerRef = useRef<DriveFilePickerHandle>(null);

    const handleShowDriveBrowser = useCallback(() => {
        if (driveFilePickerRef.current) {
            driveFilePickerRef.current.open();
            return;
        }
        if (isPanelOpen) {
            closePanel();
        }
        showDriveBrowserPanel();
    }, [closePanel, isPanelOpen, showDriveBrowserPanel]);

    const handleOpenFilePreview = useCallback(
        (attachment: Parameters<typeof openFilePreviewPanel>[0]) => {
            if (isPanelOpen) {
                closePanel();
            }
            openFilePreviewPanel(attachment);
        },
        [closePanel, isPanelOpen, openFilePreviewPanel]
    );

    const handleOpenSources = useCallback(
        (message: Parameters<typeof openSourcesPanel>[0]) => {
            if (isPanelOpen) {
                closePanel();
            }
            openSourcesPanel(message);
        },
        [closePanel, isPanelOpen, openSourcesPanel]
    );

    const handleOpenArtifactFromDrawer = useCallback(
        (artifactId: string) => {
            closeRightDrawer();
            openArtifact(artifactId, undefined, 'drawer');
        },
        [closeRightDrawer, openArtifact]
    );

    const handleArtifactBackToFiles = useCallback(() => {
        closePanel();
        showFilesDrawer({ animate: true });
    }, [closePanel, showFilesDrawer]);

    useEffect(() => {
        setPanelFlexBasisPct(panelWidthPct);
    }, [panelWidthPct, setPanelFlexBasisPct]);

    useEffect(() => {
        if (isRightDrawerOpen && isPanelOpen) {
            closePanel();
        }
    }, [closePanel, isPanelOpen, isRightDrawerOpen]);

    const applyArtifactPanelWidthPct = useCallback(
        (pct: number) => {
            setPanelFlexBasisPct(pct);
        },
        [setPanelFlexBasisPct]
    );

    const handleArtifactResizePointerDown = useCallback(
        (e: React.PointerEvent<HTMLDivElement>) => {
            e.preventDefault();
            const handle = e.currentTarget;
            const pointerId = e.pointerId;
            handle.setPointerCapture(pointerId);

            const startX = e.clientX;
            const startPct = panelWidthPctRef.current;
            dragWidthPctRef.current = startPct;

            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';

            const handlePointerMove = (ev: PointerEvent) => {
                if (ev.pointerId !== pointerId) {
                    return;
                }
                const containerWidth =
                    artifactPanelContainerRef.current?.closest('.main-layout-component')?.clientWidth ??
                    window.innerWidth;
                const dx = ev.clientX - startX;
                const deltaPct = (dx / containerWidth) * 100;
                const newPct = Math.max(25, Math.min(75, startPct - deltaPct));
                dragWidthPctRef.current = newPct;
                applyArtifactPanelWidthPct(newPct);
            };

            const cleanup = () => {
                try {
                    handle.releasePointerCapture(pointerId);
                } catch {
                    // Handle may already be unmounted.
                }
                handle.removeEventListener('pointermove', handlePointerMove);
                handle.removeEventListener('pointerup', handlePointerUp);
                handle.removeEventListener('pointercancel', handlePointerUp);
                document.body.style.cursor = '';
                document.body.style.userSelect = '';
            };

            const handlePointerUp = (ev: PointerEvent) => {
                if (ev.pointerId !== pointerId) {
                    return;
                }
                setPanelWidthPct(dragWidthPctRef.current);
                cleanup();
            };

            handle.addEventListener('pointermove', handlePointerMove);
            handle.addEventListener('pointerup', handlePointerUp);
            handle.addEventListener('pointercancel', handlePointerUp);
        },
        [applyArtifactPanelWidthPct]
    );

    return (
        <>
            <LumoLayoutWithDrawer
                header={{
                    showNewChatButton: !isScheduledRun,
                    component: conversation && (
                        <ConversationHeader conversation={conversation} messageChain={messageChain} />
                    ),
                }}
                drawer={{
                    content: (
                        <>
                            {openPanel.type === 'sources' && openPanel.message && (
                                <WebSearchSourcesView
                                    message={openPanel.message}
                                    sourcesContainerRef={sourcesContainerRef}
                                    onClose={handleClosePanel}
                                />
                            )}
                            {openPanel.type === 'files' &&
                                isScheduledRun &&
                                conversation &&
                                !openPanel.autoShowDriveBrowser &&
                                !openPanel.filterMessage && (
                                    <ScheduledTaskRunPanel
                                        artifacts={drawerArtifacts}
                                        conversation={conversation}
                                        messageChain={messageChain}
                                        onClose={handleClosePanel}
                                        onOpenArtifact={handleOpenArtifactFromDrawer}
                                        scheduleName={space.schedule.name}
                                    />
                                )}
                            {openPanel.type === 'files' &&
                                (!isScheduledRun || openPanel.autoShowDriveBrowser || openPanel.filterMessage) && (
                                    <FilesManagementView
                                        key={openPanel.driveBrowserRequestId ?? 'files'}
                                        messageChain={messageChain}
                                        filesContainerRef={filesContainerRef}
                                        onClose={handleClosePanel}
                                        filterMessage={openPanel.filterMessage}
                                        onClearFilter={handleClearFilter}
                                        initialShowDriveBrowser={openPanel.autoShowDriveBrowser}
                                        spaceId={conversation?.spaceId}
                                        drawerArtifacts={drawerArtifacts}
                                        onOpenArtifact={handleOpenArtifactFromDrawer}
                                    />
                                )}
                            {openPanel.type === 'file-preview' && openPanel.attachment && (
                                <FilePreviewPanel
                                    attachment={openPanel.attachment}
                                    onBack={() => handleOpenFiles()}
                                    onClose={handleClosePanel}
                                    spaceId={conversation?.spaceId}
                                />
                            )}
                        </>
                    ),
                    title: getDrawerTitle(),
                }}
            >
                <div
                    ref={chatContainerRef}
                    className={clsx(
                        'conversation-split-row lumo-chat-container relative flex flex-column flex-1 w-full min-w-0 min-h-0 px-0 pt-3 overflow-hidden reset4print',
                        usesNativeComposer ? 'pb-2' : 'pb-8'
                    )}
                >
                    <div className="outer conversation-page-component reset4print flex flex-column flex-nowrap flex-1 w-full min-h-0 overflow-hidden radius-16">
                        <MessageChainComponent
                            messageChainRef={messageChainRef}
                            messageChain={messageChain}
                            handleRegenerateMessage={handleRegenerateMessage}
                            handleEditMessage={handleEditMessage}
                            getSiblingInfo={getSiblingInfo}
                            isGenerating={isGenerating}
                            sourcesContainerRef={sourcesContainerRef}
                            handleOpenSources={handleOpenSources}
                            handleOpenFiles={handleOpenFiles}
                            handleOpenFilePreview={handleOpenFilePreview}
                            onRetryPanelToggle={handleRetryPanelToggle}
                            composerContainerRef={composerContainerRef}
                            conversationId={conversationId}
                            messageLoadFailures={messageLoadFailures}
                            virtualizeLongHistory
                        />
                        <div className="flex flex-column flex-nowrap shrink-0 w-full px-8">
                            <ConversationSurvey isGenerating={isGenerating} />
                            <div
                                ref={composerContainerRef}
                                className="lumo-chat-item flex flex-column flex-nowrap shrink-0 w-full max-w-custom mx-auto no-print"
                                style={{ '--max-w-custom': '45rem' }}
                            >
                                <ComposerPreInputPortal>
                                    {conversationErrors.length > 0 && (
                                        <ErrorCard
                                            error={conversationErrors[0]}
                                            index={0}
                                            onRetry={handleRetryGeneration}
                                        />
                                    )}
                                    <FileAnalysisLimitUpsell conversationId={conversationId} />
                                    <ImageLimitNotice
                                        exceedsLimit={imageLimitExceeded}
                                        exceedsPageLimit={pageLimitExceeded}
                                    />
                                </ComposerPreInputPortal>
                                <ComposerComponent
                                    composerMode={ComposerMode.CONVERSATION}
                                    draftKey={draftKey}
                                    handleSendMessage={handleSendMessage}
                                    onAbort={canStopGeneration ? handleAbort : undefined}
                                    isGenerating={isGenerating}
                                    isProcessingAttachment={isProcessingAttachment}
                                    inputContainerRef={inputContainerRef}
                                    messageChain={messageChain}
                                    handleOpenFiles={handleOpenFiles}
                                    onShowDriveBrowser={handleShowDriveBrowser}
                                    onOpenFilePreview={handleOpenFilePreview}
                                    initialQuery={initialQuery}
                                    prefillQuery={prefillQuery}
                                    spaceId={conversation?.spaceId}
                                    canShowGuestNotificationCard
                                />
                                <DriveFilePicker
                                    ref={driveFilePickerRef}
                                    messageChain={messageChain}
                                    spaceId={conversation?.spaceId}
                                />
                            </div>
                        </div>
                        <p className="relative hidden my-2 lumo-body-small text-center lumo-color-glyph-mid md:block">
                            {c('collider_2025: Disclosure')
                                .t`${LUMO_SHORT_APP_NAME} can make mistakes. Please double-check responses.`}
                        </p>
                    </div>
                </div>
                <ArtifactPanelSlot>
                    {isPanelOpen && !isArtifactMobileLayout && !isFullscreen ? (
                        <div
                            ref={artifactPanelContainerRef}
                            className="artifact-panel-container relative flex flex-column min-w-0 h-full w-full border radius-16 lumo-bg-panel"
                        >
                            <div
                                className="artifact-panel-resize-handle"
                                onPointerDown={handleArtifactResizePointerDown}
                                aria-hidden
                            />
                            <div className="artifact-panel-content flex flex-column flex-1 min-h-0 min-w-0 overflow-hidden">
                                <ArtifactPanel isGenerating={isGenerating} onBackToFiles={handleArtifactBackToFiles} />
                            </div>
                        </div>
                    ) : null}
                </ArtifactPanelSlot>
                {retryPanelState.show && retryPanelState.buttonRef && (
                    <FloatingRetryPanel
                        buttonRef={retryPanelState.buttonRef}
                        onRetry={handleRetry}
                        onClose={handleRetryPanelClose}
                    />
                )}
                <ArtifactPanelMobileOverlay
                    isOpen={isPanelOpen && isArtifactMobileLayout}
                    isGenerating={isGenerating}
                />
                <ArtifactPanelFullscreenOverlay
                    isOpen={isPanelOpen && isFullscreen && !isArtifactMobileLayout}
                    isGenerating={isGenerating}
                    onExitFullscreen={exitFullscreen}
                />
            </LumoLayoutWithDrawer>
        </>
    );
};
const ConversationComponent = (props: ConversationComponentProps) => {
    const { messageChain } = useConversationActions();
    return (
        <ArtifactProvider
            conversationId={props.conversation?.id}
            linearChain={messageChain}
            isGenerating={props.isGenerating}
        >
            <ConversationLayout {...props} />
        </ArtifactProvider>
    );
};

export default ConversationComponent;
