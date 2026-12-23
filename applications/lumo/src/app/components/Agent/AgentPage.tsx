import { useCallback, useEffect } from 'react';
import { useParams } from 'react-router-dom';

import { c } from 'ttag';

import useDocumentTitle from '@proton/components/hooks/useDocumentTitle';

import { ProjectIcon } from '../../components/ProjectIcon/ProjectIcon';
import { LUMO_FULL_APP_TITLE } from '../../constants';
import { useSafeUser } from '../../contexts/SafeUserContext';
import type { RouteParams } from '../../entrypoint/auth/RouterContainer';
import { DEFAULT_AGENT_ICON } from '../../features/agents/constants';
import { useQueryParam, useSkillParam, useThemeParam } from '../../hooks';
import { useConversationAgent } from '../../hooks/useConversationAgent';
import { useLumoActions } from '../../hooks/useLumoActions';
import { useLumoNavigate as useNavigate } from '../../hooks/useLumoNavigate';
import { ArtifactCreationProvider } from '../../providers/ArtifactCreationProvider';
import { ConversationActionsProvider } from '../../providers/ConversationActionsProvider';
import { useConversation } from '../../providers/ConversationProvider';
import { DragAreaProvider } from '../../providers/DragAreaProvider';
import { useIsGuest } from '../../providers/IsGuestProvider';
import { ModelTierProvider } from '../../providers/ModelTierProvider';
import { WebSearchProvider } from '../../providers/WebSearchProvider';
import { useLumoMemoSelector, useLumoSelector } from '../../redux/hooks';
import {
    selectConversationById,
    selectMessagesByConversationId,
    selectProvisionalAttachments,
    selectSpaceByConversationId,
} from '../../redux/selectors';
import type { CustomAgent } from '../../redux/slices/lumoUserSettings';
import { ComposerMode, type ConversationId, ConversationStatus } from '../../types';
import { ComposerComponent } from '../Composer/ComposerComponent';
import AgentConversationComponent from './AgentConversationComponent';

import '../Conversation/Conversation.scss';

/**
 * Intro shown above the composer before the first message. When an agent is loaded via
 * `?skill=`, we surface its name and description so the user immediately understands what
 * this assistant can help with.
 */
const AgentWelcome = ({ agent }: { agent?: CustomAgent }) => {
    const title = agent?.name || LUMO_FULL_APP_TITLE;
    const description =
        agent?.description?.trim() ||
        c('collider_2025:Info').t`Ask a question to get started. Your conversation is private.`;

    return (
        <div className="flex flex-column items-center text-center gap-3 mb-6 px-4">
            <span
                className="ratio-square flex items-center justify-center w-custom radius-full lumo-bg-control-fill"
                style={{ '--w-custom': '4rem' } as React.CSSProperties}
            >
                <ProjectIcon iconId={agent?.icon || DEFAULT_AGENT_ICON} size={28} className="lumo-color-glyph" />
            </span>
            <h1 className="m-0 lumo-title-large">{title}</h1>
            <p
                className="max-w-custom m-0 lumo-color-glyph-mid"
                style={{ '--max-w-custom': '32rem' } as React.CSSProperties}
            >
                {description}
            </p>
        </div>
    );
};

const AgentPageInner = () => {
    const user = useSafeUser();
    const navigate = useNavigate();
    const { conversationId: curConversationId } = useParams<RouteParams>();
    const { setConversationId } = useConversation();

    const provisionalAttachments = useLumoSelector(selectProvisionalAttachments);
    const isGuest = useIsGuest();
    const initialQuery = useQueryParam('q', true, 'both', isGuest);

    // Activate an agent from a `?skill=<agentId>` link.
    useSkillParam();
    // Match the host page's theme when embedded (e.g. `?theme=dark` from the account iframe).
    useThemeParam();

    const { activeAgent } = useConversationAgent(curConversationId);

    const messageMap = useLumoMemoSelector(selectMessagesByConversationId, [curConversationId]);
    const conversation = useLumoSelector(selectConversationById(curConversationId));
    const space = useLumoSelector(selectSpaceByConversationId(curConversationId));

    const isGenerating = conversation?.status === ConversationStatus.GENERATING;

    const navigateCallback = useCallback((conversationId: ConversationId) => {
        navigate(`/c/${conversationId}`);
    }, []);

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

    useDocumentTitle(activeAgent?.name || LUMO_FULL_APP_TITLE);

    // Keep ConversationProvider in sync with the /c/:conversationId param.
    useEffect(() => {
        setConversationId(curConversationId);
        return () => setConversationId(undefined);
    }, [curConversationId, setConversationId]);

    // Guests have no remote persistence: if we land on a conversation that doesn't exist
    // locally (e.g. a stale link), fall back to the welcome screen.
    useEffect(() => {
        if (curConversationId && conversation === undefined) {
            navigate('/');
        }
    }, [curConversationId, conversation, navigate]);

    return (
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
            <div className="relative flex-1 min-h-0 flex flex-column flex-nowrap reset4print overflow-auto w-full">
                {!curConversationId ? (
                    <div
                        className="flex flex-column flex-nowrap flex-1 mx-auto justify-center w-full max-w-custom px-4 py-8"
                        style={{ '--max-w-custom': '43rem' } as React.CSSProperties}
                    >
                        <AgentWelcome agent={activeAgent} />
                        <ComposerComponent
                            composerMode={ComposerMode.NEW_CONVERSATION}
                            handleSendMessage={handleSendMessage}
                            isProcessingAttachment={isProcessingAttachment}
                            className="w-full"
                            initialQuery={initialQuery || undefined}
                            isAgent
                        />
                    </div>
                ) : (
                    <AgentConversationComponent
                        key={curConversationId}
                        conversation={conversation}
                        isGenerating={isGenerating}
                        isProcessingAttachment={isProcessingAttachment}
                        initialQuery={initialQuery || undefined}
                    />
                )}
            </div>
        </ConversationActionsProvider>
    );
};

/**
 * Simplified, single-agent chat surface served at `/agent?skill=<agentId>`. Runs in guest
 * mode (no authentication) for near-instant load, with no sidebar.
 */
export const AgentPage = () => {
    return (
        <DragAreaProvider>
            <WebSearchProvider>
                <ArtifactCreationProvider>
                    <ModelTierProvider>
                        <AgentPageInner />
                    </ModelTierProvider>
                </ArtifactCreationProvider>
            </WebSearchProvider>
        </DragAreaProvider>
    );
};
