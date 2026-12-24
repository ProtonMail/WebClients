import { Suspense, lazy, useCallback, useEffect, useRef } from 'react';
import { useHistory, useLocation, useParams, useRouteMatch } from 'react-router-dom';

import useDocumentTitle from '@proton/components/hooks/useDocumentTitle';

import { LUMO_FULL_APP_TITLE } from '../../constants';
import { useSafeUser } from '../../contexts/SafeUserContext';
import type { RouteParams } from '../../entrypoint/auth/RouterContainer';
import type { LumoLocationState } from '../../entrypoint/lumoRoutes';
import { useDesktopQuickAsk, useQueryParam, useSkillParam } from '../../hooks';
import { useGenerationInProgress } from '../../hooks/useGenerationInProgress';
import { useGenerationRecovery } from '../../hooks/useGenerationRecovery';
import { useLumoActions } from '../../hooks/useLumoActions';
import { useLumoFlags } from '../../hooks/useLumoFlags';
import { ArtifactCreationProvider } from '../../providers/ArtifactCreationProvider';
import { ConversationActionsProvider } from '../../providers/ConversationActionsProvider';
import { useConversation } from '../../providers/ConversationProvider';
import { useIsGuest } from '../../providers/IsGuestProvider';
import { ModelTierProvider } from '../../providers/ModelTierProvider';
import { WebSearchProvider } from '../../providers/WebSearchProvider';
import { useLumoDispatch, useLumoMemoSelector, useLumoSelector } from '../../redux/hooks';
import {
    selectConversationById,
    selectConversations,
    selectMessageAttachmentIds,
    selectMessagesByConversationId,
    selectProvisionalAttachments,
    selectSpaceByConversationId,
} from '../../redux/selectors';
import { clearPendingPrefill } from '../../redux/slices/composerActions';
import { resetAllContextFilters } from '../../redux/slices/contextFilters';
import { clearProvisionalAttachments } from '../../redux/slices/core/attachments';
import { EMPTY_CONVERSATION_MAP, pullConversationRequest } from '../../redux/slices/core/conversations';
import type { ConversationId } from '../../types';
import { ConversationStatus, Role } from '../../types';
import ConversationSkeleton from '../ConversationSkeleton';
import { ConversationDecrypting } from './ConversationDecrypting';
import { ConversationRenderer } from './ConversationRenderer';
import MainContainer from './MainContainer';
import { preloadConversationComponent } from './loadConversationComponent';
import { useConversationDecryptionGate } from './useConversationDecryptionGate';

import './Conversation.scss';

const LibraryView = lazy(() => {
    return import('../../features/library/LibraryView').then((m) => {
        return { default: m.LibraryView };
    });
});

const GalleryView = lazy(() => {
    return import('../../features/gallery/GalleryView').then((m) => {
        return { default: m.GalleryView };
    });
});

const ConversationPageComponentInner = () => {
    // ** Hooks **
    const user = useSafeUser(); // Get user from context (undefined for guests)
    const history = useHistory<LumoLocationState>();
    const { state: locationState } = useLocation<LumoLocationState>();
    const dispatch = useLumoDispatch();
    const { artifactsView, imageTools } = useLumoFlags();
    const isLibraryRoute = !!useRouteMatch({ path: '/library', exact: true }) && artifactsView;
    const isGalleryRoute = !!useRouteMatch({ path: '/images', exact: true }) && imageTools && !artifactsView;
    const { conversationId: curConversationId } = useParams<RouteParams>();
    const { setConversationId } = useConversation();
    const isGuest = useIsGuest();
    const provisionalAttachments = useLumoSelector(selectProvisionalAttachments);
    const messageAttachmentIds = useLumoSelector(selectMessageAttachmentIds);
    const messageAttachmentIdsRef = useRef(messageAttachmentIds);
    messageAttachmentIdsRef.current = messageAttachmentIds;
    const prevConversationIdRef = useRef<ConversationId | undefined>(undefined);
    // ?q= auto-send is guest-only; signed-in users ignore it (param is still stripped from the URL).
    const urlQuery = useQueryParam('q', true, 'both', isGuest);
    // The desktop quick-ask shortcut hands its question over through the shell, never through `q`.
    const quickAskQuery = useDesktopQuickAsk();
    const initialQuery = urlQuery ?? quickAskQuery;
    const prefillQuery = useQueryParam('prefill');

    // Activate an agent from a `?skill=<agentId>` link.
    useSkillParam();

    // Prefill text injected from within the conversation (e.g. style change on an inline image).
    const pendingPrefill = useLumoSelector((state) => state.composerActions.pendingPrefill);
    useEffect(() => {
        if (pendingPrefill) dispatch(clearPendingPrefill());
    }, [pendingPrefill, dispatch]);

    // ** Selectors **
    const messageMap = useLumoMemoSelector(selectMessagesByConversationId, [curConversationId]);
    const conversation = useLumoSelector(selectConversationById(curConversationId));
    const conversations = useLumoSelector(selectConversations);
    const space = useLumoSelector(selectSpaceByConversationId(curConversationId));

    // ** Derived values **
    const reduxLoadedFromIdb = useLumoSelector((state) => state.initialization.reduxLoadedFromIdb);
    const {
        modal: recoveryModal,
        hydrated: recoveryHydrated,
        isPaused: isRecoveryPaused,
    } = useGenerationRecovery(curConversationId, isGuest || reduxLoadedFromIdb);
    const remoteWasSynced = conversations !== EMPTY_CONVERSATION_MAP && reduxLoadedFromIdb;
    const generationInProgress = useGenerationInProgress(curConversationId);
    const isGenerating = generationInProgress || conversation?.status === ConversationStatus.GENERATING;
    const pulledConversationIdRef = useRef<ConversationId | undefined>(undefined);
    const pulledAfterGenerationRef = useRef(false);

    const isPulling = useLumoSelector(
        (state) => curConversationId !== undefined && !!state.conversationPullState.pulling[curConversationId]
    );
    const listedMessageCount = useLumoSelector((state) =>
        curConversationId === undefined ? undefined : state.conversationPullState.listedMessageCount[curConversationId]
    );
    const messageLoadFailures = useLumoSelector((state) => state.messageLoadFailures);

    const navigateCallback = useCallback(
        (conversationId: ConversationId) => {
            history.push(`/c/${conversationId}`, curConversationId ? undefined : { showSubmittedPrompt: true });
        },
        [curConversationId, history]
    );

    const {
        messageChain,
        attachmentRestore,
        handleSendMessage,
        handleSendArtifactAction,
        handleSendAskUserQuestionsToolResponse,
        handleSendCreateScheduleToolResponse,
        handleSaveManualArtifactEdit,
        handleEditMessage,
        handleRegenerateMessage,
        getSiblingInfo,
        messageChainRef,
        handleAbort,
        handleRetryGeneration,
    } = useLumoActions({
        user,
        conversationId: curConversationId,
        space,
        messageMap,
        provisionalAttachments,
        navigateCallback,
    });
    const isProcessingAttachment = attachmentRestore.blocked || provisionalAttachments.some((a) => a.processing);

    const submittedText =
        curConversationId && history.action === 'PUSH' && locationState?.showSubmittedPrompt
            ? messageChain.find((message) => message.role === Role.User)?.content
            : undefined;

    const isDecrypting = useConversationDecryptionGate({
        conversationId: curConversationId,
        messageChain,
        isSynced: isGuest || remoteWasSynced,
        isPulling,
        listedMessageCount,
        messageLoadFailures,
        isGenerating,
    });

    // ** Effects & related **

    // Set document title - never expose the conversation title in the tab for privacy
    useDocumentTitle(LUMO_FULL_APP_TITLE);

    useEffect(() => {
        if (curConversationId) preloadConversationComponent();
    }, [curConversationId]);

    // Synchronize the /c/:conversationId parameter with ConversationProvider.
    useEffect(() => {
        setConversationId(curConversationId);

        // Clear context filters and provisional attachments when switching conversations
        // to prevent them from previous conversations affecting the current one.
        // Only run when the conversation ID actually changes — not on message updates.
        if (curConversationId && prevConversationIdRef.current !== curConversationId) {
            dispatch(resetAllContextFilters());
            dispatch(clearProvisionalAttachments({ preserveIds: messageAttachmentIdsRef.current }));
        }

        prevConversationIdRef.current = curConversationId;
        return () => setConversationId(undefined);
    }, [curConversationId, dispatch]);

    useEffect(() => {
        pulledConversationIdRef.current = undefined;
        pulledAfterGenerationRef.current = false;
    }, [curConversationId]);

    // When browsing to a new conversation, we do two things:
    //   1. Check if this id really exists, if not navigate away asap
    //     - Otherwise, the user may post messages to a nonexistent conversation id
    //   2. Initiate a background sync of the conversation messages.
    //     - Before that time, conversations are only fetched shallowly: title and metadata,
    //       but not the messages, because they're expensive to read from storage.
    //     - getConversationRequest() will fetch the message list, then fetch the messages individually.
    //     - The redux state is refreshed with the arrival of new messages, which should update the UI.
    //     - This sync only happens in auth mode, since guests don't have remote persistence.
    useEffect(
        () => {
            if (!curConversationId || !recoveryHydrated) return;
            if (isGuest) {
                const conversationExistsLocally = conversation !== undefined;
                if (!conversationExistsLocally) {
                    console.log('conversation does not exist locally, going home');
                    history.push('/');
                }
            } /* !isGuest */ else {
                console.log('new conversation effect: persistence.ready check');

                // Wait until the IDB rehydration has completed before pulling.
                if (!remoteWasSynced) {
                    return;
                }

                console.log('new conversation effect: local existence check');
                const conversationDoesNotExistLocally = conversation === undefined;
                if (conversationDoesNotExistLocally) {
                    console.log('conversation does not exist locally, going home');
                    history.push('/');
                    return;
                }

                // Don't refresh the conversation if the message is being generated. This would cause
                // the message being generated (more up-to-date locally) to be replaced by an older remote copy.
                console.log('new conversation effect: isGenerating check');
                if (isGenerating) {
                    pulledAfterGenerationRef.current = false;
                    return;
                }

                const isNewConversation = pulledConversationIdRef.current !== curConversationId;
                const shouldPullAfterGeneration = !pulledAfterGenerationRef.current;

                if (!isNewConversation && !shouldPullAfterGeneration) {
                    return;
                }

                if (isNewConversation) {
                    pulledConversationIdRef.current = curConversationId;
                }

                pulledAfterGenerationRef.current = true;

                // Initiate bg sync, fetch messages.
                // If successful, this will change the redux state and the component will be reloaded
                // with `messageMap` filled. This won't re-run the effect however.
                console.log(
                    `new conversation effect: calling getConversationRequest(curConversationId=${curConversationId})`
                );
                void dispatch(pullConversationRequest({ id: curConversationId }));
            }
        },
        // This effect is meant to run when we browse to a different /c/:conversation_id.
        // It is also re-ran if the remote gets synced for the first time
        // (remoteWasSynced will transition from false to true).
        // It is deliberately not re-ran when the conversation object changes (e.g. new title) or
        // when the messageMap changes (e.g. new message posted).
        [dispatch, curConversationId, remoteWasSynced, conversation, isGenerating, history, isGuest, recoveryHydrated]
    );

    // ** Main layout **
    return (
        <>
            {recoveryModal}
            <ConversationActionsProvider
                handleSendMessage={handleSendMessage}
                handleSendArtifactAction={handleSendArtifactAction}
                handleSendAskUserQuestionsToolResponse={handleSendAskUserQuestionsToolResponse}
                handleSendCreateScheduleToolResponse={handleSendCreateScheduleToolResponse}
                handleSaveManualArtifactEdit={handleSaveManualArtifactEdit}
                handleAbort={handleAbort}
                handleEditMessage={handleEditMessage}
                handleRegenerateMessage={handleRegenerateMessage}
                getSiblingInfo={getSiblingInfo}
                handleRetryGeneration={handleRetryGeneration}
                messageChain={messageChain}
                messageChainRef={messageChainRef}
            >
                <div className="conversation-page-component relative flex-1 min-h-0 flex flex-column *:min-size-auto flex-nowrap reset4print overflow-auto radius-16">
                    {/* <Header conversation={conversation} /> */}
                    {!curConversationId && isLibraryRoute && (
                        <Suspense fallback={<ConversationSkeleton />}>
                            <LibraryView
                                isProcessingAttachment={isProcessingAttachment}
                                prefillQuery={prefillQuery || undefined}
                            />
                        </Suspense>
                    )}
                    {!curConversationId && isGalleryRoute && (
                        <Suspense fallback={<ConversationSkeleton />}>
                            <GalleryView
                                isProcessingAttachment={isProcessingAttachment}
                                prefillQuery={prefillQuery || undefined}
                            />
                        </Suspense>
                    )}
                    {!curConversationId && !isLibraryRoute && !isGalleryRoute && (
                        <MainContainer
                            isProcessingAttachment={isProcessingAttachment}
                            initialQuery={initialQuery || undefined}
                            prefillQuery={prefillQuery || undefined}
                        />
                    )}
                    {curConversationId && isDecrypting && <ConversationDecrypting />}
                    {curConversationId && !isDecrypting && (
                        <ConversationRenderer
                            key={curConversationId}
                            draftKey={conversation?.ghost ? undefined : `conversation:${curConversationId}`}
                            conversation={conversation}
                            isGenerating={isGenerating}
                            canStopGeneration={generationInProgress || isRecoveryPaused}
                            isProcessingAttachment={isProcessingAttachment}
                            initialQuery={initialQuery || undefined}
                            prefillQuery={pendingPrefill || undefined}
                            submittedText={submittedText}
                            onAbort={handleAbort}
                        />
                    )}
                </div>
            </ConversationActionsProvider>
        </>
    );
};

export const ConversationPageComponent = () => {
    const { conversationId } = useParams<RouteParams>();
    return (
        <WebSearchProvider>
            <ArtifactCreationProvider>
                <ModelTierProvider conversationId={conversationId}>
                    <ConversationPageComponentInner />
                </ModelTierProvider>
            </ArtifactCreationProvider>
        </WebSearchProvider>
    );
};
