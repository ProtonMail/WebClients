import { PLANS } from '@proton/payments/core/constants';

import type { VPNSignupMode } from './interface';

const eligiblePreSelectedPlans: (string | undefined)[] = [undefined, PLANS.VPN2024, PLANS.BUNDLE];

/**
 * Value of the `v` query parameter of the links to the three plans page: `?v=b`.
 * Growth splits the traffic by link with its own A/B tool, so the page is only shown on these links.
 * `v` is shared with the older VPN 2024 signup experiment (`useVpn2024SignupExperiment`), which only acts
 * on `no-addon` and `pass-addon-only`.
 */
const THREE_PLANS_URL_VALUE = 'b';

type VpnSignupThreePlansVariant = 'Control' | 'Treatment';

interface Options {
    mode: VPNSignupMode;
    isB2bPlan: boolean;
    coupon: string | undefined;
    trial: boolean | undefined;
    preSelectedPlan: string | undefined;
    /** Value of the `v` query parameter, `signupParameters.vpn2024SignupExperimentVariant` */
    urlVariant: string | undefined;
}

/**
 * Three plans page of the VPN signup: Free, VPN Plus and Proton Unlimited cards in the plan selection.
 * It's shown only on links with `?v=b`.
 * Only the default B2C pricing page takes part. B2B, trials, coupons, promotions and links that
 * preselect another plan keep the regular page.
 *
 * `variant` is only set for users who take part, to tag their telemetry: `Treatment` for those who see
 * the three plans, `Control` for the others.
 */
export const useVpnSignupThreePlans = ({ mode, isB2bPlan, coupon, trial, preSelectedPlan, urlVariant }: Options) => {
    const isEligible =
        mode === 'pricing' && !isB2bPlan && !coupon && !trial && eligiblePreSelectedPlans.includes(preSelectedPlan);

    const showThreePlans = isEligible && urlVariant === THREE_PLANS_URL_VALUE;

    const variant: VpnSignupThreePlansVariant | undefined = (() => {
        if (!isEligible) {
            return;
        }
        return showThreePlans ? 'Treatment' : 'Control';
    })();

    return {
        variant,
        showThreePlans,
    };
};
