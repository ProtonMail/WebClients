import { getCodeOnboardingSteps, shouldShowUltraStep } from './codeOnboardingSteps';

describe('codeOnboardingSteps', () => {
    it('lists Lumo Code, API and Ultra, or only the first two', () => {
        expect(getCodeOnboardingSteps({ includeUltra: true })).toEqual(['lumo-code', 'api', 'ultra']);
        expect(getCodeOnboardingSteps({ includeUltra: false })).toEqual(['lumo-code', 'api']);
    });

    it('shows the Ultra step only to people who can buy a plan, without Lumo Code, outside organizations', () => {
        expect(shouldShowUltraStep({ showPlanCards: true, hasLumoCode: false, isB2B: false })).toBe(true);
        expect(shouldShowUltraStep({ showPlanCards: true, hasLumoCode: true, isB2B: false })).toBe(false);
        expect(shouldShowUltraStep({ showPlanCards: true, hasLumoCode: false, isB2B: true })).toBe(false);
        expect(shouldShowUltraStep({ showPlanCards: false, hasLumoCode: false, isB2B: false })).toBe(false);
    });
});
