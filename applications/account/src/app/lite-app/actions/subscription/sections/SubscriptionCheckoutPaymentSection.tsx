import { type FormEvent, useEffect } from 'react';

import { c } from 'ttag';

import { useAppName } from '@proton/account/appName';
import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { useNotifications } from '@proton/app-context/useNotifications';
import { getPaymentMethodRequired } from '@proton/components/containers/payments/subscription/helpers/getPaymentMethodRequired';
import useLoading from '@proton/hooks/useLoading';
import { IcLock } from '@proton/icons/icons/IcLock';
import { GuardBanner } from '@proton/payments-hooks/ui/components/GuardBanner';
import { usePayments } from '@proton/payments-hooks/ui/context/paymentsContext';
import type { usePaymentFacade } from '@proton/payments-ui/client-extensions/usePaymentFacade';
import { SubscriptionConfirmButton } from '@proton/payments-ui/containers/payments/subscription/confirm-button/SubscriptionConfirmButton';
import { useBillingAddress } from '@proton/payments-ui/ui/billing-address/hooks/useBillingAddress';
import { getCheckoutRenewNoticeTextFromCheckResult } from '@proton/payments-ui/ui/components/RenewalNotice';
import { DisplayablePaymentError } from '@proton/payments/core/errors';
import type { PaymentMethodType } from '@proton/payments/core/interface';
import type { PaymentProcessorHook } from '@proton/payments/core/payment-processors/interface';
import { hasPlanIDs } from '@proton/payments/core/planIDs';
import { getCodes } from '@proton/payments/core/subscription/helpers';
import { isSubscriptionCheckForbiddenWithReason } from '@proton/payments/core/subscription/purchase-eligibility';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { tracePaymentError } from '@proton/payments/sentry/capture';
import { checkoutTelemetry } from '@proton/payments/telemetry/telemetry';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import { SubscriptionMode } from '@proton/shared/lib/payments/subscription/constants';

import { useChangedSubscription } from '../useChangedSubscription';
import PaymentMethodForm from './payment-section/PaymentMethodForm';
import PaymentMethodSelector from './payment-section/PaymentMethodSelector';

interface Props {
    paymentFacade: ReturnType<typeof usePaymentFacade>;
    subscribing: boolean;
    onClose: () => void;
    renderVisionaryDowngradeWarningText: boolean;
}

const SubscriptionCheckoutPaymentSection = ({
    paymentFacade,
    subscribing,
    onClose,
    renderVisionaryDowngradeWarningText,
}: Props) => {
    const { APP_NAME } = useConfig();
    const appName = useAppName();
    const [loading, withLoading] = useLoading();
    const [user] = useUser();
    const {
        subscription,
        checkoutUi,
        billingAddress,
        selectFullBillingAddress,
        plansMap,
        checkResult,
        telemetryContext,
        loading: paymentsLoading,
        setVatNumber,
        coupon,
        couponConfig,
        multiSubscriptionContext,
    } = usePayments();
    const changedSubscription = useChangedSubscription();
    const guardErrors = checkResult.GuardResult ?? [];
    const { planIDs, cycle, planName, currency } = checkoutUi;
    const { amount, selectedMethodValue, methods } = paymentFacade;
    const { selectMethod, savedMethods } = methods;

    const billingAddressHook = useBillingAddress({
        onBillingAddressChange: selectFullBillingAddress,
        initialBillingAddress: billingAddress,
        paymentFacade,
        telemetryContext,
        selectedPlanName: planName,
        onVatUpdated: (vatNumber) => setVatNumber(vatNumber ?? ''),
    });

    const { createNotification } = useNotifications();

    useEffect(() => {
        if (paymentsLoading) {
            return;
        }
        const selectedMethod = methods.allMethods.find((otherMethod) => otherMethod.value === selectedMethodValue);
        const firstMethod = methods.allMethods[0];
        if (!selectedMethod && firstMethod) {
            methods.selectMethod(firstMethod.value);
        }
    }, [paymentsLoading, methods.allMethods.length]);

    if (!subscription) {
        return null;
    }

    const isTrial = checkResult?.SubscriptionMode === SubscriptionMode.Trial;
    const paymentMethodRequired = getPaymentMethodRequired({
        amount,
        startTrial: isTrial,
        changedSubscription,
        savedPaymentMethods: savedMethods,
    });
    const isPaidPlanSelected = hasPlanIDs(planIDs);
    const isFreePlanSelected = !isPaidPlanSelected;
    const isFreeUserWithFreePlanSelected = user.isFree && isFreePlanSelected;
    const paymentForbiddenReason = isSubscriptionCheckForbiddenWithReason(multiSubscriptionContext, {
        planIDs,
        cycle,
    });
    const hasPaymentMethod = !!methods.savedMethods?.length;
    const displayRenewNotice = isPaidPlanSelected && !paymentForbiddenReason.forbidden;

    const handleSubmit = async (processor?: PaymentProcessorHook) => {
        if (!processor) {
            return;
        }

        try {
            paymentFacade.paymentContext.setSubscriptionData({
                Plans: planIDs,
                Codes: getCodes({ gift: checkResult.Gift ? coupon : '', coupon: checkResult.Coupon?.Code }),
                Cycle: cycle,
                product: appName,
                taxBillingAddress: billingAddress,
                StartTrial: isTrial,
                vatNumber: billingAddressHook.vatNumber?.vatNumber,
            });
            await processor.processPaymentToken();
        } catch (e) {
            let tokenDidntHaveEmail = false;
            if (e instanceof DisplayablePaymentError) {
                createNotification({ text: e.message, type: 'error' });
                tokenDidntHaveEmail = true;
            }

            tracePaymentError(e, {
                component: 'account-lite-subscription-checkout-payment-section',
                subscription,
                extra: {
                    app: appName,
                    step: SUBSCRIPTION_STEPS.CHECKOUT,
                    cycle: cycle,
                    currency: currency,
                    amount,
                    coupon: checkResult.Coupon?.Code,
                    planIDs,
                    audience: Audience.B2B,
                    processorType: paymentFacade.selectedProcessor?.meta.type,
                    paymentMethod: paymentFacade.selectedMethodType,
                    paymentMethodValue: paymentFacade.selectedMethodValue,
                    tokenDidntHaveEmail,
                },
            });
        }
    };

    const onSubmit = (e?: FormEvent) => {
        e?.preventDefault();

        if (paymentForbiddenReason.forbidden) {
            onClose();
            return;
        }

        if (paymentsLoading) {
            return;
        }

        void withLoading(handleSubmit(paymentFacade.selectedProcessor));
    };

    const handlePaymentMethodChange = (value: PaymentMethodType) => {
        const newAvailablePaymentMethod = selectMethod(value);
        if (newAvailablePaymentMethod && checkResult && user) {
            checkoutTelemetry.reportSubscriptionEstimationChange({
                action: 'payment_method_changed',
                subscription: subscription,
                userCurrency: user.Currency,
                selectedPlanIDs: checkResult.requestData.Plans,
                selectedCurrency: checkResult.Currency,
                selectedCycle: checkResult.Cycle,
                selectedCoupon: checkResult.Coupon?.Code,
                selectedOffer: checkResult.OfferName,
                paymentMethodValue: newAvailablePaymentMethod.value,
                paymentMethodType: newAvailablePaymentMethod.type,
                context: telemetryContext,
                build: APP_NAME,
                product: appName,
                isTrial: false, // lite subscription checkout has no trial intention
            });
        }
    };

    return (
        <>
            <form onSubmit={onSubmit}>
                <h2 className="text-2xl text-bold mt-8 mb-2">{c('Label').t`Payment details`}</h2>
                <p className="flex gap-1 color-weak m-0 items-center">
                    <IcLock />
                    <span>{c('Info').t`Your payment details are encrypted and secure`}</span>
                </p>
                {paymentMethodRequired && (
                    <PaymentMethodSelector
                        selectedMethodValue={selectedMethodValue}
                        methods={methods}
                        onPaymentMethodChange={(paymentMethod: PaymentMethodType) =>
                            handlePaymentMethodChange(paymentMethod)
                        }
                        disablePaymentMethodChange={
                            paymentFacade.processingPayment ||
                            !!paymentFacade.selectedProcessor?.userInitiatedProcessing
                        }
                    />
                )}
                <PaymentMethodForm
                    paymentFacade={paymentFacade}
                    paymentMethodRequired={paymentMethodRequired}
                    changedSubscription={changedSubscription}
                    vatNumber={billingAddressHook.vatNumber}
                    taxCountry={billingAddressHook.taxCountry}
                >
                    <GuardBanner
                        errors={guardErrors}
                        telemetry={{ checkResult, subscriptions: subscription }}
                        className="mb-4"
                    />
                    <SubscriptionConfirmButton
                        onDone={onClose}
                        currency={currency}
                        app={appName}
                        withLoading={withLoading}
                        loading={loading || subscribing || paymentFacade.bitcoinChargebee.bitcoinLoading}
                        checkResult={checkResult}
                        className="w-full"
                        disabled={isFreeUserWithFreePlanSelected || guardErrors.length > 0}
                        paymentForbiddenReason={paymentForbiddenReason}
                        subscription={subscription}
                        hasPaymentMethod={hasPaymentMethod}
                        taxCountry={billingAddressHook.taxCountry}
                        vatNumber={billingAddressHook.vatNumber}
                        paymentFacade={paymentFacade}
                        couponConfig={couponConfig}
                        showVisionaryWarning={renderVisionaryDowngradeWarningText}
                        onSubmit={onSubmit}
                    />
                </PaymentMethodForm>
                {displayRenewNotice && (
                    <p className="color-weak text-sm" data-testid="checkout:renew-notice">
                        {getCheckoutRenewNoticeTextFromCheckResult({
                            checkResult,
                            plansMap,
                            planIDs,
                            subscription: changedSubscription,
                            app: appName as APP_NAMES,
                        })}
                    </p>
                )}
            </form>
        </>
    );
};

export default SubscriptionCheckoutPaymentSection;
