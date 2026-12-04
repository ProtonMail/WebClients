import type { OnboardingSurveyAnswers, Variant } from '../../../api/onboardingSurvey';
import { validateSurveyAnswers } from './validateSurveyAnswers';

const full: OnboardingSurveyAnswers = {
    HeardFrom: 'ai_tools',
    PlannedUse: 'main_email',
    JoinReasons: ['private_secure'],
    PreviousProviders: ['gmail'],
};

describe('validateSurveyAnswers', () => {
    it.each<[Variant, OnboardingSurveyAnswers]>([
        ['T1', full],
        ['T2', { HeardFrom: 'ai_tools', PlannedUse: 'main_email' }],
        ['T3', { HeardFrom: 'ai_tools', JoinReasons: ['private_secure'] }],
        ['T4', { HeardFrom: 'ai_tools', PreviousProviders: ['gmail'] }],
    ])('accepts the complete answers of %s', (variant, answers) => {
        expect(validateSurveyAnswers(variant, answers)).toEqual({
            ...answers,
            Variant: variant,
        });
    });

    it('is invalid without answers', () => {
        expect(validateSurveyAnswers('T1', undefined)).toBeUndefined();
        expect(validateSurveyAnswers('T1', {})).toBeUndefined();
    });

    it.each<Variant>(['T1', 'T2', 'T3', 'T4'])('requires Q1 for %s', (variant) => {
        const { HeardFrom, ...rest } = full;
        expect(validateSurveyAnswers(variant, rest)).toBeUndefined();
    });

    it.each<Variant>(['T1', 'T2'])('requires Q2 for %s', (variant) => {
        const { PlannedUse, ...rest } = full;
        expect(validateSurveyAnswers(variant, rest)).toBeUndefined();
    });

    it.each<Variant>(['T1', 'T3'])('requires Q3 for %s', (variant) => {
        expect(validateSurveyAnswers(variant, { ...full, JoinReasons: [] })).toBeUndefined();
        expect(validateSurveyAnswers(variant, { ...full, JoinReasons: undefined })).toBeUndefined();
    });

    it.each<Variant>(['T1', 'T4'])('requires Q4 for %s', (variant) => {
        expect(validateSurveyAnswers(variant, { ...full, PreviousProviders: [] })).toBeUndefined();
        expect(
            validateSurveyAnswers(variant, {
                ...full,
                PreviousProviders: undefined,
            })
        ).toBeUndefined();
    });

    it('drops answers of questions the arm does not show', () => {
        expect(validateSurveyAnswers('T2', full)).toEqual({
            Variant: 'T2',
            HeardFrom: 'ai_tools',
            PlannedUse: 'main_email',
        });
        expect(validateSurveyAnswers('T3', full)).toEqual({
            Variant: 'T3',
            HeardFrom: 'ai_tools',
            JoinReasons: ['private_secure'],
        });
        expect(validateSurveyAnswers('T4', full)).toEqual({
            Variant: 'T4',
            HeardFrom: 'ai_tools',
            PreviousProviders: ['gmail'],
        });
    });
});
