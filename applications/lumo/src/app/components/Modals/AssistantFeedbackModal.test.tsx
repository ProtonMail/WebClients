import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { isDesktopEnvironment } from '@proton/lumo-api-client/core/desktop-tools';
import { LumoClientType } from '@proton/lumo-api-client/types-api';
import { useVariant } from '@proton/unleash/useVariant';

import { setNativeComposerVisibility } from '../../remote/nativeComposerBridgeHelpers';
import { getHappinessPromptConfigForMessage, getLastRequestForMessage } from '../../services/feedback/lastRequestStore';
import type { Message } from '../../types';
import { Role } from '../../types-api';
import { hasSeenNegativeFeedbackIntro } from '../../util/feedbackIntroStorage';
import type * as HappinessPromptModule from '../../util/happinessPrompt';
import { claimHappinessPrompt } from '../../util/happinessPrompt';
import { getLumoFeatureFlagsForChatCompletions } from '../../util/unleashFeatureFlags';
import { canUseNativeRightPanelLayout, getNativeAppInfo } from '../../util/userAgent';
import AssistantFeedbackModal from './AssistantFeedbackModal';

const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => api }));
vi.mock('@proton/lumo-api-client/core/desktop-tools', () => ({ isDesktopEnvironment: vi.fn() }));
vi.mock('../../services/feedback/lastRequestStore');
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => true }));
vi.mock('@proton/unleash/useVariant', () => ({ useVariant: vi.fn() }));
vi.mock('../../util/happinessPrompt', async (importOriginal) => ({
    ...(await importOriginal<typeof HappinessPromptModule>()),
    claimHappinessPrompt: vi.fn(),
}));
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
    markNegativeFeedbackIntroSeen: vi.fn(),
    markPositiveFeedbackIntroSeen: vi.fn(),
    hasSeenPositiveFeedbackIntro: () => true,
}));

beforeEach(() => {
    vi.clearAllMocks();
    api.mockReset();
    api.mockResolvedValue({});
    vi.mocked(getHappinessPromptConfigForMessage).mockReturnValue({
        survey: 'experiment-x-v1',
        surveyArm: 'control',
        oneIn: 5,
        maxPrompts: 1,
        periodHours: 24,
        cooldownHours: 3,
    });
    vi.mocked(useVariant).mockReturnValue({
        name: 'Config',
        enabled: true,
        payload: { type: 'json', value: '{"survey":"experiment-x-v1","surveyArm":"control","oneIn":5}' },
    });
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
            fireEvent.click(await screen.findByRole('button', { name: 'Style or formatting' }));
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
        expect(payload.Survey).toBeUndefined();
        expect(payload.SurveyArm).toBeUndefined();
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

const renderHappinessPrompt = async () => {
    vi.mocked(claimHappinessPrompt).mockResolvedValue(true);
    vi.mocked(hasSeenNegativeFeedbackIntro).mockReturnValue(true);
    vi.mocked(getLastRequestForMessage).mockReturnValue({
        model: 'lumo-max',
        stream: true,
        messages: [],
        lumo: { client_type: LumoClientType.Frontend, feature_flags: { LumoExperiment: 'B' } },
    });
    const view = render(
        <AssistantFeedbackModal
            message={{
                id: 'response',
                conversationId: 'conversation',
                createdAt: '2026-12-03T12:00:00Z',
                role: Role.Assistant,
                status: 'succeeded',
                content: 'Test response',
                modelID: 'served-model',
                requestedModel: 'lumo-max',
            }}
            disabled={false}
            feedbackSubmitted={false}
            setFeedbackSubmitted={vi.fn()}
            happinessPromptEligible
        />
    );
    await screen.findByText('How helpful was this answer?');
    return view;
};

it.each([
    { name: 'Rate 4 out of 5', rating: 4, sentiment: 'Positive' },
    { name: 'Rate 5 out of 5', rating: 5, sentiment: 'Positive' },
])('submits $name once without conversation content', async ({ name, rating, sentiment }) => {
    await renderHappinessPrompt();
    fireEvent.click(screen.getByRole('button', { name }));
    await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    expect(api.mock.calls[0][0].data).toEqual(
        expect.objectContaining({
            Source: 'HappinessPrompt',
            Rating: rating,
            Survey: 'experiment-x-v1',
            SurveyArm: 'control',
            Sentiment: sentiment,
            Body: '',
            ModelID: 'served-model',
            RequestedModel: 'lumo-max',
            FeatureFlags: { LumoExperiment: 'B' },
        })
    );
    expect(await screen.findByText('Thanks for rating this answer.')).toBeVisible();
    expect(screen.queryByText('Tell us more')).not.toBeInTheDocument();
    expect(api.mock.calls[0][0].data).not.toHaveProperty('survey');
    expect(api.mock.calls[0][0].data).not.toHaveProperty('surveyArm');
    expect(api.mock.calls[0][0].data.Prompt).toBeUndefined();
    expect(api.mock.calls[0][0].data.ModelOutput).toBeUndefined();
    expect(api.mock.calls[0][0].data.Conversation).toBeUndefined();
});

it.each([1, 2, 3])('opens details immediately, even on first use, for score %s', async (rating) => {
    await renderHappinessPrompt();
    vi.mocked(hasSeenNegativeFeedbackIntro).mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: `Rate ${rating} out of 5` }));
    expect(await screen.findByText('Tell us more')).toBeVisible();
    expect(screen.queryByText('Help us improve')).not.toBeInTheDocument();
    expect(screen.queryByText('Thanks for rating this answer.')).not.toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    expect(api.mock.calls[0][0].data).toEqual(
        expect.objectContaining({
            Source: 'HappinessPrompt',
            Rating: rating,
            Survey: 'experiment-x-v1',
            SurveyArm: 'control',
            Sentiment: rating < 3 ? 'Negative' : 'Neutral',
            Body: '',
        })
    );
    expect(api.mock.calls[0][0].data.ModelOutput).toBeUndefined();
});

it.each([
    { action: 'Cancel', includeHistory: false },
    { action: 'Submit', includeHistory: false },
    { action: 'Submit', includeHistory: true },
])('sends one rating when details end with $action (history: $includeHistory)', async ({ action, includeHistory }) => {
    await renderHappinessPrompt();
    fireEvent.click(screen.getByRole('button', { name: 'Rate 2 out of 5' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Other' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Details only when submitted' } });
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    if (includeHistory) {
        fireEvent.click(screen.getByRole('checkbox'));
    }
    expect(api).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: action }));
    await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    expect(api.mock.calls[0][0].data).toEqual(
        expect.objectContaining({
            Source: 'HappinessPrompt',
            Rating: 2,
            Survey: 'experiment-x-v1',
            SurveyArm: 'control',
            Sentiment: 'Negative',
            Category: action === 'Submit' ? 'other' : 'happiness',
            Body: action === 'Submit' ? 'Details only when submitted' : '',
            ModelOutput: action === 'Submit' ? 'Test response' : undefined,
        })
    );
    if (includeHistory) {
        const conversation = JSON.parse(api.mock.calls[0][0].data.Conversation);
        expect(conversation.messages).toEqual([]);
        expect(conversation.request.lumo.feature_flags).toEqual({ LumoExperiment: 'B' });
    } else {
        expect(api.mock.calls[0][0].data.Conversation).toBeUndefined();
    }
});

it('does not send feedback when an unrated prompt is dismissed', async () => {
    await renderHappinessPrompt();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss rating' }));
    expect(api).not.toHaveBeenCalled();
    expect(screen.queryByText('How helpful was this answer?')).not.toBeInTheDocument();
});

it('keeps survey labels and generation flags when configuration changes after the prompt appears', async () => {
    await renderHappinessPrompt();
    vi.mocked(useVariant).mockReturnValue({
        name: 'Config',
        enabled: true,
        payload: { type: 'json', value: '{"survey":"new-survey","surveyArm":"treatment","oneIn":100}' },
    });
    vi.mocked(getLastRequestForMessage).mockReturnValue(undefined);
    vi.mocked(getLumoFeatureFlagsForChatCompletions).mockReturnValue({ LumoExperiment: 'A' });
    fireEvent.click(screen.getByRole('button', { name: 'Rate 2 out of 5' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    expect(api.mock.calls[0][0].data).toEqual(
        expect.objectContaining({
            Survey: 'experiment-x-v1',
            SurveyArm: 'control',
            FeatureFlags: { LumoExperiment: 'B' },
        })
    );
});

it('suppresses legacy survey configuration without labels', async () => {
    vi.mocked(useVariant).mockReturnValue({ name: 'Config', enabled: true });
    vi.mocked(getHappinessPromptConfigForMessage).mockReturnValue(undefined);
    vi.mocked(getLastRequestForMessage).mockReturnValue({ model: 'lumo-max', stream: true, messages: [] });
    render(
        <AssistantFeedbackModal
            message={{
                id: 'response',
                conversationId: 'conversation',
                role: Role.Assistant,
                createdAt: '2026-12-03T12:00:00Z',
                status: 'succeeded',
                content: 'Test response',
            }}
            disabled={false}
            feedbackSubmitted={false}
            setFeedbackSubmitted={vi.fn()}
            happinessPromptEligible
        />
    );
    await waitFor(() => expect(screen.queryByText('How helpful was this answer?')).not.toBeInTheDocument());
    expect(claimHappinessPrompt).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalled();
});

afterEach(() => vi.restoreAllMocks());

it.each(['hidden', 'pagehide', 'unmount', 'new-message'] as const)(
    'finalizes a pending low score without details on %s',
    async (leaving) => {
        const view = await renderHappinessPrompt();
        fireEvent.click(screen.getByRole('button', { name: 'Rate 2 out of 5' }));
        if (leaving === 'hidden') {
            fireEvent.click(await screen.findByRole('button', { name: 'Other' }));
            fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Unsubmitted private draft' } });
            fireEvent.click(screen.getByRole('checkbox'));
            vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
            fireEvent(document, new Event('visibilitychange'));
        } else if (leaving === 'pagehide') {
            fireEvent(window, new Event('pagehide'));
        } else if (leaving === 'unmount') {
            view.unmount();
        } else {
            view.rerender(
                <AssistantFeedbackModal
                    message={{
                        id: 'response',
                        conversationId: 'conversation',
                        role: Role.Assistant,
                        createdAt: '2026-12-03T12:00:00Z',
                        status: 'succeeded',
                        content: 'Test response',
                    }}
                    disabled={false}
                    feedbackSubmitted={false}
                    setFeedbackSubmitted={vi.fn()}
                    happinessPromptEligible={false}
                />
            );
        }
        await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
        expect(api.mock.calls[0][0]).toEqual(
            expect.objectContaining({
                keepalive: true,
                silence: true,
                data: expect.objectContaining({ Rating: 2, Survey: 'experiment-x-v1', SurveyArm: 'control', Body: '' }),
            })
        );
        const { Prompt, ModelOutput, Conversation } = api.mock.calls[0][0].data;
        expect({ Prompt, ModelOutput, Conversation }).toEqual({
            Prompt: undefined,
            ModelOutput: undefined,
            Conversation: undefined,
        });
        expect(screen.queryByText('Would you like to tell us more?')).not.toBeInTheDocument();
        fireEvent(window, new Event('pagehide'));
        expect(api).toHaveBeenCalledTimes(1);
    }
);

it.each([4, 5])('saves score %s silently and allows manual retry before showing inline success', async (rating) => {
    const pending = Promise.withResolvers<unknown>();
    api.mockReturnValueOnce(pending.promise);
    await renderHappinessPrompt();
    fireEvent.click(screen.getByRole('button', { name: `Rate ${rating} out of 5` }));
    expect(screen.getByRole('button', { name: `Rate ${rating} out of 5` })).toBeDisabled();
    expect(screen.queryByText(/Sending rating/)).not.toBeInTheDocument();
    await act(async () => pending.reject(new Error('Lost confirmation')));
    expect(screen.getByText(`${rating} / 5 · We couldn’t confirm your rating.`)).toBeVisible();
    expect(api).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Thanks for rating this answer.');
    expect(api).toHaveBeenCalledTimes(2);
    expect(api.mock.calls.map(([request]) => request.data.Rating)).toEqual([rating, rating]);
    expect(api.mock.calls[1][0].data.Body).toBe('');
});

it('does not send a fallback while the combined details request is in flight', async () => {
    const pending = Promise.withResolvers<unknown>();
    await renderHappinessPrompt();
    fireEvent.click(screen.getByRole('button', { name: 'Rate 1 out of 5' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Other' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Explicitly submitted details' } });
    api.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    fireEvent(window, new Event('pagehide'));
    expect(api).toHaveBeenCalledTimes(1);
    expect(api.mock.calls[0][0].data).toEqual(
        expect.objectContaining({ Rating: 1, Body: 'Explicitly submitted details' })
    );
    await act(async () => pending.resolve({}));
    expect(api).toHaveBeenCalledTimes(1);
});

it('does not replay a failed request on page exit after the user dismisses the error', async () => {
    api.mockRejectedValueOnce(new Error('Network failed'));
    await renderHappinessPrompt();
    fireEvent.click(screen.getByRole('button', { name: 'Rate 5 out of 5' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    fireEvent(window, new Event('pagehide'));
    expect(api).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
});

it.each(['Cancel', 'modal:close'])(
    'saves silently and allows retry when details are dismissed with %s',
    async (action) => {
        const pending = Promise.withResolvers<unknown>();
        api.mockReturnValueOnce(pending.promise);
        await renderHappinessPrompt();
        fireEvent.click(screen.getByRole('button', { name: 'Rate 2 out of 5' }));
        await screen.findByRole('button', { name: 'Other' });
        fireEvent.click(
            action === 'Cancel' ? screen.getByRole('button', { name: action }) : screen.getByTestId(action)
        );
        expect(screen.getByText('Your rating: 2 / 5')).toBeVisible();
        expect(screen.queryByText(/Sending rating/)).not.toBeInTheDocument();
        await act(async () => pending.reject(new Error('Lost confirmation')));
        expect(screen.getByText('2 / 5 · We couldn’t confirm your rating.')).toBeVisible();
        expect(api).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
        await waitFor(() => expect(screen.queryByText(/We couldn’t confirm your rating/)).not.toBeInTheDocument());
        expect(screen.queryByText('Thanks for rating this answer.')).not.toBeInTheDocument();
        expect(api).toHaveBeenCalledTimes(2);
        expect(api.mock.calls[1][0].data).toEqual(api.mock.calls[0][0].data);
        expect(api.mock.calls[1][0].data).toEqual(
            expect.objectContaining({ Rating: 2, Category: 'happiness', Body: '' })
        );
    }
);

it('does not send another record when failed details are closed, and retries the same combined record explicitly', async () => {
    await renderHappinessPrompt();
    fireEvent.click(screen.getByRole('button', { name: 'Rate 1 out of 5' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Other' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Explicitly submitted details' } });
    api.mockRejectedValueOnce(new Error('Lost confirmation'));
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await screen.findByText('1 / 5 · We couldn’t confirm your rating.');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(api).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByText(/We couldn’t confirm your rating/)).not.toBeInTheDocument());
    expect(screen.queryByText('Thanks for rating this answer.')).not.toBeInTheDocument();
    expect(api).toHaveBeenCalledTimes(2);
    expect(api.mock.calls[1][0].data).toEqual(api.mock.calls[0][0].data);
    expect(api.mock.calls[1][0].data).toEqual(
        expect.objectContaining({
            Rating: 1,
            Category: 'other',
            Body: 'Explicitly submitted details',
            ModelOutput: 'Test response',
        })
    );
});

it.each([
    { rating: 1, sentiment: 'Negative' },
    { rating: 2, sentiment: 'Negative' },
    { rating: 3, sentiment: 'Neutral' },
])('combines details with score $rating and $sentiment sentiment, without a spinner', async ({ rating, sentiment }) => {
    await renderHappinessPrompt();
    fireEvent.click(screen.getByRole('button', { name: `Rate ${rating} out of 5` }));
    fireEvent.click(await screen.findByRole('button', { name: 'Other' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'My explanation' } });
    const pending = Promise.withResolvers<unknown>();
    api.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled();
    expect(screen.queryByTestId('circle-loader')).not.toBeInTheDocument();
    expect(api.mock.calls[0][0].data).toEqual(
        expect.objectContaining({
            Source: 'HappinessPrompt',
            Rating: rating,
            Sentiment: sentiment,
            Body: 'My explanation',
            Category: 'other',
            ModelOutput: 'Test response',
            Survey: 'experiment-x-v1',
            SurveyArm: 'control',
        })
    );
    expect(api.mock.calls[0][0].data.Conversation).toBeUndefined();
    await act(async () => pending.resolve({}));
    expect(screen.queryByText('Thanks for rating this answer.')).not.toBeInTheDocument();
    expect(screen.queryByText(`Your rating: ${rating} / 5`)).not.toBeInTheDocument();
    expect(api).toHaveBeenCalledTimes(1);
});

it('keeps the permanent pair-sharing notice and adds a separate full-history explanation only when checked', async () => {
    await renderHappinessPrompt();
    expect(screen.queryByText('Your messages stay private when you rate.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Rate 3 out of 5' }));
    const checkbox = await screen.findByRole('checkbox', { name: 'Include full conversation' });
    const notice = 'Submitting feedback shares your current message and Lumo’s response with Proton.';
    const explanation =
        'This shares the full conversation, including images, attachments and available request details.';
    expect(checkbox).not.toBeChecked();
    expect(screen.getByText(notice)).toBeVisible();
    expect(screen.queryByText(explanation)).not.toBeInTheDocument();
    fireEvent.click(checkbox);
    expect(screen.getByText(explanation)).toBeVisible();
    expect(screen.getByText(notice)).toBeVisible();
    fireEvent.click(checkbox);
    expect(screen.queryByText(explanation)).not.toBeInTheDocument();
    expect(screen.getByText(notice)).toBeVisible();
    expect(api).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(api).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('Your rating: 3 / 5')).not.toBeInTheDocument());
    expect(screen.queryByText('Thanks for rating this answer.')).not.toBeInTheDocument();
});
