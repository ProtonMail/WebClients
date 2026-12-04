import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';

import type { usePostSignupSurvey } from '../hooks/usePostSignupSurvey';
import { type SurveyQuestion, isQuestionAnswered } from '../survey/questions';
import { SurveyOptions, getSurveyTitleId } from './SurveyOptions';

interface Props {
    question: SurveyQuestion;
    /** 1-based position of the question in the survey of the arm */
    questionNumber: number;
    questionCount: number;
    survey: ReturnType<typeof usePostSignupSurvey>;
    onNext: () => void;
    nextLabel: string;
    /** Only the standalone survey can be dismissed, inside the onboarding the user can only go to the next step */
    onDismiss?: () => void;
}

/**
 * One question of the survey, the same design wherever it is displayed (standalone survey or onboarding step).
 * The footer sticks to the bottom of the scrolling parent, so the user never has to scroll to find the buttons.
 */
export const SurveyQuestionForm = ({
    question,
    questionNumber,
    questionCount,
    survey,
    onNext,
    nextLabel,
    onDismiss,
}: Props) => (
    <div className="flex flex-column gap-5">
        <p className="m-0 text-sm color-weak">{c('Info').t`Question ${questionNumber} of ${questionCount}`}</p>
        <div>
            <h2 id={getSurveyTitleId(question)} className="m-0 text-xl text-semibold">
                {question.getTitle()}
            </h2>
            <p className="mt-1 mb-0 color-weak">{question.getHint()}</p>
        </div>
        {/* Keyed by question so a free text field never carries over to the next one */}
        <SurveyOptions key={question.id} question={question} answers={survey.form} onChange={survey.saveAnswers} />
        <div className="post-signup-survey-footer flex gap-3 bg-norm pt-2 pb-6">
            {onDismiss && <Button className="flex-1" onClick={onDismiss}>{c('Action').t`Dismiss`}</Button>}
            <Button
                className="flex-1"
                color="norm"
                disabled={!isQuestionAnswered(question, survey.form)}
                onClick={onNext}
            >
                {nextLabel}
            </Button>
        </div>
    </div>
);
