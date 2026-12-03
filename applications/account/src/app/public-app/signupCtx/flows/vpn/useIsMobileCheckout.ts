import type { Breakpoints } from '@proton/components/hooks/useActiveBreakpoint';
import { PLANS } from '@proton/payments/core/constants';

/**
 * Value of the `v` query parameter of the links that show the mobile checkout: `?v=b`.
 * Growth splits the traffic by link with its own A/B tool on the pricing page, so the signup
 * follows the link instead of picking a variant of its own.
 */
const MOBILE_CHECKOUT_URL_VALUE = 'b';

interface Options {
    viewportWidth: Breakpoints['viewportWidth'];
    isB2bPlan: boolean;
    signupTrial: boolean;
    checkTrial: boolean;
    planName: string;
    /** Value of the `v` query parameter, `signupParameters.vpn2024SignupExperimentVariant` */
    urlVariant: string | undefined;
}

/**
 * Whether the signup shows the mobile checkout, on links with `?v=b` (any case).
 * Phones only: B2B, trials and free signups keep the regular checkout.
 */
export const useIsMobileCheckout = ({
    viewportWidth,
    isB2bPlan,
    signupTrial,
    checkTrial,
    planName,
    urlVariant,
}: Options) => {
    return (
        urlVariant?.toLowerCase() === MOBILE_CHECKOUT_URL_VALUE &&
        viewportWidth.xsmall &&
        !isB2bPlan &&
        !signupTrial &&
        !checkTrial &&
        planName !== PLANS.FREE
    );
};
