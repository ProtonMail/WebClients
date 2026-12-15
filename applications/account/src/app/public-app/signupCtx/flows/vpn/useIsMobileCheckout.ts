import type { Breakpoints } from '@proton/components/hooks/useActiveBreakpoint';
import { PLANS } from '@proton/payments/core/constants';

interface Options {
    viewportWidth: Breakpoints['viewportWidth'];
    isB2bPlan: boolean;
    signupTrial: boolean;
    checkTrial: boolean;
    planName: string;
}

/**
 * Whether the signup shows the mobile checkout, which showcases the bottom sheet CTA.
 * Phones only: B2B, trials and free signups keep the regular checkout.
 */
export const useIsMobileCheckout = ({ viewportWidth, isB2bPlan, signupTrial, checkTrial, planName }: Options) => {
    return viewportWidth.xsmall && !isB2bPlan && !signupTrial && !checkTrial && planName !== PLANS.FREE;
};
