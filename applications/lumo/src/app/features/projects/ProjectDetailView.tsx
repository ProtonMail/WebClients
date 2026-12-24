import { useCallback, useEffect, useMemo, useState } from 'react';
import { useHistory, useParams } from 'react-router-dom';

import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import lumoProjects from '@proton/styles/assets/img/lumo/lumo-projects.svg';

import { ComposerComponent } from '../../components/Composer/ComposerComponent';
import { sendMessage } from '../../components/Conversation/helper';
import { preloadConversationComponent } from '../../components/Conversation/loadConversationComponent';
import { FilesManagementView } from '../../components/Files';
import type { LumoLocationState } from '../../entrypoint/lumoRoutes';
import { usePersonalization } from '../../hooks';
import { useIsChatHistoryHydrating } from '../../hooks/useIsChatHistoryHydrating';
import { useIsLumoSmallScreen } from '../../hooks/useIsLumoSmallScreen';
import type { HandleSendMessage } from '../../hooks/useLumoActions';
import { useLumoFlags } from '../../hooks/useLumoFlags';
import { useLumoPlan } from '../../hooks/useLumoPlan';
import { LumoLayoutWithDrawer } from '../../layouts/LumoLayout';
import { ConversationExpirationLegend } from '../../layouts/sidepanel/ConversationExpirationLegend';
import { applyRetentionPolicy } from '../../layouts/sidepanel/helpers';
import { ArtifactCreationProvider } from '../../providers/ArtifactCreationProvider';
import { ModelTierProvider, useModelTier } from '../../providers/ModelTierProvider';
import { WebSearchProvider } from '../../providers/WebSearchProvider';
import { useLumoDispatch, useLumoSelector, useLumoStore } from '../../redux/hooks';
import {
    selectAttachmentsBySpaceId,
    selectConversationsBySpaceId,
    selectProvisionalAttachments,
    selectSpaceById,
} from '../../redux/selectors';
import { clearProvisionalAttachments, upsertAttachment } from '../../redux/slices/core/attachments';
import { addSpace, pullSpaceRequest, pushSpaceRequest } from '../../redux/slices/core/spaces';
import { generationRegistry } from '../../services/generation/generationRegistry';
import { ComposerMode, SpaceType, getProjectInfo } from '../../types';
import type { AllChatsFilterValue, AllChatsSortValue } from '../allChats/filterAllChatsConversations';
import { filterAllChatsConversations, getAllChatsEmptyVariant } from '../allChats/filterAllChatsConversations';
import { AllChatsEmptyState } from '../allChats/shared/AllChatsEmptyState';
import { ConversationListPanel } from '../allChats/shared/ConversationListPanel';
import { ProjectFilesPanel } from './ProjectFilesPanel';
import { ProjectEmptyState } from './components/ProjectEmptyState';
import { ProjectTitleSection } from './components/ProjectTitleSection';
import { getProjectCategory, getPromptSuggestionsForCategory } from './constants';
import { useNativeComposerProjectDetailVisibilityApi } from './hooks/useNativeComposerProjectDetailVisibilityApi';
import { useProjectActions } from './hooks/useProjectActions';
import { DeleteProjectModal } from './modals/DeleteProjectModal';
import { ProjectInstructionsModal } from './modals/ProjectInstructionsModal';
import type { Project } from './types';

import './ProjectDetailView.scss';

const PROJECT_EXCLUDED_FILTERS: AllChatsFilterValue[] = ['projects'];

interface RouteParams {
    projectId: string;
}

// TODO: clean up unused css
const ProjectDetailViewInner = () => {
    const { projectId } = useParams<RouteParams>();
    const history = useHistory<LumoLocationState>();
    const isDataHydrating = useIsChatHistoryHydrating();
    const dispatch = useLumoDispatch();
    const store = useLumoStore();
    const api = useApi();
    const [showSidebar] = useState(true);
    const [isEditorFocused, setIsEditorFocused] = useState(false);
    const [suggestedPrompt, setSuggestedPrompt] = useState<{ projectId: string; text: string }>();

    // Modal state
    const instructionsModal = useModalStateObject();
    const deleteModal = useModalStateObject();
    const sidebarModal = useModalStateObject();
    const driveBrowserModal = useModalStateObject();
    const { isSmallScreen: isMobileViewport } = useIsLumoSmallScreen();

    const { personalization } = usePersonalization();
    const { isThinkingEnabled, modelTier } = useModelTier();
    const {
        smoothRendering: ffSmoothRendering,
        externalTools: ffExternalTools,
        imageTools: ffImageTools,
        visualizationInstructions: ffVisualizationInstructions,
        artifactsView: ffArtifactsView,
        artifactSlides: ffArtifactSlides,
        retrievalTools: ffRetrievalTools,
    } = useLumoFlags();

    const space = useLumoSelector(selectSpaceById(projectId));
    const conversations = useLumoSelector(selectConversationsBySpaceId(projectId));
    const allConversations = Object.values(conversations);
    const { hasLumoPlus } = useLumoPlan();
    const [sort, setSort] = useState<AllChatsSortValue>('newest');
    const [filter, setFilter] = useState<AllChatsFilterValue>('all');
    const [isSelectionMode, setIsSelectionMode] = useState(false);

    // Project data
    const { project } = getProjectInfo(space);
    // translator: Fallback title for a project without a name.
    const projectName = project?.projectName || c('collider_2025:Title').t`Untitled Project`;
    const projectInstructions = project?.projectInstructions || '';
    const category = getProjectCategory(project?.projectIcon);

    const retainedConversations = applyRetentionPolicy(allConversations, hasLumoPlus);

    const projectConversations = useMemo(() => {
        return filterAllChatsConversations({
            conversations: Object.values(conversations),
            filter,
            searchQuery: '',
            rowDataMap: {},
            sort,
            hasLumoPlus,
            getState: store.getState,
        });
    }, [conversations, filter, sort, hasLumoPlus, store]);

    const spaceAttachments = useLumoSelector(selectAttachmentsBySpaceId(projectId));
    const provisionalAttachments = useLumoSelector(selectProvisionalAttachments);

    const { createConversationInProject, deleteProject } = useProjectActions();

    useEffect(() => {
        setSuggestedPrompt(undefined);
    }, [projectId]);

    // Sync space data when navigating to a project to ensure we have the latest state
    // This ensures project-level data (files, settings, linked folders) stays in sync across browsers
    useEffect(() => {
        if (!projectId) return;

        console.log(`Project navigation: pulling specific space to sync project ${projectId}`);
        dispatch(pullSpaceRequest({ id: projectId }));
    }, [dispatch, projectId]);

    const handleShowDriveBrowser = useCallback(() => {
        // Show Drive browser in a modal
        driveBrowserModal.openModal(true);
    }, [driveBrowserModal]);

    const handleSendInProject = useCallback<HandleSendMessage>(
        async (
            content,
            webSearchEnabled,
            imageOptions,
            _isFromQueryParam,
            _artifactRevisionTargetId,
            onAccepted,
            waitForLock
        ) => {
            if (waitForLock?.aborted) return;
            if (!content.trim() && provisionalAttachments.length === 0) {
                return;
            }
            preloadConversationComponent();
            const conversationId = createConversationInProject(projectId);
            if (!conversationId) {
                return;
            }
            const projectLocation = history.location;
            let controller: AbortController;
            try {
                controller = waitForLock
                    ? await generationRegistry.startExclusive(conversationId, { waitForLock })
                    : await generationRegistry.startExclusive(conversationId);
            } catch (error) {
                if (waitForLock?.aborted) return;
                throw error;
            }

            try {
                // Send the message using the helper function
                // sendMessage returns a thunk, so we need to dispatch it
                console.log('Sending message...');
                const sentAttachmentIds = provisionalAttachments.map((a) => a.id);
                for (const att of provisionalAttachments) {
                    if (!att.spaceId) {
                        dispatch(upsertAttachment({ ...att, conversationContext: true }));
                    }
                }
                await dispatch(
                    sendMessage({
                        applicationContext: {
                            api,
                            signal: controller.signal,
                        },
                        newMessageData: {
                            content,
                            attachments: provisionalAttachments,
                        },
                        conversationContext: {
                            spaceId: projectId,
                            conversationId,
                            // Include provisional attachments so prepareTurns can resolve their
                            // full content (e.g. @mention files). sendMessage will merge RAG
                            // results on top of this list.
                            allConversationAttachments: [...provisionalAttachments],
                            messageChain: [],
                            contextFilters: [],
                        },
                        uiContext: {
                            onUserMessageAdded: onAccepted,
                            navigateCallback: (newConvId: string) => {
                                if (history.location === projectLocation) {
                                    history.push(`/c/${newConvId}`, { showSubmittedPrompt: true });
                                }
                            },
                            enableExternalTools: webSearchEnabled && ffExternalTools,
                            enableImageTools: ffImageTools,
                            enableSmoothing: ffSmoothRendering,
                            enableReasoning: isThinkingEnabled,
                            modelTier,
                            imageAspectRatio: imageOptions?.aspectRatio,
                            canvasModeActive: false,
                            enableRetrievalTools: ffRetrievalTools,
                        },
                        settingsContext: {
                            personalization,
                            isArtifactsViewFeatureEnabled: ffArtifactsView,
                            isArtifactSlidesFeatureEnabled: ffArtifactSlides,
                            isVisualizationInstructionsFeatureEnabled: ffVisualizationInstructions,
                            hasLumoPlus,
                        },
                    })
                );

                // Clear mention-only provisionals now that the message has been sent.
                // Uploaded provisionals (non-mention) were already promoted to the project
                // space by sendMessage → assignProvisionalAttachmentsToSpace.
                dispatch(clearProvisionalAttachments({ preserveIds: sentAttachmentIds }));
                console.log('Message sent successfully');
            } catch (error) {
                if (controller.signal.aborted) {
                    return;
                }
                console.error('Error in handleSendInProject:', error);
                throw error; // Re-throw to see it in error boundary
            } finally {
                generationRegistry.finish(conversationId, controller);
            }
        },
        [
            api,
            dispatch,
            projectId,
            provisionalAttachments,
            createConversationInProject,
            history,
            ffExternalTools,
            ffImageTools,
            ffSmoothRendering,
            ffArtifactsView,
            ffArtifactSlides,
            ffRetrievalTools,
            ffVisualizationInstructions,
            personalization,
            hasLumoPlus,
            isThinkingEnabled,
            modelTier,
        ]
    );

    // Hide the native composer while these modals are open on mobile, so it
    // doesn't overlap them when the keyboard shows. Only on mobile: on larger
    // screens the composer's own logic decides when to show it.
    useNativeComposerProjectDetailVisibilityApi(sidebarModal.render || (isMobileViewport && instructionsModal.render));

    const handleSaveTitle = useCallback(
        (newTitle: string) => {
            if (!space || space.spaceType !== SpaceType.Project) return;
            dispatch(addSpace({ ...space, projectName: newTitle }));
            dispatch(pushSpaceRequest({ id: projectId }));
        },
        [space, dispatch, projectId]
    );

    if (!space || space.spaceType !== SpaceType.Project) {
        if (isDataHydrating) {
            return (
                <div className="project-detail-not-found gap-4 p-10 flex flex-column items-center justify-center">
                    <Loader size="medium" />
                    <p className="m-0 lumo-color-glyph-mid">{c('collider_2025:Info').t`Loading…`}</p>
                </div>
            );
        }

        return (
            <div className="project-detail-not-found gap-4 p-10 flex flex-column items-center justify-center">
                <img
                    src={lumoProjects}
                    alt={
                        // translator: Accessible description of the project illustration. Projects organize chats, instructions, and files.
                        c('collider_2025:Label').t`Projects`
                    }
                    width={200}
                />
                <h2 className="lumo-title-large">{c('collider_2025:Error').t`Project not found`}</h2>
                <Button onClick={() => history.push('/projects')}>
                    {c('collider_2025:Button').t`Back to projects`}
                </Button>
            </div>
        );
    }

    // Count files for this space (exclude auto-retrieved and require filename to match ProjectFilesPanel)
    const fileCount = Object.values(spaceAttachments).filter(
        (att) => !att.error && !att.autoRetrieved && att.filename
    ).length;

    // Get prompt suggestions based on project category (only shown when no conversations exist)
    const promptSuggestions = retainedConversations.length === 0 ? getPromptSuggestionsForCategory(category.id) : [];

    // Create a Project object for the delete modal
    // Use allConversations.length for the total count (not filtered by conversation limit)
    const projectForModal: Project = {
        id: projectId,
        name: projectName,
        description: projectInstructions,
        fileCount,
        conversationCount: allConversations.length,
        spaceId: projectId,
    };

    const handleDelete = () => {
        void deleteProject(projectId);
    };

    return (
        <LumoLayoutWithDrawer
            header={{
                component: (
                    <ProjectTitleSection
                        projectId={projectId}
                        projectName={projectName}
                        categoryIcon={category.icon}
                        onSaveTitle={handleSaveTitle}
                        onDeleteProject={() => deleteModal.openModal(true)}
                    />
                ),
            }}
            drawer={{
                content: (
                    <ProjectFilesPanel
                        key={projectId}
                        projectId={projectId}
                        instructions={projectInstructions}
                        onEditInstructions={() => instructionsModal.openModal(true)}
                    />
                ),
                title: c('collider_2025:Title').t`Project knowledge`,
            }}
        >
            <div className="project-detail-view p-0 m-0 flex flex-column">
                <div
                    className={`project-detail-content flex-1 relative overflow-hidden ${showSidebar ? 'with-sidebar' : 'without-sidebar'}`}
                >
                    {/* Main area - similar to 'outer' in lumo-chat-container */}
                    <div className="outer">
                        <div className="project-detail-main px-8 pt-2">
                            {retainedConversations.length === 0 ? (
                                <ProjectEmptyState
                                    promptSuggestions={promptSuggestions}
                                    onSelectSuggestion={(text) => setSuggestedPrompt({ projectId, text })}
                                />
                            ) : (
                                <div
                                    className="project-detail-conversations w-full max-w-custom mx-auto"
                                    style={{ '--max-w-custom': '60rem' }}
                                >
                                    <ConversationExpirationLegend conversations={retainedConversations} />
                                    <ConversationListPanel
                                        title={c('collider_2025:Title').t`Chats`}
                                        titleAs="h2"
                                        conversations={projectConversations}
                                        filter={filter}
                                        onFilterChange={setFilter}
                                        excludedFilters={PROJECT_EXCLUDED_FILTERS}
                                        sort={sort}
                                        onSortChange={setSort}
                                        isSelectionMode={isSelectionMode}
                                        onSelectionModeChange={setIsSelectionMode}
                                        isMobileLayout={isMobileViewport}
                                        isLoading={false}
                                        showProjectLink={false}
                                        allowMovingProjectChats
                                        emptyState={
                                            <AllChatsEmptyState variant={getAllChatsEmptyVariant('', filter)} />
                                        }
                                    />
                                </div>
                            )}

                            <div className="project-detail-composer mt-auto mx-auto pt-6 pb-0 px-0">
                                <ComposerComponent
                                    key={projectId}
                                    handleSendMessage={handleSendInProject}
                                    onUserEdit={preloadConversationComponent}
                                    isProcessingAttachment={false}
                                    className="w-full"
                                    composerMode={ComposerMode.PROJECT}
                                    draftKey={`project:${projectId}`}
                                    setIsEditorFocused={setIsEditorFocused}
                                    isEditorFocused={isEditorFocused}
                                    canShowLumoUpsellToggle={false}
                                    prefillQuery={
                                        suggestedPrompt?.projectId === projectId ? suggestedPrompt.text : undefined
                                    }
                                    spaceId={projectId}
                                    onShowDriveBrowser={handleShowDriveBrowser}
                                />
                                <p className="mt-2 lumo-body-small text-center lumo-color-glyph-mid">
                                    {c('collider_2025: Disclosure')
                                        .t`${LUMO_SHORT_APP_NAME} can make mistakes. Please double-check responses.`}
                                </p>
                            </div>
                        </div>
                    </div>

                    {/* Sidepanel - Desktop only
                    {!isMobileViewport && showSidebar && (
                        <ProjectFilesPanel
                            key={projectId}
                            projectId={projectId}
                            instructions={projectInstructions}
                            onEditInstructions={() => instructionsModal.openModal(true)}
                        />
                    )} */}
                </div>

                {/* Mobile Sidebar Modal
            {isMobileViewport && sidebarModal.render && (
                <ModalTwo {...sidebarModal.modalProps} size="large" className="project-files-modal">
                    <ModalTwoHeader
                        title={c('collider_2025:Title').t`Settings`}
                        closeButtonProps={{ onClick: () => sidebarModal.openModal(false) }}
                    />
                    <ModalTwoContent>
                        <ProjectFilesPanel
                            key={projectId}
                            projectId={projectId}
                            instructions={projectInstructions}
                            onEditInstructions={() => {
                                sidebarModal.openModal(false);
                                instructionsModal.openModal(true);
                            }}
                            modal
                        />
                    </ModalTwoContent>
                </ModalTwo>
            )} */}

                {instructionsModal.render && (
                    <ProjectInstructionsModal
                        {...instructionsModal.modalProps}
                        projectId={projectId}
                        currentInstructions={projectInstructions}
                        space={space}
                    />
                )}

                {deleteModal.render && (
                    <DeleteProjectModal
                        {...deleteModal.modalProps}
                        project={projectForModal}
                        onConfirmDelete={handleDelete}
                    />
                )}

                {/* Drive Browser Modal */}
                {driveBrowserModal.render && (
                    <FilesManagementView
                        messageChain={[]}
                        filesContainerRef={{ current: null }}
                        onClose={driveBrowserModal.modalProps.onClose}
                        modalProps={driveBrowserModal.modalProps}
                        initialShowDriveBrowser={true}
                        forceModal={true}
                        spaceId={projectId}
                    />
                )}
            </div>
        </LumoLayoutWithDrawer>
    );
};

export const ProjectDetailView = () => {
    return (
        <WebSearchProvider>
            <ArtifactCreationProvider>
                <ModelTierProvider>
                    <ProjectDetailViewInner />
                </ModelTierProvider>
            </ArtifactCreationProvider>
        </WebSearchProvider>
    );
};
