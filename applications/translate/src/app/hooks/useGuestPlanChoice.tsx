import { c } from 'ttag';

import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import type { PlanChoiceProps } from '../components/PlanChoice';
import { PLAN_PAIRS } from '../lib/planPairs';
import { useAccount } from '../providers/AccountProvider';
import { useGuestPlanOffers } from './useGuestPlanOffers';

const SIGN_UP_FEATURES = ['images', 'documents', 'voice'] as const;

/** Features a visitor unlocks with an account. */
export type SignUpFeature = (typeof SIGN_UP_FEATURES)[number];

export const isSignUpFeature = (value: string): value is SignUpFeature =>
    SIGN_UP_FEATURES.some((feature) => feature === value);

/** Why a visitor is offered the plans: what needs an account, and that a plan gives more of it. */
export const getSignUpMessage = (feature: SignUpFeature) => {
    if (feature === 'images') {
        // translator: ${BRAND_NAME} is "Proton"
        return c('Info')
            .t`Image translation requires a ${BRAND_NAME} account. Start for free, or choose a plan to translate more.`;
    }
    if (feature === 'documents') {
        // translator: ${BRAND_NAME} is "Proton"
        return c('Info')
            .t`Document translation requires a ${BRAND_NAME} account. Start for free, or choose a plan to translate more.`;
    }
    // translator: ${BRAND_NAME} is "Proton"
    return c('Info')
        .t`Audio transcription and translation requires a ${BRAND_NAME} account. Start for free, or choose a plan to translate more.`;
};

interface Options {
    /** Offers the free account beside the paid plans, when it lifts what the visitor ran into. */
    canUseFreeAccount: boolean;
    /** Called before leaving for the account pages, such as to close a dialog. */
    onLeave?: () => void;
}

/**
 * The plans a visitor can choose from, recommended first: each opens the sign-up page with it selected and the billing
 * cycle chosen. The free account, when it is enough, opens the sign-up page without a plan. One with an account signs
 * in instead, and is offered the plans once back when the free account isn't enough.
 */
export const useGuestPlanChoice = ({ canUseFreeAccount, onLeave }: Options): PlanChoiceProps => {
    const { signIn, signUp } = useAccount();
    const { isLoading, offers, currency } = useGuestPlanOffers('paid');
    return {
        offers,
        currency,
        isLoading,
        recommended: PLAN_PAIRS.paid[0],
        onChoose: (plan, cycle) => {
            onLeave?.();
            signUp(plan, cycle);
        },
        onChooseFree: canUseFreeAccount
            ? () => {
                  onLeave?.();
                  signUp();
              }
            : undefined,
        footer: (
            <>
                {c('Info').t`Already have an account?`}{' '}
                <InlineLinkButton onClick={() => signIn({ thenShowPlans: !canUseFreeAccount })}>
                    {c('Action').t`Sign in`}
                </InlineLinkButton>
            </>
        ),
    };
};
