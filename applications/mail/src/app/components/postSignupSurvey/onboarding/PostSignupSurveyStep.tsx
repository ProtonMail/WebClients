import { c } from 'ttag';

import OnboardingStep from '@proton/components/containers/onboarding/OnboardingStep';
import type {
    OnboardingStepComponent,
    OnboardingStepRenderCallback,
} from '@proton/components/containers/onboarding/interface';

import { TrackOnboardingStepLoad } from '../../../telemetry/TrackOnboardingStepLoad';
import { ONBOARDING_STEPS, useOnboardingTracking } from '../../../telemetry/onboardingEvents';
import { SurveyQuestionForm } from '../components/SurveyQuestionForm';
import type { usePostSignupSurvey } from '../hooks/usePostSignupSurvey';
import type { QuestionId, SurveyQuestion } from '../survey/questions';

const SURVEY_STEPS: Record<QuestionId, ONBOARDING_STEPS> = {
    heardFrom: ONBOARDING_STEPS.surveyHeardFrom,
    plannedUse: ONBOARDING_STEPS.surveyPlannedUse,
    joinReasons: ONBOARDING_STEPS.surveyJoinReasons,
    previousProviders: ONBOARDING_STEPS.surveyPreviousProviders,
};

interface Props extends OnboardingStepRenderCallback {
    question: SurveyQuestion;
    questionNumber: number;
    questionCount: number;
    survey: ReturnType<typeof usePostSignupSurvey>;
}

const PostSignupSurveyStep = ({ question, questionNumber, questionCount, survey, onNext }: Props) => {
    const { trackStepCompleted } = useOnboardingTracking();

    const step = SURVEY_STEPS[question.id];

    const handleNext = () => {
        trackStepCompleted(step);
        onNext();
    };

    return (
        <OnboardingStep>
            <TrackOnboardingStepLoad step={step} />
            <SurveyQuestionForm
                question={question}
                questionNumber={questionNumber}
                questionCount={questionCount}
                survey={survey}
                onNext={handleNext}
                nextLabel={c('Onboarding modal').t`Next`}
            />
        </OnboardingStep>
    );
};

/**
 * `OnboardingModal` calls the steps as functions, hooks cannot run in them:
 * each step only returns the element of the component that does the work.
 */
export const getSurveyOnboardingSteps = (
    questions: SurveyQuestion[],
    survey: Props['survey']
): OnboardingStepComponent[] =>
    questions.map((question, index) => (props) => (
        <PostSignupSurveyStep
            key={question.id}
            question={question}
            questionNumber={index + 1}
            questionCount={questions.length}
            survey={survey}
            {...props}
        />
    ));
