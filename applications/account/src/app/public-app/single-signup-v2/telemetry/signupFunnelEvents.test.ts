import { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import { TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { APPS } from '@proton/shared/lib/constants';
import { mockTracker } from '@proton/telemetry-tracker/testing';

import {
    SIGNUP_STEPS,
    getAccountCreationFailureReason,
    getSignupPaymentMethod,
    getSignupProduct,
    setSignupAccountRequestPending,
    startSignupTracking,
    stopSignupTracking,
    trackSignupAccountCreated,
    trackSignupAccountDetailsCompleted,
    trackSignupAccountDetailsFailed,
    trackSignupBillingPeriodChanged,
    trackSignupDisplayNameCompleted,
    trackSignupHumanVerificationCompleted,
    trackSignupHumanVerificationLoaded,
    trackSignupFailed,
    trackSignupPaymentCompleted,
    trackSignupPaymentLoaded,
    trackSignupPaymentMethodSelected,
    trackSignupPlanSelected,
    trackSignupPlanSelectionLoaded,
    trackSignupPromoAnswered,
    trackSignupPromoLoaded,
    trackSignupRecoveryLoaded,
} from './signupFunnelEvents';

describe('signup funnel events', () => {
    let recorder: ReturnType<typeof mockTracker>;

    beforeEach(() => {
        recorder = mockTracker();
        startSignupTracking(APPS.PROTONMAIL);
        setSignupAccountRequestPending(true);
    });

    afterEach(() => {
        recorder.restore();
    });

    it('tracks the Mail, Calendar and generic signups only', () => {
        expect(getSignupProduct(APPS.PROTONMAIL)).toBe('mail');
        expect(getSignupProduct(APPS.PROTONCALENDAR)).toBe('calendar');
        expect(getSignupProduct(undefined)).toBe('generic');
        expect(getSignupProduct(APPS.PROTONPASS)).toBeUndefined();
    });

    it('sends nothing for other products', () => {
        startSignupTracking(APPS.PROTONDRIVE);

        trackSignupPlanSelectionLoaded();
        trackSignupPlanSelected('mail2022');
        trackSignupBillingPeriodChanged(12);
        trackSignupAccountDetailsCompleted();
        trackSignupAccountDetailsFailed(['email_invalid']);
        trackSignupPromoLoaded();
        trackSignupPromoAnswered('accept');
        trackSignupHumanVerificationLoaded();
        trackSignupHumanVerificationCompleted();
        trackSignupPaymentLoaded();
        trackSignupPaymentMethodSelected(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD);
        trackSignupPaymentCompleted(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD);
        trackSignupAccountCreated();
        trackSignupRecoveryLoaded('free');
        trackSignupDisplayNameCompleted('free');

        expect(recorder.reports).toHaveLength(0);
    });

    it('sends unauthenticated events to the signup onboarding group, without plan before the account exists', () => {
        trackSignupPlanSelectionLoaded();

        expect(recorder.reports.map(({ event }) => event)).toEqual(['step_load', 'step_load']);
        const [report] = recorder.reports;
        expect(report.measurementGroup).toBe(TelemetryMeasurementGroups.mailOnboarding);
        expect(report.delay).toBe(false);
        expect(report.dimensions).toEqual({
            flow: 'signup',
            product: 'mail',
            authState: 'unauthenticated',
            step: 'plan_selection',
        });
        expect(recorder.reports[1].dimensions).toMatchObject({
            step: 'account_details',
        });
    });

    it('reports the plan and the billing period the user picks', () => {
        trackSignupPlanSelected('mail2022');
        trackSignupBillingPeriodChanged(12);

        expect(recorder.reports[0]).toMatchObject({
            event: 'step_interacted',
            dimensions: {
                step: 'plan_selection',
                action: 'select_plan',
                plan: 'mail2022',
            },
        });
        expect(recorder.reports[1]).toMatchObject({
            event: 'step_interacted',
            dimensions: {
                step: 'plan_selection',
                action: 'change_billing_period',
                cycle: '12',
            },
        });
    });

    it('sends one failure per reason with the number of failed attempts', () => {
        trackSignupAccountDetailsFailed(['email_invalid', 'password_too_short', 'email_invalid']);
        trackSignupFailed(SIGNUP_STEPS.payment, ['api_error']);

        expect(recorder.reports.map(({ event }) => event)).toEqual(['step_failed', 'step_failed', 'step_failed']);
        expect(recorder.reports.map(({ dimensions }) => dimensions?.reason)).toEqual([
            'email_invalid',
            'password_too_short',
            'api_error',
        ]);
        expect(recorder.reports[0].values).toMatchObject({ attempt: 1 });
        expect(recorder.reports[2].values).toMatchObject({ attempt: 2 });
    });

    it('sends nothing once the signup page is left', () => {
        stopSignupTracking();
        trackSignupPlanSelectionLoaded();

        expect(recorder.reports).toHaveLength(0);
    });

    it('ignores the human verification asked by another request than the account one', () => {
        setSignupAccountRequestPending(false);
        trackSignupHumanVerificationLoaded();

        expect(recorder.reports).toHaveLength(0);
    });

    it('reports the human verification, and the user closing it', () => {
        trackSignupHumanVerificationLoaded();
        trackSignupFailed(SIGNUP_STEPS.humanVerification, ['cancelled']);
        trackSignupHumanVerificationCompleted();

        expect(recorder.reports.map(({ event, dimensions }) => [event, dimensions?.step, dimensions?.reason])).toEqual([
            ['step_load', 'human_verification', undefined],
            ['step_failed', 'human_verification', 'cancelled'],
            ['step_completed', 'human_verification', undefined],
        ]);
    });

    it('reports a refused payment apart from an API failure', () => {
        trackSignupFailed(SIGNUP_STEPS.payment, ['payment_refused']);

        expect(recorder.reports[0].dimensions).toMatchObject({ step: 'payment', reason: 'payment_refused' });
    });

    it('completes the account details once per flow, even when validated again', () => {
        trackSignupAccountDetailsCompleted();
        trackSignupAccountDetailsCompleted();
        expect(recorder.reports).toHaveLength(1);

        stopSignupTracking();
        startSignupTracking(APPS.PROTONMAIL);
        trackSignupAccountDetailsCompleted();
        expect(recorder.reports).toHaveLength(2);
    });

    it('tells a refused account request from a failure of the API', () => {
        expect(getAccountCreationFailureReason({ status: 422 })).toBe('account_refused');
        expect(getAccountCreationFailureReason({ status: 500 })).toBe('api_error');
        expect(getAccountCreationFailureReason(new Error('network'))).toBe('api_error');
    });

    it('sends nothing when the failure has no reason', () => {
        trackSignupAccountDetailsFailed([]);

        expect(recorder.reports).toHaveLength(0);
    });

    it('reports the answer to the special offer, then the completed step', () => {
        trackSignupPromoLoaded();
        trackSignupPromoAnswered('decline');
        trackSignupPromoAnswered('close');

        expect(recorder.reports.map(({ event, dimensions }) => [event, dimensions?.action])).toEqual([
            ['step_load', undefined],
            ['step_interacted', 'decline_offer'],
            ['step_completed', undefined],
            ['step_interacted', 'close_offer'],
            ['step_completed', undefined],
        ]);
    });

    it('reports the payment method as a closed value', () => {
        trackSignupPaymentMethodSelected(PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL);
        trackSignupPaymentCompleted(PAYMENT_METHOD_TYPES.TOKEN);

        expect(recorder.reports[0].dimensions).toMatchObject({
            step: 'payment',
            paymentMethod: 'paypal',
        });
        expect(recorder.reports[1]).toMatchObject({
            event: 'step_completed',
            dimensions: { step: 'payment', paymentMethod: 'other' },
        });
        expect(getSignupPaymentMethod(undefined)).toBe('other');
    });

    it('flushes the account creation, as the user can be redirected right after', () => {
        trackSignupAccountCreated();

        expect(recorder.reports[0]).toMatchObject({ event: 'step_completed', flushImmediately: true });
    });

    it('sends the plan once the account exists', () => {
        startSignupTracking(APPS.PROTONCALENDAR);
        trackSignupRecoveryLoaded('mail2022');

        expect(recorder.reports[0].dimensions).toMatchObject({
            product: 'calendar',
            plan: 'mail2022',
            step: 'recovery',
        });
    });

    it('finishes the flow after the display name and flushes the batch', () => {
        trackSignupDisplayNameCompleted('free');

        expect(recorder.reports.map(({ event }) => event)).toEqual(['step_completed', 'flow_finished']);
        expect(recorder.reports[1].flushImmediately).toBe(true);
        expect(recorder.reports[1].values).toHaveProperty('activeMs');
    });
});
