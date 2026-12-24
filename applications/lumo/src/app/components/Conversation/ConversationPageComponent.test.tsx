import type { PropsWithChildren } from 'react';
import { Route, Router } from 'react-router-dom';

import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryHistory } from 'history';

import type { LumoLocationState } from '../../entrypoint/lumoRoutes';
import useComposerInput from '../../hooks/useComposerInput';
import { Role } from '../../types';
import type { ComposerComponentProps } from '../Composer/ComposerComponent';
import { ConversationPageComponent } from './ConversationPageComponent';
import { preloadConversationComponent } from './loadConversationComponent';

const { rendererImportStarted, send } = vi.hoisted(() => ({
    rendererImportStarted: vi.fn(),
    send: vi.fn(),
}));

vi.mock('@proton/components/hooks/useDocumentTitle', () => ({ default: () => {} }));
vi.mock('../../contexts/SafeUserContext', () => ({ useSafeUser: () => undefined }));
vi.mock('../../hooks', () => ({
    useDesktopQuickAsk: () => undefined,
    useQueryParam: () => null,
    useSkillParam: () => {},
}));
vi.mock('../../hooks/useGenerationInProgress', () => ({ useGenerationInProgress: () => false }));
vi.mock('../../hooks/useGenerationRecovery', () => ({ useGenerationRecovery: () => ({ hydrated: false }) }));
vi.mock('../../hooks/useLumoFlags', () => ({ useLumoFlags: () => ({}) }));
vi.mock('../../hooks/useLumoActions', () => ({
    useLumoActions: ({
        conversationId,
        navigateCallback,
    }: {
        conversationId?: string;
        navigateCallback: (id: string) => void;
    }) => ({
        messageChain: [{ role: Role.User, content: conversationId === 'saved' ? 'Saved prompt' : 'Just sent' }],
        attachmentRestore: { blocked: false },
        handleSendMessage: (text: string) => {
            send(text);
            navigateCallback('created');
        },
    }),
}));
vi.mock('../../providers/ArtifactCreationProvider', () => ({
    ArtifactCreationProvider: ({ children }: PropsWithChildren) => children,
}));
vi.mock('../../providers/ConversationProvider', () => ({ useConversation: () => ({ setConversationId: vi.fn() }) }));
vi.mock('../../providers/IsGuestProvider', () => ({ useIsGuest: () => true }));
vi.mock('../../providers/ModelTierProvider', () => ({
    ModelTierProvider: ({ children }: PropsWithChildren) => children,
}));
vi.mock('../../providers/WebSearchProvider', () => ({
    WebSearchProvider: ({ children }: PropsWithChildren) => children,
}));
vi.mock('../../redux/hooks', () => {
    const dispatch = vi.fn();
    return {
        useLumoDispatch: () => dispatch,
        useLumoMemoSelector: () => ({}),
        useLumoSelector: (select: (state: unknown) => unknown) =>
            select({
                composerActions: {},
                initialization: {},
                conversationPullState: { pulling: {}, listedMessageCount: {} },
            }),
    };
});
vi.mock('../../redux/selectors', () => ({
    selectConversationById: () => () => undefined,
    selectConversations: () => ({}),
    selectMessageAttachmentIds: () => [],
    selectMessagesByConversationId: () => ({}),
    selectProvisionalAttachments: () => [],
    selectSpaceByConversationId: () => () => undefined,
}));
vi.mock('../../features/aiPaperTrail/PaperTrailPanel', () => ({ default: () => null }));
vi.mock('../../features/desktopOnboarding/DesktopOnboardingProvider', () => ({
    useIsDesktopOnboardingBlocking: () => false,
}));
vi.mock('../../features/notification/ApertusAnnouncementPanel', () => ({ default: () => null }));
vi.mock('../../hooks/useIsLumoSmallScreen', () => ({ useIsLumoSmallScreen: () => ({ isSmallScreen: false }) }));
vi.mock('../../hooks/useShouldShowApertusAnnouncement', () => ({
    useShouldShowApertusAnnouncement: () => ({ shouldShowApertusAnnouncement: false }),
}));
vi.mock('../../layouts/LumoLayout', () => ({
    LumoLayoutWithDrawer: ({ children }: PropsWithChildren) => children,
}));
vi.mock('../../providers/GhostChatProvider', () => ({ useGhostChat: () => ({ isGhostChatMode: false }) }));
vi.mock('../Composer/ComposerComponent', () => ({
    ComposerComponent: ({ onUserEdit, handleSendMessage }: ComposerComponentProps) => {
        const input = useComposerInput({
            onUserEdit,
            onSubmitCallback: (text) => handleSendMessage(text, false),
        });

        return (
            <>
                <textarea
                    aria-label="Message"
                    value={input.value}
                    onChange={input.handleChange}
                    onFocus={input.onFocus}
                />
                <button onClick={input.handleSubmit}>Send</button>
                <button onClick={() => handleSendMessage('Just sent', false)}>Send without editing</button>
            </>
        );
    },
}));
vi.mock('../Composer/DriveFilePicker', () => ({ DriveFilePicker: () => null }));
vi.mock('../Files', () => ({ FilesManagementView: () => null }));
vi.mock('../Files/Common/FilePreviewModal', () => ({ FilePreviewModal: () => null }));
vi.mock('../Guest/PublicHeader', () => ({ PublicHeader: () => null }));
vi.mock('../TermsAndConditions', () => ({ default: () => null }));
vi.mock('../WhatsNew/WhatsNew', () => ({ default: () => null }));
vi.mock('./MainContainer/LumoCatAnimation', () => ({ default: () => null }));
vi.mock('./MainContainer/MainContainerFooter', () => ({ default: () => null }));
vi.mock('./useImageLimitInfo', () => ({ useImageLimitInfo: () => ({}) }));
vi.mock('./loadConversationComponent', { spy: true });
vi.mock('./ConversationComponent', () => {
    rendererImportStarted();
    return new Promise<never>(() => {});
});
vi.mock('./useConversationDecryptionGate', () => ({ useConversationDecryptionGate: () => false }));

const openPage = (history = createMemoryHistory<LumoLocationState>()) => {
    render(
        <Router history={history}>
            <Route path={['/c/:conversationId', '/']} component={ConversationPageComponent} />
        </Router>
    );
    return history;
};

beforeEach(() => {
    vi.clearAllMocks();
});

it('starts the renderer on the first edit and sends while the import is still pending', async () => {
    const history = openPage();
    const input = screen.getByRole('textbox', { name: 'Message' });
    fireEvent.focus(input);
    expect(preloadConversationComponent).not.toHaveBeenCalled();
    expect(rendererImportStarted).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'Just sent' } });
    expect(preloadConversationComponent).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(rendererImportStarted).toHaveBeenCalledTimes(1));
    expect(send).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(send).toHaveBeenCalledExactlyOnceWith('Just sent');
    expect(history.location.pathname).toBe('/c/created');
    expect(screen.getByText('Just sent')).toBeInTheDocument();
});

it('sends without a composer edit and leaves the prompt behind when opening a saved chat', () => {
    const history = openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Send without editing' }));
    expect(send).toHaveBeenCalledExactlyOnceWith('Just sent');
    expect(preloadConversationComponent).toHaveBeenCalledBefore(send);
    expect(screen.getByText('Just sent')).toBeInTheDocument();

    act(() => history.push('/c/saved'));
    expect(screen.queryByText('Saved prompt')).not.toBeInTheDocument();
    expect(screen.queryByText('Just sent')).not.toBeInTheDocument();

    act(() => history.goBack());
    expect(history.location.state).toEqual({ showSubmittedPrompt: true });
    expect(screen.queryByText('Just sent')).not.toBeInTheDocument();

    act(() => history.goForward());
    expect(screen.queryByText('Saved prompt')).not.toBeInTheDocument();
});

it('suppresses the prompt on initial load even when the history entry retained the flag', () => {
    openPage(
        createMemoryHistory<LumoLocationState>({
            initialEntries: [{ pathname: '/c/created', state: { showSubmittedPrompt: true } }],
        })
    );
    expect(screen.queryByText('Just sent')).not.toBeInTheDocument();
});
