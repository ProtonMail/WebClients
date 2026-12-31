import type { FormEvent } from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';

import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Checkbox } from '@proton/atoms/Checkbox/Checkbox';
import { InputField } from '@proton/atoms/InputField/InputField';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { useModalStateObject } from '@proton/atoms/Modal/useModalState';
import { TextArea } from '@proton/atoms/TextArea/TextArea';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import { useHandler } from '@proton/hooks/useHandler';
import useLoading from '@proton/hooks/useLoading';
import { APERTUS_15_MODEL } from '@proton/lumo-api-client/core/chat-completions';
import { isDesktopEnvironment } from '@proton/lumo-api-client/core/desktop-tools';
import type { ChatCompletionsRequest } from '@proton/lumo-api-client/core/types';
import type { AssistantFeedback, HappinessRating } from '@proton/shared/lib/api/feedback';
import { sendAssistantFeedback } from '@proton/shared/lib/api/feedback';
import { BRAND_NAME, LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { stripAttachmentMarkdown } from '../../lib/imageAttachment';
import { MEMORIES_MARKER, PERSONALIZATION_MARKER, PROJECT_INSTRUCTIONS_MARKER } from '../../llm';
import { buildLinearChain } from '../../messageTree';
import { useLumoSelector, useLumoStore } from '../../redux/hooks';
import {
    selectMessageById,
    selectMessageHasGeneratedImages,
    selectMessagesByConversationId,
} from '../../redux/selectors';
import { getLastRequestForMessage } from '../../services/feedback/lastRequestStore';
import type { Message } from '../../types';
import {
    hasSeenNegativeFeedbackIntro,
    hasSeenPositiveFeedbackIntro,
    markNegativeFeedbackIntroSeen,
    markPositiveFeedbackIntroSeen,
} from '../../util/feedbackIntroStorage';
import { getFeedbackTools } from '../../util/feedbackTools';
import { getHappinessSentiment } from '../../util/happinessPrompt';
import type { HappinessPromptConfig } from '../../util/happinessPrompt';
import { getLumoFeatureFlagsForChatCompletions } from '../../util/unleashFeatureFlags';
import { getNativeAppInfo } from '../../util/userAgent';
import { useNativeComposerVisibilityApi } from '../Composer/hooks/useNativeComposerVisibilityApi';
import { LumoIcon } from '../LumoIcon/LumoIcon';
import HappinessPrompt from './HappinessPrompt';
import type { HappinessPromptSubmissionStatus } from './HappinessPrompt';

import './AssistantFeedbackModal.scss';

type FeedbackIntroType = 'positive' | 'negative';

interface Props {
    happinessPromptEligible?: boolean;
    message: Message;
    disabled: boolean;
    feedbackSubmitted: boolean;
    setFeedbackSubmitted: (value: boolean) => void;
}

const AssistantFeedbackModal = ({
    disabled,
    message,
    feedbackSubmitted,
    setFeedbackSubmitted,
    happinessPromptEligible,
}: Props) => {
    const happinessMode = happinessPromptEligible !== undefined;
    const pendingHappinessRating = useRef<HappinessRating | undefined>(undefined);
    const submissionInFlight = useRef(false);
    const ratingAttempted = useRef(false);
    const happinessFeedbackForRetry = useRef<AssistantFeedback | undefined>(undefined);
    const [happinessSubmissionStatus, setHappinessSubmissionStatus] = useState<HappinessPromptSubmissionStatus>();
    const [generationFlags, setGenerationFlags] = useState<Record<string, string>>();
    const [surveyMetadata, setSurveyMetadata] = useState<Pick<AssistantFeedback, 'Survey' | 'SurveyArm'>>();
    const api = useApi();
    const store = useLumoStore();
    const { APP_VERSION } = useConfig();
    const { createNotification } = useNotifications();
    const [loading, withLoading] = useLoading();
    const handleError = useErrorHandler();
    const parentId = message?.parentId;
    const parentMessage = useLumoSelector((state) => (parentId ? selectMessageById(parentId)(state) : undefined));
    const hasGeneratedImages = useLumoSelector(selectMessageHasGeneratedImages(message.id));

    const [selectedOption, setSelectedOption] = useState<string | undefined>(undefined);
    const [body, setBody] = useState<string | undefined>(undefined);
    const [introType, setIntroType] = useState<FeedbackIntroType | undefined>(undefined);
    const [includeHistory, setIncludeHistory] = useState<boolean>(!happinessMode);

    // Apertus is only ever served when the user explicitly selects it (never via `auto`).
    const isApertusModel = message.requestedModel?.startsWith(APERTUS_15_MODEL) ?? false;

    const feedbackMetadata = useMemo((): Pick<
        AssistantFeedback,
        | 'ModelID'
        | 'RequestedModel'
        | 'HasGeneratedImages'
        | 'ToolsUsed'
        | 'FeatureFlags'
        | 'Platform'
        | 'NativeAppVersion'
        | 'AppVersion'
        | 'PromptTokens'
        | 'CompletionTokens'
        | 'Survey'
        | 'SurveyArm'
    > => {
        const nativeAppInfo = getNativeAppInfo();

        return {
            ...surveyMetadata,
            ModelID: message.modelID,
            RequestedModel: message.requestedModel,
            HasGeneratedImages: hasGeneratedImages,
            ToolsUsed: getFeedbackTools(message),
            FeatureFlags: happinessMode
                ? generationFlags
                : (getLastRequestForMessage(message.conversationId, message.id)?.lumo?.feature_flags ??
                  getLumoFeatureFlagsForChatCompletions()),
            Platform: isDesktopEnvironment() ? 'desktop' : (nativeAppInfo?.platform ?? 'web'),
            NativeAppVersion: nativeAppInfo?.version,
            AppVersion: APP_VERSION,
            PromptTokens: message.usage?.promptTokens,
            CompletionTokens: message.usage?.completionTokens,
        };
    }, [APP_VERSION, generationFlags, happinessMode, hasGeneratedImages, message, surveyMetadata]);

    const resetFeedbackForm = useCallback(() => {
        setSelectedOption(undefined);
        setBody(undefined);
    }, []);

    const feedbackModal = useModalStateObject({
        onClose: () => {
            resetFeedbackForm();
            submitPendingHappinessRating();
        },
    });

    const introModal = useModalStateObject({
        onClose: () => {
            setIntroType(undefined);
            submitPendingHappinessRating();
        },
    });

    useNativeComposerVisibilityApi({
        hideComposer: feedbackModal.modalProps.open || introModal.modalProps.open,
    });

    const handlePositiveSubmit = useCallback(async () => {
        try {
            await api(
                sendAssistantFeedback({
                    Category: 'positive',
                    Sentiment: 'Positive',
                    Environment: 'Remote',
                    ...feedbackMetadata,
                    Body: '',
                    Component: 'Lumo',
                    ...(isApertusModel ? { ShareWithApertus: true } : {}),
                })
            );

            createNotification({ text: c('collider_2025: Success').t`Thanks for the feedback!` });
            setFeedbackSubmitted(true);
        } catch {
            createNotification({
                type: 'error',
                text: c('collider_2025: Failure').t`There was an issue saving your feedback. Try again later.`,
            });
            setFeedbackSubmitted(false);
        }
    }, [api, createNotification, feedbackMetadata, isApertusModel, setFeedbackSubmitted]);

    const handleThumbUpClick = useCallback(() => {
        if (hasSeenPositiveFeedbackIntro()) {
            void withLoading(handlePositiveSubmit());
            return;
        }

        setIntroType('positive');
        introModal.openModal(true);
    }, [handlePositiveSubmit, introModal, withLoading]);

    const handleThumbDownClick = useCallback(() => {
        if (hasSeenNegativeFeedbackIntro()) {
            feedbackModal.openModal(true);
            return;
        }

        setIntroType('negative');
        introModal.openModal(true);
    }, [feedbackModal, introModal]);

    const handleIntroContinue = useCallback(() => {
        if (introType === 'positive') {
            markPositiveFeedbackIntroSeen();
            introModal.openModal(false);
            void withLoading(handlePositiveSubmit());
            return;
        }

        markNegativeFeedbackIntroSeen();
        introModal.openModal(false);
        feedbackModal.openModal(true);
    }, [feedbackModal, handlePositiveSubmit, introModal, introType, withLoading]);

    const submitFeedback = useCallback(
        async (requestBody: AssistantFeedback): Promise<boolean> => {
            if (submissionInFlight.current) {
                return false;
            }
            submissionInFlight.current = true;
            const ratingOnly = requestBody.Source === 'HappinessPrompt' && requestBody.Category === 'happiness';
            if (requestBody.Rating !== undefined) {
                ratingAttempted.current = true;
                setHappinessSubmissionStatus('saving');
            }
            try {
                await api({ ...sendAssistantFeedback(requestBody), ...(ratingOnly ? { keepalive: true } : {}) });
                if (!ratingOnly) {
                    createNotification({ text: c('collider_2025: Success').t`Thanks for the feedback!` });
                }
                setFeedbackSubmitted(true);
                if (requestBody.Rating !== undefined) {
                    setHappinessSubmissionStatus('saved');
                    happinessFeedbackForRetry.current = undefined;
                }
                pendingHappinessRating.current = undefined;
                resetFeedbackForm();
                feedbackModal.openModal(false);
                return true;
            } catch (e) {
                if (requestBody.Rating !== undefined) {
                    setHappinessSubmissionStatus('error');
                    happinessFeedbackForRetry.current = requestBody;
                }
                if (ratingOnly) {
                    return false;
                }
                createNotification({
                    type: 'error',
                    text: c('collider_2025: Failure').t`There was an issue saving your feedback. Try again later.`,
                });
                setFeedbackSubmitted(false);

                handleError(e);
                return false;
            } finally {
                submissionInFlight.current = false;
            }
        },
        [api, createNotification, feedbackModal, handleError, resetFeedbackForm, setFeedbackSubmitted]
    );

    function getHappinessRatingFeedback(rating: HappinessRating): AssistantFeedback {
        return {
            ...feedbackMetadata,
            Source: 'HappinessPrompt',
            Rating: rating,
            Category: 'happiness',
            Sentiment: getHappinessSentiment(rating),
            Environment: 'Remote',
            Component: 'Lumo',
            Body: '',
            ...(isApertusModel ? { ShareWithApertus: true } : {}),
        };
    }

    async function submitHappinessRating(rating: HappinessRating): Promise<boolean> {
        pendingHappinessRating.current = rating;
        const requestBody = happinessFeedbackForRetry.current ?? getHappinessRatingFeedback(rating);
        return (await withLoading(submitFeedback(requestBody))) === true;
    }

    const abandonHappinessRating = useHandler(() => {
        feedbackModal.openModal(false);
        introModal.openModal(false);
        resetFeedbackForm();
        const rating = pendingHappinessRating.current;
        if (rating === undefined || submissionInFlight.current || ratingAttempted.current) {
            return;
        }
        pendingHappinessRating.current = undefined;
        submissionInFlight.current = true;
        ratingAttempted.current = true;
        setFeedbackSubmitted(true);
        void api({ ...sendAssistantFeedback(getHappinessRatingFeedback(rating)), keepalive: true, silence: true })
            .catch(() => undefined)
            .finally(() => {
                submissionInFlight.current = false;
            });
    });

    function submitPendingHappinessRating(): void {
        if (pendingHappinessRating.current !== undefined && !submissionInFlight.current && !ratingAttempted.current) {
            void submitHappinessRating(pendingHappinessRating.current);
        }
    }

    const captureHappinessMetadata = useCallback(
        ({ survey, surveyArm }: HappinessPromptConfig) => {
            const flags = getLastRequestForMessage(message.conversationId, message.id)?.lumo?.feature_flags;
            setGenerationFlags(flags === undefined ? undefined : { ...flags });
            setSurveyMetadata({ Survey: survey, SurveyArm: surveyArm });
        },
        [message.conversationId, message.id]
    );

    const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!selectedOption) {
            createNotification({
                text: c('collider_2025: Error')
                    .t`Please select a category to describe what went wrong with the generated text`,
                type: 'error',
            });
            return;
        }

        const requestBody: AssistantFeedback = {
            Category: selectedOption,
            ...(pendingHappinessRating.current !== undefined
                ? { Source: 'HappinessPrompt' as const, Rating: pendingHappinessRating.current }
                : {}),
            Sentiment:
                pendingHappinessRating.current === undefined
                    ? 'Negative'
                    : getHappinessSentiment(pendingHappinessRating.current),
            Environment: 'Remote',
            ...feedbackMetadata,
            ...(isApertusModel ? { ShareWithApertus: true } : {}),
            Body: body || '',
            Component: 'Lumo',
            Prompt: stripAttachmentMarkdown(parentMessage?.content ?? ''),
            ModelOutput: stripAttachmentMarkdown(message.content ?? ''),
        };

        if (includeHistory) {
            const state = store.getState();
            const messageMap = selectMessagesByConversationId(message.conversationId)(state);
            const messageChain = buildLinearChain(messageMap, message.id, []).filter((m) => !m.placeholder);
            const lastRequest = getLastRequestForMessage(message.conversationId, message.id);

            let hasMemories: null | boolean = null;
            let hasPersonalization: null | boolean = null;
            let hasProjectInstructions: null | boolean = null;
            let santinizedRequest: ChatCompletionsRequest | undefined = undefined;

            if (lastRequest) {
                hasMemories = false;
                hasPersonalization = false;
                hasProjectInstructions = false;
                santinizedRequest = {
                    ...lastRequest,
                    messages: lastRequest.messages.map((message) => {
                        if (message.role !== 'system') return message;
                        if (typeof message.content === 'string') {
                            const memoriesIndex = message.content.indexOf(MEMORIES_MARKER);
                            const personalizationIndex = message.content.indexOf(PERSONALIZATION_MARKER);
                            const projectInstructionsIndex = message.content.indexOf(PROJECT_INSTRUCTIONS_MARKER);

                            // User context (memories, personalization, etc) sits at the end of the system prompt, so
                            // drop everything from the earliest marker onward. We can't cut out just the `[...]` block
                            // by matching brackets: it's not impossible content can contain `]` itself.
                            const stripIndex = Math.min(
                                memoriesIndex === -1 ? Infinity : memoriesIndex,
                                personalizationIndex === -1 ? Infinity : personalizationIndex,
                                projectInstructionsIndex === -1 ? Infinity : projectInstructionsIndex
                            );

                            if (memoriesIndex !== -1) {
                                hasMemories = true;
                            }

                            if (personalizationIndex !== -1) {
                                hasPersonalization = true;
                            }

                            if (projectInstructionsIndex !== -1) {
                                hasProjectInstructions = true;
                            }

                            return {
                                ...message,
                                content: message.content.slice(0, stripIndex).trimEnd(),
                            };
                        }
                        return message;
                    }),
                };
            }

            requestBody.Conversation = JSON.stringify({
                messages: messageChain.map((message) => ({
                    completionTokens: message.usage?.completionTokens,
                    content: stripAttachmentMarkdown(message.content ?? ''),
                    createdAt: message.createdAt,
                    hasGeneratedImages: selectMessageHasGeneratedImages(message.id)(state),
                    modelId: message.modelID,
                    promptTokens: message.usage?.promptTokens,
                    requestedModel: message.requestedModel,
                    role: message.role,
                    toolsUsed: getFeedbackTools(message),
                    status: message.status,
                })),
                request: santinizedRequest,
                hasMemories,
                hasPersonalization,
                hasProjectInstructions,
            });
        }

        await submitFeedback(requestBody);
    };

    const feedbackOptions = [
        {
            label: c('collider_2025: Label').t`Style or formatting`,
            placeHolder: c('collider_2025: Placeholder').t`Please share what you expected`,
            value: 'style-issue',
        },
        {
            label: c('collider_2025: Label').t`Incorrect information`,
            placeHolder: c('collider_2025: Placeholder').t`Please share what you expected`,
            value: 'factually-incorrect',
        },
        {
            label: c('collider_2025: Label').t`Didn't follow my instructions`,
            placeHolder: c('collider_2025: Placeholder').t`Please share what you expected`,
            value: 'did-not-follow-instructions',
        },
        {
            label: c('collider_2025: Label').t`Unsafe or inappropriate`,
            placeHolder: c('collider_2025: Placeholder').t`Please share what you expected`,
            value: 'unsafe-or-problematic',
        },
        {
            label: c('collider_2025: Label').t`Incomplete or unhelpful`,
            placeHolder: c('collider_2025: Placeholder').t`Please share what you expected`,
            value: 'incomplete-or-unhelpful',
        },
        {
            label: c('collider_2025: Label').t`Too slow`,
            placeHolder: c('collider_2025: Placeholder').t`Please share what you expected`,
            value: 'too-slow',
        },
        {
            label: c('collider_2025: Label').t`Other`,
            placeHolder: c('collider_2025: Placeholder').t`Please tell us what went wrong`,
            value: 'other',
        },
    ];

    const textareaPlaceholder =
        feedbackOptions.find(({ value }) => value === selectedOption)?.placeHolder ??
        c('collider_2025: Info').t`Please share what you expected`;

    const disableButtons = feedbackSubmitted || loading || disabled;

    if (disabled) {
        return null;
    }

    return (
        <>
            {happinessMode ? (
                <HappinessPrompt
                    message={message}
                    eligible={happinessPromptEligible === true}
                    disabled={disableButtons}
                    submissionStatus={happinessSubmissionStatus}
                    onShown={captureHappinessMetadata}
                    onSubmit={submitHappinessRating}
                    onRatingSelected={(rating) => {
                        pendingHappinessRating.current = rating;
                        ratingAttempted.current = false;
                        happinessFeedbackForRetry.current = undefined;
                    }}
                    onAbandon={abandonHappinessRating}
                    onDiscard={() => {
                        pendingHappinessRating.current = undefined;
                        happinessFeedbackForRetry.current = undefined;
                    }}
                    onRequestDetails={(rating) => {
                        pendingHappinessRating.current = rating;
                        feedbackModal.openModal(true);
                    }}
                />
            ) : (
                <>
                    <Tooltip title={c('collider_2025: Action').t`I like this response`}>
                        <Button
                            icon
                            size="small"
                            shape="ghost"
                            className="lumo-no-copy"
                            disabled={disableButtons}
                            loading={loading}
                            onClick={handleThumbUpClick}
                        >
                            <LumoIcon
                                name="ThumbsUp"
                                size={16}
                                aria-label={c('collider_2025: Action').t`I like this response`}
                            />
                        </Button>
                    </Tooltip>
                    <Tooltip title={c('collider_2025: Action').t`Report an issue`}>
                        <Button
                            icon
                            size="small"
                            shape="ghost"
                            className="lumo-no-copy"
                            disabled={disableButtons}
                            onClick={handleThumbDownClick}
                        >
                            <LumoIcon
                                name="ThumbsDown"
                                size={16}
                                aria-label={c('collider_2025: Action').t`Report an issue`}
                            />
                        </Button>
                    </Tooltip>
                </>
            )}
            <Modal {...introModal.modalProps}>
                <ModalHeader title={c('collider_2025: Header').t`Help us improve`} />
                <ModalContent>
                    {introType === 'positive' && (
                        <p className="m-0 lumo-color-glyph-mid">{c('collider_2025: Info')
                            .t`This shares your general sentiment and response metadata with ${BRAND_NAME}. Your prompt and the response are not included.`}</p>
                    )}
                    {introType === 'negative' && (
                        <div className="lumo-color-glyph-mid">
                            <p className="m-0">
                                {c('collider_2025: Info')
                                    .t`When you submit feedback, your prompt and this response are sent to ${BRAND_NAME} for analysis and improvement.`}
                            </p>
                            <p className="m-0 mt-2">
                                {c('collider_2025: Info')
                                    .t`This conversation's full history is also shared by default to help us improve even further. You can opt out on the next dialog.`}
                            </p>
                            <p className="m-0 mt-2">
                                {c('collider_2025: Info')
                                    .t`Feedback about Apertus may also be shared with the Apertus team.`}
                            </p>
                        </div>
                    )}
                </ModalContent>
                <ModalFooter className="flex justify-end">
                    <Button type="button" color="norm" onClick={handleIntroContinue}>{c('collider_2025: Action')
                        .t`Continue`}</Button>
                </ModalFooter>
            </Modal>
            <Modal
                as="form"
                onSubmit={(e: FormEvent<HTMLFormElement>) => withLoading(handleSubmit(e))}
                {...feedbackModal.modalProps}
            >
                <ModalHeader title={c('collider_2025: Header').t`Tell us more`} />
                <ModalContent>
                    <ul className="unstyled m-0 mb-2">
                        {feedbackOptions.map(({ label, value }) => {
                            const isSelected = selectedOption === value;

                            return (
                                <li className="inline-flex" key={value}>
                                    <Button
                                        size="small"
                                        shape={isSelected ? 'solid' : 'outline'}
                                        color={isSelected ? 'norm' : undefined}
                                        className="mr-2 mb-2"
                                        aria-pressed={isSelected}
                                        onClick={() => setSelectedOption(value)}
                                    >
                                        {label}
                                    </Button>
                                </li>
                            );
                        })}
                    </ul>
                    <InputField
                        dir="auto"
                        as={TextArea}
                        assistContainerClassName="h-0"
                        rows={3}
                        label={textareaPlaceholder}
                        maxLength={1000}
                        value={body ?? ''}
                        onChange={({ target }) => setBody(target.value)}
                    />
                    <Checkbox
                        checked={includeHistory}
                        className={happinessMode ? 'mt-2' : 'mt-2 mb-4'}
                        onChange={(e) => setIncludeHistory(e.target.checked)}
                    >
                        {
                            // translator: Checkbox label letting the user opt into sending the full conversation, not just the current message, along with their feedback.
                            c('collider_2025:Label').t`Include full conversation`
                        }
                    </Checkbox>
                    {happinessMode ? (
                        <div
                            className="happiness-feedback-sharing lumo-color-glyph-mid"
                            data-full-history={includeHistory}
                        >
                            {includeHistory && (
                                <p className="happiness-feedback-sharing__explanation">{c('collider_2025: Info')
                                    .t`This shares the full conversation, including images, attachments and available request details.`}</p>
                            )}
                            <p className="happiness-feedback-sharing__notice">{c('collider_2025: Info')
                                .t`Submitting feedback shares your current message and ${LUMO_SHORT_APP_NAME}’s response with ${BRAND_NAME}.`}</p>
                        </div>
                    ) : (
                        <p className="m-0 lumo-body-small lumo-color-glyph-mid">
                            {includeHistory
                                ? // translator: Disclaimer shown at the bottom of the feedback form when user opts in to send feedback with the full conversation history.
                                  c('collider_2025:Info')
                                      .t`Full history of this conversation, including images and attachments, will be sent to ${BRAND_NAME} for analysis and improvement.`
                                : // translator: Disclaimer shown at the bottom of the feedback form.
                                  c('collider_2025:Info')
                                      .t`Your prompt and this response will be sent to ${BRAND_NAME} for analysis and improvement. Images and other attachments are not included.`}
                        </p>
                    )}
                </ModalContent>
                <ModalFooter>
                    <Button
                        type="button"
                        className="mr-1"
                        disabled={loading}
                        onClick={feedbackModal.modalProps.onClose}
                    >{c('collider_2025: Action').t`Cancel`}</Button>
                    <Button
                        type="submit"
                        disabled={loading || !selectedOption}
                        loading={!happinessMode && loading}
                        color="norm"
                        className="mr-1"
                    >{c('collider_2025: Action').t`Submit`}</Button>
                </ModalFooter>
            </Modal>
        </>
    );
};

export default AssistantFeedbackModal;
