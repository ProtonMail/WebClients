import type { CodeOnboardingStepName } from '../../util/telemetry';

export type CodeOnboardingStep = CodeOnboardingStepName;

interface UltraStepInput {
    /** `useLumoPlanOptions().showPlanCards`: the Lumo 2026 plan cards are on and this user can buy a plan here. */
    showPlanCards: boolean;
    /** The user already has the `lumo-code` entitlement (Ultra, Professional, Workspace Premium, Visionary). */
    hasLumoCode: boolean;
    /** Business organizations: members can't buy a plan themselves. */
    isB2B: boolean;
}

/** The Ultra step sells Lumo Ultra, so it's only for people who can buy it and don't have Lumo Code yet. */
export const shouldShowUltraStep = ({ showPlanCards, hasLumoCode, isB2B }: UltraStepInput): boolean => {
    return showPlanCards && !hasLumoCode && !isB2B;
};

export const getCodeOnboardingSteps = ({ includeUltra }: { includeUltra: boolean }): CodeOnboardingStep[] => {
    const steps: CodeOnboardingStep[] = ['lumo-code', 'api'];
    if (includeUltra) {
        steps.push('ultra');
    }
    return steps;
};
