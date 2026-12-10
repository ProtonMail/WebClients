import type { Location } from 'history';

import { PAYMENTS_API_ERROR_CODES } from '@proton/payments/core/api-error-codes';
import type { CheckSubscriptionData } from '@proton/payments/core/api/api';
import type { BillingAddressExtended } from '@proton/payments/core/billing-address/billing-address';
import { PLANS } from '@proton/payments/core/constants';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import type { Currency, Cycle, FreeSubscription, PaymentsApi, PlanIDs } from '@proton/payments/core/interface';
import { hasPlanIDs } from '@proton/payments/core/planIDs';
import { getFreeCheckResult } from '@proton/payments/core/subscription/freePlans';
import {
    canStartSelfServeTrial,
    getAutoCoupon,
    isModifyingPaidSubscriptionSelection,
} from '@proton/payments/core/subscription/helpers';
import type { Subscription, SubscriptionEstimation } from '@proton/payments/core/subscription/interface';
import { isPaidSubscription } from '@proton/payments/core/type-guards';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { getCroHeaders, getOwnershipVerificationHeaders } from '@proton/shared/lib/fetch/headers';
import { getSecondLevelDomain } from '@proton/shared/lib/helpers/url';
import type { HumanVerificationMethodType } from '@proton/shared/lib/interfaces/HumanVerification';

import { ACCOUNT_PATHS } from '../../accountPaths';
import { SignupHumanVerification } from './interfaces';

export const getIsSignupTrial = ({
    signupTrial,
    planIDs,
    isProvisioned,
    entitlementCatalog,
}: {
    signupTrial: boolean | undefined;
    planIDs: PlanIDs;
    isProvisioned: boolean;
    entitlementCatalog: EntitlementCatalog | undefined;
}) => Boolean(signupTrial) && (isProvisioned || canStartSelfServeTrial(entitlementCatalog, planIDs));

interface SubscriptionPricesParams {
    paymentsApi: PaymentsApi;
    planIDs: PlanIDs;
    currency: Currency;
    cycle: Cycle;
    billingAddress?: BillingAddressExtended;
    coupon?: string;
    offer?: string;
    trial?: boolean;
    ValidateBillingAddress?: boolean;
    VatId: string | undefined;
    previousEstimation?: SubscriptionEstimation;
    subscription?: Subscription | FreeSubscription;
    /** Prices the coupon of a sales-provisioned deal, which is otherwise refused by the coupon whitelist. */
    provisioningToken?: string;
    entitlementCatalog?: EntitlementCatalog;
}

export const getCheckSubscriptionData = ({
    planIDs,
    currency,
    cycle,
    billingAddress,
    coupon: maybeCoupon,
    trial,
    ValidateBillingAddress,
    VatId,
    subscription,
    provisioningToken,
    offer,
}: Omit<
    SubscriptionPricesParams,
    'paymentsApi' | 'previousEstimation' | 'entitlementCatalog'
>): CheckSubscriptionData => {
    const coupon = getAutoCoupon({ coupon: maybeCoupon, planIDs, cycle, trial, currency });

    const data: CheckSubscriptionData = {
        Plans: planIDs,
        Currency: currency,
        Cycle: cycle,
        CouponCode: coupon,
        ValidateBillingAddress,
        VatId,
    };

    if (billingAddress) {
        data.BillingAddress = {
            State: billingAddress.State,
            CountryCode: billingAddress.CountryCode,
            ZipCode: billingAddress.ZipCode,
            Company: billingAddress.Company,
            Address: billingAddress.Address,
            City: billingAddress.City,
            FirstName: billingAddress.FirstName,
            LastName: billingAddress.LastName,
        };
    }

    if (trial) {
        data.IsTrial = true;
    }

    if (isPaidSubscription(subscription) && isModifyingPaidSubscriptionSelection(subscription, planIDs, cycle)) {
        data.ValidateGuards = true;
    }

    if (provisioningToken) {
        data.ProvisioningToken = provisioningToken;
    }

    if (offer) {
        data.Offer = offer;
    }

    return data;
};

const getIsTrialRefused = (error: unknown) =>
    getApiError(error).code === PAYMENTS_API_ERROR_CODES.NOT_ELIGIBLE_FOR_TRIAL;

export async function getSubscriptionPrices({
    paymentsApi,
    previousEstimation,
    entitlementCatalog,
    ...params
}: SubscriptionPricesParams): Promise<SubscriptionEstimation> {
    if (!hasPlanIDs(params.planIDs) || params.planIDs[PLANS.FREE]) {
        return getFreeCheckResult(params.currency, params.cycle);
    }

    const checkSubscription = (trial: boolean) =>
        paymentsApi.checkSubscription(getCheckSubscriptionData({ ...params, trial }), { previousEstimation });

    const trial = getIsSignupTrial({
        signupTrial: params.trial,
        planIDs: params.planIDs,
        isProvisioned: Boolean(params.provisioningToken),
        entitlementCatalog,
    });
    if (!trial) {
        return checkSubscription(false);
    }

    return checkSubscription(true).catch((error) => {
        if (!getIsTrialRefused(error)) {
            throw error;
        }
        return checkSubscription(false);
    });
}

export const isReferralSignup = (location: Location) => {
    return (
        location.pathname.includes(ACCOUNT_PATHS.REFERRAL_PLAN_SELECTION) ||
        location.pathname.includes(ACCOUNT_PATHS.REFERRAL_SIGNUP)
    );
};

export const isBusinessReferralSignup = (location: Location) => {
    return location.pathname.includes(ACCOUNT_PATHS.BUSINESS_REFERRAL);
};

const BUSINESS_REFERRAL_SIGNUP_PARAMS = ['plan', 'currency', 'coupon', 'referrer', 'invite', 'email'];

export const getBusinessReferralRedirect = ({ pathname, search }: Pick<Location, 'pathname' | 'search'>) => {
    const searchParams = new URLSearchParams(search);
    if (!pathname.endsWith(ACCOUNT_PATHS.BUSINESS_SIGNUP_GENERIC) || !searchParams.has('referrer')) {
        return undefined;
    }

    const businessReferralParams = new URLSearchParams(
        [...searchParams].filter(([key]) => BUSINESS_REFERRAL_SIGNUP_PARAMS.includes(key))
    );
    return { pathname: ACCOUNT_PATHS.BUSINESS_REFERRAL_SIGNUP, search: businessReferralParams.toString() };
};

export const isPorkbunSignup = (location: Location) => {
    return (
        location.pathname.includes(ACCOUNT_PATHS.PORKBUN_SIGNUP) ||
        location.pathname.includes(ACCOUNT_PATHS.PORKBUN_SIGN_IN)
    );
};

export const getOptimisticDomains = () => {
    let secondLevelDomain = getSecondLevelDomain(window.location.hostname);
    if (secondLevelDomain.endsWith('.onion') || secondLevelDomain.includes('protonvpn')) {
        secondLevelDomain = 'proton.me';
    }
    return [secondLevelDomain, 'protonmail.com'];
};

export const getTokenPayment = (tokenPayment: string | undefined) => {
    return tokenPayment ? { TokenPayment: tokenPayment } : undefined;
};

export const getPaymentTokenForExternalUsers = (
    hvMode: SignupHumanVerification | undefined,
    paymentToken: string | undefined
) => {
    if (hvMode === SignupHumanVerification.DEFERRED && paymentToken) {
        return {
            Token: paymentToken,
            TokenType: 'payment' as HumanVerificationMethodType,
        };
    }
    if (hvMode === SignupHumanVerification.IMMEDIATE) {
        return undefined;
    }
    return getTokenPayment(paymentToken);
};

export const getHVHeadersBasedOnSignupMode = (
    hvMode: SignupHumanVerification | undefined,
    paymentToken: string | undefined
) => {
    if (hvMode === SignupHumanVerification.DEFERRED) {
        return paymentToken ? getCroHeaders(paymentToken) : getOwnershipVerificationHeaders('lax');
    }
    return {};
};
