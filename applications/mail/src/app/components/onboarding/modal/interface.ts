import type { MailDispatch } from '../../../store/store';

export interface OnboardingDoneResult {
    /** Whether the user is in the audience of the post signup survey, the same for every arm */
    isSurveyAudience: boolean;
}

export type OnboardingStepEligibleCallback = (dispatch: MailDispatch) => Promise<{
    canDisplay: boolean;
    preload?: string[];
}>;
