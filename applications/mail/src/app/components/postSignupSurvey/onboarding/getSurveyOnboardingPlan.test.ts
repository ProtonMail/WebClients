import { describe, expect, it } from 'vitest';

import type { Variant } from '../../../api/onboardingSurvey';
import { getSurveyOnboardingPlan } from './getSurveyOnboardingPlan';

const plan = (overrides: Partial<Parameters<typeof getSurveyOnboardingPlan>[0]> = {}) =>
    getSurveyOnboardingPlan({
        isRegularB2C: true,
        isInStepsExperiment: false,
        isSurveyEnabled: true,
        variant: 'T2',
        ...overrides,
    });

describe('getSurveyOnboardingPlan', () => {
    it.each<[Variant, string[]]>([
        ['T2', ['heardFrom', 'plannedUse']],
        ['T3', ['heardFrom', 'joinReasons']],
        ['T4', ['heardFrom', 'previousProviders']],
    ])('replaces the app cards with the questions of %s', (variant, ids) => {
        const result = plan({ variant });

        expect(result.isSurveyAudience).toBe(true);
        expect(result.replacesAppCards).toBe(true);
        expect(result.questions.map(({ id }) => id)).toEqual(ids);
    });

    it('keeps the cards and asks nothing in the onboarding for the first treatment, which is still in the audience', () => {
        expect(plan({ variant: 'T1' })).toMatchObject({
            isSurveyAudience: true,
            questions: [],
            replacesAppCards: false,
        });
    });

    it.each([
        ['the flag is off', { isSurveyEnabled: false }],
        ['the user has no arm', { variant: undefined }],
    ])('keeps the regular cards when %s', (_, overrides) => {
        expect(plan(overrides)).toMatchObject({ questions: [], replacesAppCards: false });
    });

    it('leaves users of the steps experiment out of the survey', () => {
        expect(plan({ isInStepsExperiment: true })).toEqual({
            isSurveyAudience: false,
            questions: [],
            replacesAppCards: false,
        });
    });

    it('leaves users outside the regular onboarding out of the survey', () => {
        expect(plan({ isRegularB2C: false }).isSurveyAudience).toBe(false);
    });
});
