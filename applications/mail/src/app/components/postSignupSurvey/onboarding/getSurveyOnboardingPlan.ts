import type { Variant } from '../../../api/onboardingSurvey';
import { type SurveyQuestion, getSurveyQuestions } from '../survey/questions';

interface SurveyOnboardingPlan {
    /** Whether the user is in the audience of the survey, the same for every arm */
    isSurveyAudience: boolean;
    /** Questions to ask as onboarding steps, none for the first treatment (asked after the onboarding) */
    questions: SurveyQuestion[];
    /** Whether the app download cards are replaced by the questions */
    replacesAppCards: boolean;
}

/**
 * What the post signup survey changes in the regular B2C onboarding.
 * Users of the steps experiment are left out, so the two experiments never overlap
 * (until the steps experiment is cleaned up, which makes this guard useless).
 */
export const getSurveyOnboardingPlan = ({
    isRegularB2C,
    isInStepsExperiment,
    isSurveyEnabled,
    variant,
}: {
    isRegularB2C: boolean;
    isInStepsExperiment: boolean;
    isSurveyEnabled: boolean;
    variant: Variant | undefined;
}): SurveyOnboardingPlan => {
    if (!isRegularB2C || isInStepsExperiment) {
        return { isSurveyAudience: false, questions: [], replacesAppCards: false };
    }

    // The first treatment asks its questions after the onboarding, see MailStartupModals
    if (!isSurveyEnabled || !variant || variant === 'T1') {
        return { isSurveyAudience: true, questions: [], replacesAppCards: false };
    }

    return { isSurveyAudience: true, questions: getSurveyQuestions(variant), replacesAppCards: true };
};
