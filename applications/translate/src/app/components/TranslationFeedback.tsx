import type { FormEvent } from 'react';
import { useState } from 'react';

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
import Prompt from '@proton/components/components/prompt/Prompt';
import { InputField } from '@proton/components/components/v2/field/InputField';
import TextArea from '@proton/components/components/v2/input/TextArea';
import useLoading from '@proton/hooks/useLoading';
import type { AssistantFeedback } from '@proton/shared/lib/api/feedback';
import { sendAssistantFeedback } from '@proton/shared/lib/api/feedback';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import type { FeedbackCategory, FeedbackSubject } from '../lib/feedback';
import {
    FEEDBACK_BODY_MAX_LENGTH,
    FEEDBACK_CATEGORIES,
    getNegativeFeedback,
    getPositiveFeedback,
    hasSeenFeedbackIntro,
    markFeedbackIntroSeen,
} from '../lib/feedback';
import { IconThumbsDown, IconThumbsUp } from './icons';

const getCategoryLabels = (): Record<FeedbackCategory, string> => ({
    'wrong-meaning': c('Label').t`Wrong meaning`,
    unnatural: c('Label').t`Sounds unnatural`,
    'missing-or-added': c('Label').t`Missing or added text`,
    'wrong-language': c('Label').t`Wrong language`,
    // translator: the translation didn't follow the options chosen in the style settings, such as formality or context
    'did-not-follow-style': c('Label').t`Ignored the style settings`,
    'unsafe-or-problematic': c('Label').t`Unsafe or problematic`,
});

interface Props {
    subject: FeedbackSubject;
}

export const TranslationFeedback = ({ subject }: Props) => {
    const api = useApi();
    const { APP_VERSION } = useConfig();
    const { createNotification } = useNotifications();
    const [isSendingPositive, withSendingPositive] = useLoading();
    const [isSendingNegative, withSendingNegative] = useLoading();

    // Feedback belongs to the translation it was given on: a new one can be rated again.
    const subjectKey = JSON.stringify([subject.sourceText, subject.translation, subject.target]);
    const [sentFor, setSentFor] = useState<string>();
    const isSent = sentFor === subjectKey;

    const [isIntroOpen, setIntroOpen] = useState(false);
    const [isFormOpen, setFormOpen] = useState(false);
    const [category, setCategory] = useState<FeedbackCategory>();
    const [body, setBody] = useState('');
    // Off each time: the text is sent unencrypted, so only when the reader asks for it.
    const [includeText, setIncludeText] = useState(false);

    const metadata = { appVersion: APP_VERSION };

    const send = async (feedback: AssistantFeedback) => {
        try {
            await api(sendAssistantFeedback(feedback));
            createNotification({ text: c('Success').t`Thanks for the feedback!` });
            setSentFor(subjectKey);
            return true;
        } catch {
            createNotification({
                type: 'error',
                text: c('Error').t`There was an issue saving your feedback. Try again later.`,
            });
            return false;
        }
    };

    const sendPositive = () => withSendingPositive(send(getPositiveFeedback(subject, metadata)));

    const handleThumbUp = () => {
        if (hasSeenFeedbackIntro()) {
            void sendPositive();
            return;
        }
        setIntroOpen(true);
    };

    const handleIntroContinue = () => {
        markFeedbackIntroSeen();
        setIntroOpen(false);
        void sendPositive();
    };

    const closeForm = () => {
        setFormOpen(false);
        setCategory(undefined);
        setBody('');
        setIncludeText(false);
    };

    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!category) {
            return;
        }
        if (await send(getNegativeFeedback(subject, { category, body, includeText }, metadata))) {
            closeForm();
        }
    };

    const isDisabled = isSent || isSendingPositive || isSendingNegative;
    const likeLabel = c('Action').t`Good translation`;
    const reportLabel = c('Action').t`Report an issue`;
    const categoryLabels = getCategoryLabels();

    return (
        <>
            <Tooltip originalPlacement="bottom" title={likeLabel}>
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    className="translate-quiet"
                    onClick={handleThumbUp}
                    disabled={isDisabled}
                    loading={isSendingPositive}
                    aria-label={likeLabel}
                >
                    <IconThumbsUp />
                </Button>
            </Tooltip>
            <Tooltip originalPlacement="bottom" title={reportLabel}>
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    className="translate-quiet"
                    onClick={() => setFormOpen(true)}
                    disabled={isDisabled}
                    aria-label={reportLabel}
                >
                    <IconThumbsDown />
                </Button>
            </Tooltip>

            <Prompt
                open={isIntroOpen}
                onClose={() => setIntroOpen(false)}
                title={c('Title').t`Help us improve`}
                buttons={[
                    <Button key="continue" color="norm" onClick={handleIntroContinue}>
                        {c('Action').t`Continue`}
                    </Button>,
                    <Button key="cancel" onClick={() => setIntroOpen(false)}>
                        {c('Action').t`Cancel`}
                    </Button>,
                ]}
            >
                <p className="m-0 lumo-body-medium lumo-color-glyph-mid">
                    {c('Info')
                        .t`This tells ${BRAND_NAME} that you liked the translation, and which model wrote it. Your text and its translation are not included.`}
                </p>
            </Prompt>

            <ModalTwo
                as="form"
                open={isFormOpen}
                onClose={closeForm}
                onSubmit={(event: FormEvent<HTMLFormElement>) => withSendingNegative(handleSubmit(event))}
            >
                <ModalTwoHeader title={c('Title').t`What was wrong?`} />
                <ModalTwoContent>
                    <ul className="unstyled m-0 mb-2 flex flex-wrap gap-2">
                        {FEEDBACK_CATEGORIES.map((value) => {
                            const isSelected = category === value;
                            return (
                                <li key={value} className="inline-flex">
                                    <Button
                                        size="small"
                                        shape={isSelected ? 'solid' : 'outline'}
                                        color={isSelected ? 'norm' : undefined}
                                        aria-pressed={isSelected}
                                        onClick={() => setCategory(value)}
                                    >
                                        {categoryLabels[value]}
                                    </Button>
                                </li>
                            );
                        })}
                    </ul>
                    <InputField
                        as={TextArea}
                        dir="auto"
                        rows={3}
                        assistContainerClassName="h-0"
                        label={c('Label').t`What did you expect? (optional)`}
                        maxLength={FEEDBACK_BODY_MAX_LENGTH}
                        value={body}
                        onChange={({ target }: { target: HTMLTextAreaElement }) => setBody(target.value)}
                    />
                    <Checkbox
                        id="translate-feedback-include-text"
                        className="mt-4"
                        checked={includeText}
                        onChange={({ target }) => setIncludeText(target.checked)}
                    >
                        {c('Label').t`Include my text and its translation`}
                    </Checkbox>
                    <p className="mt-2 mb-0 lumo-body-small lumo-color-glyph-mid">
                        {includeText
                            ? // translator: shown at the bottom of the form that reports an issue with a translation, when the user chose to include their text
                              c('Info')
                                  .t`Your text, its translation, and the style settings will be sent to ${BRAND_NAME} for analysis and improvement.`
                            : // translator: shown at the bottom of the form that reports an issue with a translation, when the user chose not to include their text
                              c('Info')
                                  .t`Your answers and the style settings will be sent to ${BRAND_NAME} for analysis and improvement. Your text and its translation won't be.`}
                    </p>
                </ModalTwoContent>
                <ModalTwoFooter>
                    <Button type="button" disabled={isSendingNegative} onClick={closeForm}>
                        {c('Action').t`Cancel`}
                    </Button>
                    <Button type="submit" color="norm" disabled={!category} loading={isSendingNegative}>
                        {c('Action').t`Submit`}
                    </Button>
                </ModalTwoFooter>
            </ModalTwo>
        </>
    );
};
