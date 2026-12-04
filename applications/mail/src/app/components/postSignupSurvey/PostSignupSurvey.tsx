import { useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Card } from '@proton/atoms/Card/Card';
import { Portal } from '@proton/atoms/Portal/Portal';
import { MAIL_APP_NAME } from '@proton/shared/lib/constants';

import { SurveyQuestionForm } from './components/SurveyQuestionForm';
import { usePostSignupSurvey } from './hooks/usePostSignupSurvey';
import { getSurveyQuestions } from './survey/questions';

import './PostSignupSurvey.scss';

interface Props {
    /** Called once, when the survey is dismissed or submitted */
    onClose: () => void;
}

const TEASER_STEP = -1;

/**
 * The survey of the first treatment: a teaser in the corner, then the questions of the arm one after the other.
 * The other treatments ask their questions inside the onboarding instead, see `PostSignupSurveyStep`.
 */
export const PostSignupSurvey = ({ onClose }: Props) => {
    const [step, setStep] = useState(TEASER_STEP);
    const isClosedRef = useRef(false);

    const survey = usePostSignupSurvey();
    const questions = survey.variant ? getSurveyQuestions(survey.variant) : [];
    const question = questions[step];
    const isLastQuestion = step === questions.length - 1;
    const questionNumber = step + 1;

    // The outcome is final once reported, a failing request must never keep the user stuck on the survey
    const handleClose = (report: () => void) => {
        if (isClosedRef.current) {
            return;
        }
        isClosedRef.current = true;

        report();
        onClose();
    };
    const handleDismiss = () => handleClose(survey.dismiss);

    // Capture phase on document, so the click still reaches the page (e.g. Easy Switch buttons) while dismissing.
    // Listens to click, not pointerdown: dismissing refetches the checklist, which can unmount the pressed control before its onClick runs
    const handleDismissRef = useRef(handleDismiss);
    handleDismissRef.current = handleDismiss;
    useEffect(() => {
        const onClick = (event: MouseEvent) => {
            if (event.target instanceof Element && !event.target.closest('.post-signup-survey')) {
                handleDismissRef.current();
            }
        };

        document.addEventListener('click', onClick, true);
        return () => document.removeEventListener('click', onClick, true);
    }, []);

    if (!questions.length) {
        return null;
    }

    const handleNext = () => {
        if (isLastQuestion) {
            handleClose(survey.submit);
        } else {
            setStep(step + 1);
        }
    };

    if (!question) {
        return (
            <Portal>
                <Card
                    rounded="xl"
                    background={false}
                    className="post-signup-survey post-signup-survey--teaser bg-norm shadow-lifted p-6"
                >
                    <p className="mt-0 mb-1 text-sm text-semibold color-primary">{c('Info').t`Quick survey`}</p>
                    <h2 className="mb-1 text-lg text-bold">{c('Header').t`Help shape ${MAIL_APP_NAME}`}</h2>
                    <p className="mt-0 mb-4 text-sm color-weak">
                        {c('Info')
                            .t`${questions.length} quick questions about what brought you here. Your answers guide what we build next.`}
                    </p>
                    <div className="flex justify-space-between">
                        <Button onClick={handleDismiss}>{c('Action').t`Not now`}</Button>
                        <Button color="norm" onClick={() => setStep(0)}>{c('Action').t`Let's go`}</Button>
                    </div>
                </Card>
            </Portal>
        );
    }

    return (
        <Portal>
            <Card
                rounded="xl"
                bordered={false}
                background={false}
                className="post-signup-survey post-signup-survey--question bg-norm shadow-lifted"
            >
                <div className="pt-8 px-8">
                    <SurveyQuestionForm
                        question={question}
                        questionNumber={questionNumber}
                        questionCount={questions.length}
                        survey={survey}
                        onNext={handleNext}
                        nextLabel={isLastQuestion ? c('Action').t`Done` : c('Action').t`Next`}
                        onDismiss={handleDismiss}
                    />
                </div>
            </Card>
        </Portal>
    );
};
