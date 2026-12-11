import { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { TelemetryMailOnboardingEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { APPS } from '@proton/shared/lib/constants';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { defineEvent } from '@proton/telemetry-tracker/lib/defineEvent';
import { allowed, duration, number, topValues } from '@proton/telemetry-tracker/lib/dimensions';
import { defineTimer } from '@proton/telemetry-tracker/lib/timers';
import { tracker } from '@proton/telemetry-tracker/lib/tracker';

import type { ValidationFailureReason } from '../../signupCtx/context/accountData/AccountFormDataContext';

/**
 * Funnel of the web signup (Mail, Calendar and the generic signup), sent to the same measurement group as the Mail
 * onboarding so the two can be read as one funnel.
 * The Account app tracker is created before the session exists, so all these requests are unauthenticated, even after
 * the account is created.
 */

export enum SIGNUP_STEPS {
    planSelection = 'plan_selection',
    accountDetails = 'account_details',
    promo = 'promo',
    payment = 'payment',
    humanVerification = 'human_verification',
    accountCreation = 'account_creation',
    recovery = 'recovery',
    displayName = 'display_name',
}

enum SIGNUP_ACTIONS {
    selectPlan = 'select_plan',
    changeBillingPeriod = 'change_billing_period',
    selectPaymentMethod = 'select_payment_method',
    acceptOffer = 'accept_offer',
    declineOffer = 'decline_offer',
    closeOffer = 'close_offer',
}

type SignupFailureReason = ValidationFailureReason | 'cancelled' | 'payment_refused' | 'account_refused' | 'api_error';

const SIGNUP_FAILURE_REASONS = [
    'email_invalid',
    'username_invalid',
    'address_unavailable',
    'password_empty',
    'password_too_short',
    'password_mismatch',
    'cancelled',
    'payment_refused',
    'account_refused',
    'api_error',
] as const satisfies readonly SignupFailureReason[];

type SignupPaymentMethod = 'card' | 'paypal' | 'bitcoin' | 'ideal' | 'sepa' | 'apple_pay' | 'google_pay' | 'other';

type SignupProduct = 'mail' | 'calendar' | 'generic';

/**
 * The signup of the other products is not tracked: `undefined` means nothing is sent.
 * Without a product the user comes from the generic signup page.
 */
export const getSignupProduct = (product: APP_NAMES | undefined): SignupProduct | undefined => {
    if (product === APPS.PROTONMAIL) {
        return 'mail';
    }

    if (product === APPS.PROTONCALENDAR) {
        return 'calendar';
    }

    if (product === undefined) {
        return 'generic';
    }

    return undefined;
};

/** The API answered with a client error (a refused username, for example) or the failure is another one */
export const getAccountCreationFailureReason = (error: unknown): SignupFailureReason => {
    const { status } = getApiError(error);
    return status >= 400 && status < 500 ? 'account_refused' : 'api_error';
};

export const getSignupPaymentMethod = (type: PAYMENT_METHOD_TYPES | undefined): SignupPaymentMethod => {
    switch (type) {
        case PAYMENT_METHOD_TYPES.CHARGEBEE_CARD:
            return 'card';
        case PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL:
            return 'paypal';
        case PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN:
            return 'bitcoin';
        case PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL:
            return 'ideal';
        case PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT:
            return 'sepa';
        case PAYMENT_METHOD_TYPES.APPLE_PAY:
            return 'apple_pay';
        case PAYMENT_METHOD_TYPES.GOOGLE_PAY:
            return 'google_pay';
        default:
            return 'other';
    }
};

/**
 * Set by the signup page, once. The Account signup is a single page, the product does not change during the flow.
 * Resets the failed attempts: a new page starts a new flow.
 */
let currentProduct: SignupProduct | undefined;
let failedAttempts = 0;
/** Set while the account request is in flight, see `setSignupAccountRequestPending` */
let accountRequestPending = false;
/** The details are validated again by each payment attempt: the step is completed once per flow */
let accountDetailsCompleted = false;

let startedFor: { product: APP_NAMES | undefined } | undefined;

/** Idempotent for the same product: it is called while rendering and again by the effect, which can run twice */
export const startSignupTracking = (product: APP_NAMES | undefined) => {
    if (startedFor && startedFor.product === product) {
        return;
    }
    startedFor = { product };
    currentProduct = getSignupProduct(product);
    failedAttempts = 0;
    accountDetailsCompleted = false;
};

/** The signup page is left: other flows of the Account app share the api and its modals, they must not send signup events */
export const stopSignupTracking = () => {
    startedFor = undefined;
    currentProduct = undefined;
    accountRequestPending = false;
};

const stepDimension = (steps: SIGNUP_STEPS[]) => allowed(steps);

const baseDimensions = {
    flow: allowed(['signup']),
    product: allowed(['mail', 'calendar', 'generic']),
    authState: allowed(['unauthenticated']),
};

/** Plans of the user, `free` when none. Only sent once the plan is certain: after the account is created */
const dimensionsWithPlan = {
    ...baseDimensions,
    plan: topValues(),
};

const signupTimer = defineTimer('signup');

const baseEvent = {
    target: 'telemetry',
    group: TelemetryMeasurementGroups.mailOnboarding,
    values: { activeMs: duration(), timestampMs: number() },
    // The page is reloaded at the end of the signup: a delayed report would be lost
    delay: false,
} as const;

const stepLoad = defineEvent({
    ...baseEvent,
    event: TelemetryMailOnboardingEvents.stepLoad,
    dimensions: {
        ...baseDimensions,
        step: stepDimension([
            SIGNUP_STEPS.planSelection,
            SIGNUP_STEPS.accountDetails,
            SIGNUP_STEPS.promo,
            SIGNUP_STEPS.payment,
            SIGNUP_STEPS.humanVerification,
        ]),
    },
});

const stepLoadWithPlan = defineEvent({
    ...baseEvent,
    event: TelemetryMailOnboardingEvents.stepLoad,
    dimensions: {
        ...dimensionsWithPlan,
        step: stepDimension([SIGNUP_STEPS.recovery]),
    },
});

/** The plan the user picked, on the plan selection */
const planSelected = defineEvent({
    ...baseEvent,
    event: TelemetryMailOnboardingEvents.stepInteracted,
    dimensions: {
        ...dimensionsWithPlan,
        step: stepDimension([SIGNUP_STEPS.planSelection]),
        action: allowed([SIGNUP_ACTIONS.selectPlan]),
    },
});

const billingPeriodChanged = defineEvent({
    ...baseEvent,
    event: TelemetryMailOnboardingEvents.stepInteracted,
    dimensions: {
        ...baseDimensions,
        step: stepDimension([SIGNUP_STEPS.planSelection]),
        action: allowed([SIGNUP_ACTIONS.changeBillingPeriod]),
        cycle: topValues(),
    },
});

const paymentMethodDimension = allowed<SignupPaymentMethod>([
    'card',
    'paypal',
    'bitcoin',
    'ideal',
    'sepa',
    'apple_pay',
    'google_pay',
    'other',
]);

const paymentMethodSelected = defineEvent({
    ...baseEvent,
    event: TelemetryMailOnboardingEvents.stepInteracted,
    dimensions: {
        ...baseDimensions,
        step: stepDimension([SIGNUP_STEPS.payment]),
        action: allowed([SIGNUP_ACTIONS.selectPaymentMethod]),
        paymentMethod: paymentMethodDimension,
    },
});

const offerAnswered = defineEvent({
    ...baseEvent,
    event: TelemetryMailOnboardingEvents.stepInteracted,
    dimensions: {
        ...baseDimensions,
        step: stepDimension([SIGNUP_STEPS.promo]),
        action: allowed([SIGNUP_ACTIONS.acceptOffer, SIGNUP_ACTIONS.declineOffer, SIGNUP_ACTIONS.closeOffer]),
    },
});

const stepCompleted = defineEvent({
    ...baseEvent,
    event: TelemetryMailOnboardingEvents.stepCompleted,
    dimensions: {
        ...baseDimensions,
        step: stepDimension([
            SIGNUP_STEPS.accountDetails,
            SIGNUP_STEPS.promo,
            SIGNUP_STEPS.humanVerification,
            SIGNUP_STEPS.accountCreation,
        ]),
    },
});

const paymentCompleted = defineEvent({
    ...baseEvent,
    event: TelemetryMailOnboardingEvents.stepCompleted,
    dimensions: {
        ...baseDimensions,
        step: stepDimension([SIGNUP_STEPS.payment]),
        paymentMethod: paymentMethodDimension,
    },
});

const displayNameCompleted = defineEvent({
    ...baseEvent,
    event: TelemetryMailOnboardingEvents.stepCompleted,
    dimensions: {
        ...dimensionsWithPlan,
        step: stepDimension([SIGNUP_STEPS.displayName]),
    },
});

const stepFailed = defineEvent({
    ...baseEvent,
    values: { ...baseEvent.values, attempt: number() },
    event: TelemetryMailOnboardingEvents.stepFailed,
    dimensions: {
        ...baseDimensions,
        step: stepDimension([
            SIGNUP_STEPS.accountDetails,
            SIGNUP_STEPS.payment,
            SIGNUP_STEPS.humanVerification,
            SIGNUP_STEPS.accountCreation,
        ]),
        reason: allowed(SIGNUP_FAILURE_REASONS),
    },
});

const flowFinished = defineEvent({
    ...baseEvent,
    event: TelemetryMailOnboardingEvents.flowFinished,
    dimensions: dimensionsWithPlan,
});

/** Idempotent: the first event of the signup starts the timer */
const withTiming = () => {
    tracker.startTimer(signupTimer);

    return { values: { timestampMs: Date.now() } };
};

const timing = { durationFrom: signupTimer };

/** The requests must leave before the page is reloaded: for the events that can end the flow */
const timingAndFlush = { ...timing, flushImmediately: true };

/** Runs `track` with the product dimensions, only when the signup is tracked */
const withProduct = (
    track: (dimensions: { flow: 'signup'; product: SignupProduct; authState: 'unauthenticated' }) => void
) => {
    if (currentProduct) {
        track({
            flow: 'signup',
            product: currentProduct,
            authState: 'unauthenticated',
        });
    }
};

/** The signup form appears and no user is signed in. Plan selection and account details are on the same page */
export const trackSignupPlanSelectionLoaded = () => {
    withProduct((base) => {
        tracker.emit(
            stepLoad,
            {
                dimensions: { ...base, step: SIGNUP_STEPS.planSelection },
                ...withTiming(),
            },
            timing
        );
        tracker.emit(
            stepLoad,
            {
                dimensions: { ...base, step: SIGNUP_STEPS.accountDetails },
                ...withTiming(),
            },
            timing
        );
    });
};

/** `plan` is the plan the user picked, not the one they hold */
export const trackSignupPlanSelected = (plan: string) => {
    withProduct((base) => {
        tracker.emit(
            planSelected,
            {
                dimensions: {
                    ...base,
                    plan,
                    step: SIGNUP_STEPS.planSelection,
                    action: SIGNUP_ACTIONS.selectPlan,
                },
                ...withTiming(),
            },
            timing
        );
    });
};

export const trackSignupBillingPeriodChanged = (cycle: number) => {
    withProduct((base) => {
        tracker.emit(
            billingPeriodChanged,
            {
                dimensions: {
                    ...base,
                    step: SIGNUP_STEPS.planSelection,
                    action: SIGNUP_ACTIONS.changeBillingPeriod,
                    cycle: `${cycle}`,
                },
                ...withTiming(),
            },
            timing
        );
    });
};

/** The details are valid and the user goes on (to the offer, the payment or the account creation) */
export const trackSignupAccountDetailsCompleted = () => {
    if (accountDetailsCompleted) {
        return;
    }

    withProduct((base) => {
        accountDetailsCompleted = true;
        tracker.emit(
            stepCompleted,
            {
                dimensions: { ...base, step: SIGNUP_STEPS.accountDetails },
                ...withTiming(),
            },
            timing
        );
    });
};

export const trackSignupFailed = (
    step:
        | SIGNUP_STEPS.accountDetails
        | SIGNUP_STEPS.payment
        | SIGNUP_STEPS.humanVerification
        | SIGNUP_STEPS.accountCreation,
    reasons: SignupFailureReason[]
) => {
    if (!reasons.length) {
        return;
    }

    withProduct((base) => {
        failedAttempts += 1;
        new Set(reasons).forEach((reason) => {
            tracker.emit(
                stepFailed,
                {
                    dimensions: { ...base, step, reason },
                    values: {
                        timestampMs: Date.now(),
                        attempt: failedAttempts,
                    },
                },
                timing
            );
        });
    });
};

/** One event per reason: a submit can fail on several fields */
export const trackSignupAccountDetailsFailed = (reasons: SignupFailureReason[]) => {
    trackSignupFailed(SIGNUP_STEPS.accountDetails, reasons);
};

/** The special offer (Mail Plus trial) shown to the free signups */
export const trackSignupPromoLoaded = () => {
    withProduct((base) => {
        tracker.emit(
            stepLoad,
            {
                dimensions: { ...base, step: SIGNUP_STEPS.promo },
                ...withTiming(),
            },
            timing
        );
    });
};

export const trackSignupPromoAnswered = (answer: 'accept' | 'decline' | 'close') => {
    const action = (
        {
            accept: SIGNUP_ACTIONS.acceptOffer,
            decline: SIGNUP_ACTIONS.declineOffer,
            close: SIGNUP_ACTIONS.closeOffer,
        } as const
    )[answer];

    withProduct((base) => {
        tracker.emit(
            offerAnswered,
            {
                dimensions: { ...base, step: SIGNUP_STEPS.promo, action },
                ...withTiming(),
            },
            timing
        );
        // Whatever the answer, the user goes on: with the free plan or, when the offer is accepted, with the trial
        tracker.emit(stepCompleted, { dimensions: { ...base, step: SIGNUP_STEPS.promo }, ...withTiming() }, timing);
    });
};

/**
 * The human verification can also be asked by other requests (the payment methods): only the one of the account
 * request is a step of the signup.
 */
export const setSignupAccountRequestPending = (pending: boolean) => {
    accountRequestPending = pending;
};

/** The backend asks to verify the user is human before creating the account, the modal is displayed */
export const trackSignupHumanVerificationLoaded = () => {
    if (!accountRequestPending) {
        return;
    }

    withProduct((base) => {
        tracker.emit(
            stepLoad,
            { dimensions: { ...base, step: SIGNUP_STEPS.humanVerification }, ...withTiming() },
            timing
        );
    });
};

/** The user passed the verification: the account request goes through */
export const trackSignupHumanVerificationCompleted = () => {
    withProduct((base) => {
        tracker.emit(
            stepCompleted,
            { dimensions: { ...base, step: SIGNUP_STEPS.humanVerification }, ...withTiming() },
            timing
        );
    });
};

/** The payment form is displayed: the plan is paid */
export const trackSignupPaymentLoaded = () => {
    withProduct((base) => {
        tracker.emit(
            stepLoad,
            {
                dimensions: { ...base, step: SIGNUP_STEPS.payment },
                ...withTiming(),
            },
            timing
        );
    });
};

export const trackSignupPaymentMethodSelected = (type: PAYMENT_METHOD_TYPES | undefined) => {
    withProduct((base) => {
        tracker.emit(
            paymentMethodSelected,
            {
                dimensions: {
                    ...base,
                    step: SIGNUP_STEPS.payment,
                    action: SIGNUP_ACTIONS.selectPaymentMethod,
                    paymentMethod: getSignupPaymentMethod(type),
                },
                ...withTiming(),
            },
            timing
        );
    });
};

/** The payment method is ready to be charged */
export const trackSignupPaymentCompleted = (type: PAYMENT_METHOD_TYPES | undefined) => {
    withProduct((base) => {
        tracker.emit(
            paymentCompleted,
            {
                dimensions: {
                    ...base,
                    step: SIGNUP_STEPS.payment,
                    paymentMethod: getSignupPaymentMethod(type),
                },
                ...withTiming(),
            },
            timing
        );
    });
};

/** After the account is set up. Without onboarding the user is redirected right after this step */
export const trackSignupAccountCreated = () => {
    withProduct((base) => {
        tracker.emit(
            stepCompleted,
            {
                dimensions: { ...base, step: SIGNUP_STEPS.accountCreation },
                ...withTiming(),
            },
            timingAndFlush
        );
    });
};

export const trackSignupRecoveryLoaded = (plan: string) => {
    withProduct((base) => {
        tracker.emit(
            stepLoadWithPlan,
            {
                dimensions: { ...base, plan, step: SIGNUP_STEPS.recovery },
                ...withTiming(),
            },
            timing
        );
    });
};

/** Last step of the signup: the display name is saved, the user is then redirected, so the batch is flushed */
export const trackSignupDisplayNameCompleted = (plan: string) => {
    withProduct((base) => {
        tracker.emit(
            displayNameCompleted,
            {
                dimensions: { ...base, plan, step: SIGNUP_STEPS.displayName },
                ...withTiming(),
            },
            timing
        );
        tracker.emit(
            flowFinished,
            { dimensions: { ...base, plan }, ...withTiming() },
            { ...timing, stopTimer: true, flushImmediately: true }
        );
    });
};
