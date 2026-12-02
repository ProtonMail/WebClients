import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { isDesktopEnvironment } from '@proton/lumo-api-client/core/desktop-tools';
import { LumoClientType } from '@proton/lumo-api-client/types-api';

import { setNativeComposerVisibility } from '../../remote/nativeComposerBridgeHelpers';
import { getLastRequestForMessage } from '../../services/feedback/lastRequestStore';
import type { Message } from '../../types';
import { Role } from '../../types-api';
import { hasSeenNegativeFeedbackIntro } from '../../util/feedbackIntroStorage';
import { getLumoFeatureFlagsForChatCompletions } from '../../util/unleashFeatureFlags';
import { canUseNativeRightPanelLayout, getNativeAppInfo } from '../../util/userAgent';
import AssistantFeedbackModal from './AssistantFeedbackModal';

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => api }));
vi.mock('@proton/lumo-api-client/core/desktop-tools', () => ({ isDesktopEnvironment: vi.fn() }));
vi.mock('../../services/feedback/lastRequestStore');
vi.mock('../../util/unleashFeatureFlags');
vi.mock('../../messageTree', () => ({ buildLinearChain: () => [] }));
vi.mock('../../redux/selectors', () => ({
    selectMessageById: () => () => undefined,
    selectMessageHasGeneratedImages: () => () => false,
    selectMessagesByConversationId: () => () => ({}),
}));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_VERSION: 'test' }) }));
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: vi.fn() }),
}));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ __esModule: true, default: () => vi.fn() }));
vi.mock('../../redux/hooks', () => ({ useLumoSelector: () => false, useLumoStore: () => ({ getState: vi.fn() }) }));
vi.mock('../../hooks/useLumoFlags', () => ({ useLumoFlags: () => ({ nativeComposer: true }) }));
vi.mock('../../hooks/useIsLumoSmallScreen', () => ({ useIsLumoSmallScreen: () => ({ isSmallScreen: false }) }));
vi.mock('../../providers/RightPanelProvider', () => ({
    useOptionalRightPanel: () => ({ isOpen: true, isOverlay: false }),
}));
vi.mock('../../remote/nativeComposerBridgeHelpers');
vi.mock('../../util/userAgent', () => ({
    canShowWebComposer: () => false,
    canUseNativeSidebarLayout: () => true,
    canUseNativeRightPanelLayout: vi.fn(),
    getNativeAppInfo: vi.fn(),
}));
vi.mock('../../util/feedbackIntroStorage', () => ({
    hasSeenNegativeFeedbackIntro: vi.fn(),
    hasSeenPositiveFeedbackIntro: () => true,
}));

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(isDesktopEnvironment).mockReturnValue(false);
    vi.mocked(getNativeAppInfo).mockReturnValue({ platform: 'ios', version: '2.2.0' });
});

it.each([
    { introSeen: false, canFitRightPanel: false, dismiss: () => screen.findByTestId('modal:close') },
    { introSeen: true, canFitRightPanel: false, dismiss: () => screen.findByText('Cancel') },
    { introSeen: false, canFitRightPanel: true, dismiss: () => screen.findByTestId('modal:close') },
    { introSeen: true, canFitRightPanel: true, dismiss: () => screen.findByText('Cancel') },
])(
    'restores the fitted or covered layout after feedback closes (intro seen: $introSeen, fitting supported: $canFitRightPanel)',
    async ({ introSeen, canFitRightPanel, dismiss }) => {
        vi.mocked(canUseNativeRightPanelLayout).mockReturnValue(canFitRightPanel);
        vi.mocked(hasSeenNegativeFeedbackIntro).mockReturnValue(introSeen);
        const message: Message = {
            id: 'response',
            conversationId: 'conversation',
            createdAt: '2026-11-04T12:00:00Z',
            role: Role.Assistant,
            status: 'succeeded',
            content: 'Disposable test response',
        };
        render(
            <AssistantFeedbackModal
                message={message}
                disabled={false}
                feedbackSubmitted={false}
                setFeedbackSubmitted={vi.fn()}
            />
        );
        fireEvent.click(screen.getByRole('button', { name: 'Report an issue' }));
        expect(setNativeComposerVisibility).toHaveBeenLastCalledWith(false);

        fireEvent.click(await dismiss());

        await waitFor(() => expect(setNativeComposerVisibility).toHaveBeenLastCalledWith(canFitRightPanel));
    }
);

it.each([
    { sentiment: 'Positive', includeHistory: false, recordedFlags: true },
    { sentiment: 'Negative', includeHistory: false, recordedFlags: true },
    { sentiment: 'Negative', includeHistory: true, recordedFlags: true },
    { sentiment: 'Positive', includeHistory: false, recordedFlags: false },
])(
    'sends feature flags independently of history ($sentiment, history: $includeHistory, recorded: $recordedFlags)',
    async ({ sentiment, includeHistory, recordedFlags }) => {
        const generationFlags = { LumoAnswerNow: 'false', LumoExperiment: 'B' };
        const currentFlags = { LumoAnswerNow: 'true', LumoExperiment: 'A' };
        vi.mocked(getLastRequestForMessage).mockReturnValue(
            recordedFlags
                ? {
                      model: 'lumo-max',
                      stream: true,
                      messages: [],
                      lumo: { client_type: LumoClientType.Frontend, feature_flags: generationFlags },
                  }
                : undefined
        );
        vi.mocked(getLumoFeatureFlagsForChatCompletions).mockReturnValue(currentFlags);
        vi.mocked(hasSeenNegativeFeedbackIntro).mockReturnValue(true);
        render(
            <AssistantFeedbackModal
                message={{
                    id: 'response',
                    conversationId: 'conversation',
                    createdAt: '2026-11-04T12:00:00Z',
                    role: Role.Assistant,
                    status: 'succeeded',
                    content: 'Test response',
                }}
                disabled={false}
                feedbackSubmitted={false}
                setFeedbackSubmitted={vi.fn()}
            />
        );

        if (sentiment === 'Positive') {
            fireEvent.click(screen.getByRole('button', { name: 'I like this response' }));
        } else {
            fireEvent.click(screen.getByRole('button', { name: 'Report an issue' }));
            fireEvent.click(await screen.findByRole('button', { name: "Don't like the style" }));
            if (!includeHistory) {
                fireEvent.click(screen.getByRole('checkbox'));
            }
            fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
        }

        await waitFor(() =>
            expect(api).toHaveBeenCalledWith(
                expect.objectContaining({
                    url: 'ai/v1/feedback',
                    data: expect.objectContaining({
                        Sentiment: sentiment,
                        FeatureFlags: recordedFlags ? generationFlags : currentFlags,
                        Platform: 'ios',
                    }),
                })
            )
        );
        const payload = api.mock.calls[0][0].data;
        if (includeHistory) {
            expect(JSON.parse(payload.Conversation).messages).toEqual([]);
        } else {
            expect(payload.Conversation).toBeUndefined();
        }
    }
);

it.each([
    { desktop: true, nativePlatform: undefined, platform: 'desktop' },
    { desktop: false, nativePlatform: undefined, platform: 'web' },
    { desktop: false, nativePlatform: 'ios' as const, platform: 'ios' },
    { desktop: false, nativePlatform: 'android' as const, platform: 'android' },
    { desktop: false, nativePlatform: 'unknown' as const, platform: 'unknown' },
])('identifies $platform in feedback without conversation history', async ({ desktop, nativePlatform, platform }) => {
    vi.mocked(isDesktopEnvironment).mockReturnValue(desktop);
    vi.mocked(getNativeAppInfo).mockReturnValue(
        nativePlatform === undefined ? null : { platform: nativePlatform, version: '2.2.0' }
    );
    render(
        <AssistantFeedbackModal
            message={{
                id: 'response',
                conversationId: 'conversation',
                createdAt: '2026-11-04T12:00:00Z',
                role: Role.Assistant,
                status: 'succeeded',
                content: 'Test response',
            }}
            disabled={false}
            feedbackSubmitted={false}
            setFeedbackSubmitted={vi.fn()}
        />
    );
    fireEvent.click(screen.getByRole('button', { name: 'I like this response' }));
    await waitFor(() =>
        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({ Platform: platform, Sentiment: 'Positive' }),
            })
        )
    );
    expect(api.mock.calls[0][0].data.Conversation).toBeUndefined();
});
