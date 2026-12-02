import type { FormEvent } from 'react';
import { useCallback, useMemo, useState } from 'react';

import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import Checkbox from '@proton/components/components/input/Checkbox';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import { InputField as InputFieldTwo } from '@proton/components/components/v2/field/InputField';
import TextAreaTwo from '@proton/components/components/v2/input/TextArea';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { APERTUS_15_MODEL } from '@proton/lumo-api-client/core/chat-completions';
import { isDesktopEnvironment } from '@proton/lumo-api-client/core/desktop-tools';
import type { ChatCompletionsRequest } from '@proton/lumo-api-client/core/types';
import type { AssistantFeedback } from '@proton/shared/lib/api/feedback';
import { sendAssistantFeedback } from '@proton/shared/lib/api/feedback';
import { BRAND_NAME } from '@proton/shared/lib/constants';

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
import { getLumoFeatureFlagsForChatCompletions } from '../../util/unleashFeatureFlags';
import { getNativeAppInfo } from '../../util/userAgent';
import { useNativeComposerVisibilityApi } from '../Composer/hooks/useNativeComposerVisibilityApi';
import { LumoIcon } from '../LumoIcon/LumoIcon';

type FeedbackIntroType = 'positive' | 'negative';

interface Props {
    result?: string;
    message: Message;
    disabled: boolean;
    feedbackSubmitted: boolean;
    setFeedbackSubmitted: (value: boolean) => void;
}

const AssistantFeedbackModal = ({ disabled, message, feedbackSubmitted, setFeedbackSubmitted }: Props) => {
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
    const [includeHistory, setIncludeHistory] = useState<boolean>(true);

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
    > => {
        const nativeAppInfo = getNativeAppInfo();

        return {
            ModelID: message.modelID,
            RequestedModel: message.requestedModel,
            HasGeneratedImages: hasGeneratedImages,
            ToolsUsed: getFeedbackTools(message),
            FeatureFlags:
                getLastRequestForMessage(message.conversationId, message.id)?.lumo?.feature_flags ??
                getLumoFeatureFlagsForChatCompletions(),
            Platform: isDesktopEnvironment() ? 'desktop' : (nativeAppInfo?.platform ?? 'web'),
            NativeAppVersion: nativeAppInfo?.version,
            AppVersion: APP_VERSION,
            PromptTokens: message.usage?.promptTokens,
            CompletionTokens: message.usage?.completionTokens,
        };
    }, [APP_VERSION, hasGeneratedImages, message]);

    const resetFeedbackForm = useCallback(() => {
        setSelectedOption(undefined);
        setBody(undefined);
    }, []);

    const feedbackModal = useModalStateObject({
        onClose: () => {
            resetFeedbackForm();
        },
    });

    const introModal = useModalStateObject({
        onClose: () => {
            setIntroType(undefined);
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
        async (requestBody: AssistantFeedback) => {
            try {
                await api(sendAssistantFeedback(requestBody));
                createNotification({ text: c('collider_2025: Success').t`Thanks for the feedback!` });
                setFeedbackSubmitted(true);
                resetFeedbackForm();
                feedbackModal.openModal(false);
            } catch (e) {
                createNotification({
                    type: 'error',
                    text: c('collider_2025: Failure').t`There was an issue saving your feedback. Try again later.`,
                });
                setFeedbackSubmitted(false);

                handleError(e);
            }
        },
        [api, createNotification, feedbackModal, handleError, resetFeedbackForm, setFeedbackSubmitted]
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
            Sentiment: 'Negative',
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
            label: c('collider_2025: Label').t`Don't like the style`,
            placeHolder: c('collider_2025: Placeholder').t`Please share what you expected`,
            value: 'style-issue',
        },
        {
            label: c('collider_2025: Label').t`Not factually correct`,
            placeHolder: c('collider_2025: Placeholder').t`Please share what you expected`,
            value: 'factually-incorrect',
        },
        {
            label: c('collider_2025: Label').t`Did not follow instructions`,
            placeHolder: c('collider_2025: Placeholder').t`Please share what you expected`,
            value: 'did-not-follow-instructions',
        },
        {
            label: c('collider_2025: Label').t`Unsafe or problematic`,
            placeHolder: c('collider_2025: Placeholder').t`Please share what you expected`,
            value: 'unsafe-or-problematic',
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
                    <LumoIcon name="ThumbsDown" size={16} aria-label={c('collider_2025: Action').t`Report an issue`} />
                </Button>
            </Tooltip>
            <ModalTwo {...introModal.modalProps}>
                <ModalTwoHeader title={c('collider_2025: Header').t`Help us improve`} />
                <ModalTwoContent>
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
                </ModalTwoContent>
                <ModalTwoFooter className="flex justify-end">
                    <Button type="button" color="norm" onClick={handleIntroContinue}>{c('collider_2025: Action')
                        .t`Continue`}</Button>
                </ModalTwoFooter>
            </ModalTwo>
            <ModalTwo
                as="form"
                onSubmit={(e: FormEvent<HTMLFormElement>) => withLoading(handleSubmit(e))}
                {...feedbackModal.modalProps}
            >
                <ModalTwoHeader title={c('collider_2025: Header').t`Tell us more`} />
                <ModalTwoContent>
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
                    <InputFieldTwo
                        dir="auto"
                        as={TextAreaTwo}
                        assistContainerClassName="h-0"
                        rows={3}
                        label={textareaPlaceholder}
                        maxLength={1000}
                        value={body ?? ''}
                        onChange={({ target }) => setBody(target.value)}
                    />
                    <Checkbox
                        checked={includeHistory}
                        className="mt-2 mb-4"
                        onChange={(e) => setIncludeHistory(e.target.checked)}
                    >
                        {
                            // translator: Checkbox label letting the user opt into sending the full conversation, not just the current message, along with their feedback.
                            c('collider_2025:Label').t`Include full conversation`
                        }
                    </Checkbox>
                    <p className="m-0 lumo-body-small lumo-color-glyph-mid">
                        {includeHistory
                            ? // translator: Disclaimer shown at the bottom of the feedback form when user opts in to send feedback with the full conversation history.
                              c('collider_2025:Info')
                                  .t`Full history of this conversation, including images and attachments, will be sent to ${BRAND_NAME} for analysis and improvement.`
                            : // translator: Disclaimer shown at the bottom of the feedback form.
                              c('collider_2025:Info')
                                  .t`Your prompt and this response will be sent to ${BRAND_NAME} for analysis and improvement. Images and other attachments are not included.`}
                    </p>
                </ModalTwoContent>
                <ModalTwoFooter>
                    <Button
                        type="button"
                        className="mr-1"
                        disabled={loading}
                        onClick={() => feedbackModal.openModal(false)}
                    >{c('collider_2025: Action').t`Cancel`}</Button>
                    <Button
                        type="submit"
                        disabled={loading || !selectedOption}
                        loading={loading}
                        color="norm"
                        className="mr-1"
                    >{c('collider_2025: Action').t`Submit`}</Button>
                </ModalTwoFooter>
            </ModalTwo>
        </>
    );
};

export default AssistantFeedbackModal;
