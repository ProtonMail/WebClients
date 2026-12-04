import { c } from 'ttag';

import { BRAND_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';

import type { OnboardingSurveyAnswers, Variant } from '../../../api/onboardingSurvey';
import {
    type PostSignupChoice,
    getHeardFromChoices,
    getJoinReasonChoices,
    getPlannedUseChoices,
    getPreviousEmailChoices,
} from './choices';

/**
 * The questions and which ones each arm asks live here, the UI and the validation only read them:
 * testing other questions or another number of questions means editing `QUESTIONS` and `SURVEY_FLOWS`.
 */

export type QuestionId = 'heardFrom' | 'plannedUse' | 'joinReasons' | 'previousProviders';

export interface SurveyQuestion {
    id: QuestionId;
    getTitle: () => string;
    /** Tells how many options can be chosen, e.g. "Choose one" */
    getHint: () => string;
    options: string[];
    getChoices: () => Record<string, PostSignupChoice>;
    /** 1 is a single choice question (radios), more is a multiple choice one (checkboxes) */
    max: number;
    /** Option that clears the others when ticked, e.g. "None, this is my first email" */
    exclusive?: string;
    get: (answers: OnboardingSurveyAnswers | undefined) => { values: string[]; detail: string };
    /** Answers to merge in the form. The free text only stays for an option that asks for it. */
    set: (values: string[], detail?: string) => OnboardingSurveyAnswers;
}

interface QuestionDefinition<T extends string> {
    id: QuestionId;
    getTitle: () => string;
    getHint: () => string;
    getChoices: () => Record<T, PostSignupChoice>;
    max?: number;
    exclusive?: T;
    get: (answers: OnboardingSurveyAnswers | undefined) => { values?: readonly T[]; detail?: string };
    set: (values: T[], detail?: string) => OnboardingSurveyAnswers;
}

// Generic only to type the answers of each question, the rest of the app handles plain strings
const defineQuestion = <T extends string>({
    get,
    set,
    max = 1,
    ...question
}: QuestionDefinition<T>): SurveyQuestion => {
    const choices = question.getChoices();
    const isOption = (value: string): value is T => value in choices;

    return {
        ...question,
        max,
        options: Object.keys(choices),
        get: (answers) => {
            const { values = [], detail = '' } = get(answers);
            return { values: [...values], detail };
        },
        set: (values, detail) => {
            const selected = values.filter(isOption);
            return set(
                selected,
                selected.some((value) => choices[value].placeholder !== undefined) ? detail : undefined
            );
        },
    };
};

const JOIN_REASONS_MAX = 3;

export const QUESTIONS: Record<QuestionId, SurveyQuestion> = {
    heardFrom: defineQuestion({
        id: 'heardFrom',
        getTitle: () => c('Onboarding modal').t`How did you hear about ${BRAND_NAME}?`,
        getHint: () => c('Onboarding modal').t`Choose one`,
        getChoices: getHeardFromChoices,
        get: (a) => ({ values: a?.HeardFrom && [a.HeardFrom], detail: a?.HeardFromDetail }),
        set: ([HeardFrom], HeardFromDetail) => ({ HeardFrom, HeardFromDetail }),
    }),
    plannedUse: defineQuestion({
        id: 'plannedUse',
        getTitle: () => c('Onboarding modal').t`How do you plan to use ${MAIL_APP_NAME}?`,
        getHint: () => c('Onboarding modal').t`Choose one`,
        getChoices: getPlannedUseChoices,
        get: (a) => ({ values: a?.PlannedUse && [a.PlannedUse], detail: a?.PlannedUseDetail }),
        set: ([PlannedUse], PlannedUseDetail) => ({ PlannedUse, PlannedUseDetail }),
    }),
    joinReasons: defineQuestion({
        id: 'joinReasons',
        getTitle: () => c('Onboarding modal').t`Why did you join ${MAIL_APP_NAME}?`,
        getHint: () => c('Onboarding modal').t`Choose up to three`,
        getChoices: getJoinReasonChoices,
        max: JOIN_REASONS_MAX,
        get: (a) => ({ values: a?.JoinReasons, detail: a?.JoinReasonDetail }),
        set: (JoinReasons, JoinReasonDetail) => ({ JoinReasons, JoinReasonDetail }),
    }),
    previousProviders: defineQuestion({
        id: 'previousProviders',
        getTitle: () => c('Onboarding modal').t`Which email did you use before?`,
        getHint: () => c('Onboarding modal').t`Choose all that apply`,
        getChoices: getPreviousEmailChoices,
        max: Infinity,
        // The API rejects "none" combined with other values
        exclusive: 'none',
        get: (a) => ({ values: a?.PreviousProviders, detail: a?.PreviousProviderDetail }),
        set: (PreviousProviders, PreviousProviderDetail) => ({ PreviousProviders, PreviousProviderDetail }),
    }),
};

/** Questions each arm asks, in order */
const SURVEY_FLOWS: Record<Variant, QuestionId[]> = {
    T1: ['heardFrom', 'plannedUse', 'joinReasons', 'previousProviders'],
    T2: ['heardFrom', 'plannedUse'],
    T3: ['heardFrom', 'joinReasons'],
    T4: ['heardFrom', 'previousProviders'],
};

export const getSurveyQuestions = (variant: Variant): SurveyQuestion[] =>
    SURVEY_FLOWS[variant].map((id) => QUESTIONS[id]);

export const isQuestionAnswered = (question: SurveyQuestion, answers: OnboardingSurveyAnswers | undefined) =>
    question.get(answers).values.length > 0;
