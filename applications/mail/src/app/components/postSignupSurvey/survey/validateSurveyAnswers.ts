import type { OnboardingSurveyAnswers, OnboardingSurveyPayload, Variant } from '../../../api/onboardingSurvey';
import { getSurveyQuestions } from './questions';

/**
 * Returns the payload to submit for the arm of the user, only with the answers of its questions,
 * or undefined when one of them is not answered.
 */
export const validateSurveyAnswers = (
    variant: Variant,
    answers: OnboardingSurveyAnswers | undefined
): OnboardingSurveyPayload | undefined => {
    const payload: OnboardingSurveyPayload = { Variant: variant };

    for (const question of getSurveyQuestions(variant)) {
        const { values, detail } = question.get(answers);
        if (!values.length) {
            return undefined;
        }
        Object.assign(payload, question.set(values, detail.trim() || undefined));
    }

    return payload;
};
