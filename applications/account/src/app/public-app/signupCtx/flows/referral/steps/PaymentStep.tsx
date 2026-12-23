import { useRef } from 'react';

import { c } from 'ttag';

import { useReferralInfo } from '@proton/account/referralInfo/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import StandardLoadErrorPage from '@proton/components/containers/app/StandardLoadErrorPage';
import Alert3ds from '@proton/components/containers/payments/Alert3ds';
import useLoading from '@proton/hooks/useLoading';
import { IcArrowLeft } from '@proton/icons/icons/IcArrowLeft';
import { usePaymentFacade } from '@proton/payments-ui/client-extensions/usePaymentFacade';
import PaymentWrapper from '@proton/payments-ui/containers/payments/PaymentWrapper';
import { useBillingAddress } from '@proton/payments-ui/ui/billing-address/hooks/useBillingAddress';
import { PayButton } from '@proton/payments-ui/ui/components/PayButton';
import { usePaymentOptimistic } from '@proton/payments-ui/ui/context/PaymentContextOptimistic';
import { getBillingAddressFromPaymentStatus } from '@proton/payments/core/billing-address/billing-address-from-payments-status';
import { PAYMENT_METHOD_TYPES, TRIAL_DURATION_DAYS } from '@proton/payments/core/constants';
import type { PaymentProcessorHook } from '@proton/payments/core/payment-processors/interface';
import { tracePaymentError } from '@proton/payments/sentry/capture';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { getPlanFromPlanIDs } from '@proton/shared/lib/payments/plan/helpers';
import noop from '@proton/utils/noop';

import { usePaypalFirstSort } from '../../../../signup/usePaypalFirstSort';
import { useSignup } from '../../../context/SignupContext';
import { SignupAside } from '../../../shared/layout/SignupAside';
import { SignupHeader } from '../../../shared/layout/SignupHeader';
import { SignupMain } from '../../../shared/layout/SignupMain';
import { Footer } from '../components/Layout/Footer';
import { Wrapper } from '../components/Layout/Wrapper';
import { PricingCard } from '../components/PricingCard/PricingCard';
import ReferralLayout from '../components/ReferralLayout';
import { useIsVPNPlanWithoutTrialVariant } from '../helpers/useIsVPNPlanWithoutTrialVariant';
import { useShouldStartTrial } from '../helpers/useShouldStartTrial';

interface Props {
    onPaymentTokenProcessed: () => Promise<void>;
    onBack: () => void;
}

/**
 * This contains alot of payments boilerplate that should/will be removed
 */
const PaymentStep = ({ onPaymentTokenProcessed, onBack }: Props) => {
    const signup = useSignup();
    const payments = usePaymentOptimistic();
    const formRef = useRef<HTMLFormElement>(null);

    const [processing, withSubmitting] = useLoading();
    const [signingUp, withSigningUp] = useLoading();
    const submitting = processing || signingUp;

    const [referralInfo] = useReferralInfo();

    const { options } = payments;

    const isVPNPlanWithoutTrial = useIsVPNPlanWithoutTrialVariant(payments.selectedPlan.name);
    const startTrial = useShouldStartTrial(payments.selectedPlan.name);

    const sortNewMethods = usePaypalFirstSort();
    const paymentFacade = usePaymentFacade({
        sortNewMethods,
        // since we are not charging anything when starting a trial and we just want to validate the credit card, we set the amount to 0.
        // Chargebee might still create an authorization transaction typically 0.01$ or 0.5$ which will be immediately
        // refunded.
        // If the plan has no trial, we charge the full amount.
        amount: startTrial ? 0 : payments.checkResult.AmountDue,
        isTrial: startTrial,

        currency: options.currency,
        selectedPlanName: getPlanFromPlanIDs(payments.plansMap, options.planIDs)?.Name,
        billingAddress: options.billingAddress,
        onChargeable: async (_, data) => {
            signup.submitPaymentData(options, data);
            // Keeps Pay disabled until the signup is done: the processor doesn't wait for onChargeable
            return withSigningUp(onPaymentTokenProcessed());
        },
        paymentStatus: payments.paymentStatus,
        flow: 'signup',
        product: signup.app,
        telemetryContext: payments.telemetryContext,
    });

    const validatePayment = () => {
        if (submitting || !payments.initializationStatus.pricingInitialized || payments.loadingPaymentDetails) {
            return false;
        }
        return true;
    };

    const billingAddressHook = useBillingAddress({
        onBillingAddressChange: payments.selectFullBillingAddress,
        initialBillingAddress: payments.paymentStatus
            ? getBillingAddressFromPaymentStatus(payments.paymentStatus, { shouldRestoreZipCode: true })
            : undefined,
        paymentFacade,
        telemetryContext: payments.telemetryContext,
        selectedPlanName: payments.selectedPlan.getPlanName(),
        onVatChange: payments.setVatNumber,
        disableVat: true,
    });

    const { error: loadError } = payments.initializationStatus;
    if (loadError) {
        return <StandardLoadErrorPage errorMessage={loadError instanceof Error ? loadError.message : undefined} />;
    }

    const process = (processor: PaymentProcessorHook | undefined) => {
        if (!validatePayment()) {
            return;
        }

        async function run() {
            if (!processor) {
                return;
            }
            try {
                await processor.processPaymentToken();
            } catch (error) {
                tracePaymentError(error, {
                    component: 'referral-ctx-payment-step',
                    subscription: null,
                    extra: {
                        currency: payments.options.currency,
                        amount: payments.checkResult.AmountDue,
                        processorType: processor.meta.type,
                        paymentMethod: paymentFacade.selectedMethodType,
                        paymentMethodValue: paymentFacade.selectedMethodValue,
                        cycle: payments.options.cycle,
                        plan: payments.selectedPlan,
                        planName: payments.selectedPlan.getPlanName(),
                    },
                });
            }
        }

        withSubmitting(run()).catch(noop);
    };

    const handleProcess = () => {
        return process(paymentFacade.selectedProcessor);
    };

    const selectedMethodCard = paymentFacade.selectedMethodType === PAYMENT_METHOD_TYPES.CHARGEBEE_CARD;

    const showAlert3ds = selectedMethodCard;

    const headline = isVPNPlanWithoutTrial
        ? c('Signup').t`Sign up and get ${referralInfo.uiData.refereeRewardAmount} in credits`
        : c('Signup').t`Try ${BRAND_NAME} for ${TRIAL_DURATION_DAYS} days free`;

    const description = isVPNPlanWithoutTrial
        ? undefined
        : c('Signup').t`And get ${referralInfo.uiData.refereeRewardAmount} in credits, if you subscribe.`;

    const paymentsForm = (
        <>
            <form
                ref={formRef}
                name="payment-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    handleProcess();
                }}
                method="post"
                className="w-full"
            >
                <h1 className="font-arizona text-semibold text-8xl lh120 mb-2">{headline}</h1>

                {description && (
                    <div className="mt-0 mb-6">
                        {signup.loading?.init ? (
                            <SkeletonLoader width="70%" height="1.4rem" />
                        ) : (
                            <p className="m-0 text-lg">{description}</p>
                        )}
                    </div>
                )}

                <PaymentWrapper
                    {...paymentFacade}
                    noMaxWidth
                    hideFirstLabel
                    taxCountry={billingAddressHook.taxCountry}
                    startTrial={startTrial}
                />

                <PayButton
                    size="large"
                    color="norm"
                    fullWidth
                    pill
                    taxCountry={billingAddressHook.taxCountry}
                    paymentFacade={paymentFacade}
                    loading={submitting}
                    data-testid="pay"
                    className="py-4 text-semibold"
                    paypalClassName=""
                    product={signup.app}
                    telemetryContext={payments.telemetryContext}
                    suffix={
                        startTrial && (
                            <div className="text-center mt-4">
                                <span className="color-success text-semibold">
                                    <span>{c('Info').t`Zero charge today`}</span>
                                </span>
                            </div>
                        )
                    }
                >
                    {startTrial ? c('Action').t`Start free trial` : c('Action').t`Confirm purchase`}
                </PayButton>
                {showAlert3ds && <Alert3ds />}
            </form>
        </>
    );

    return (
        <ReferralLayout>
            <SignupHeader />

            <Wrapper marginTop="5vh">
                <SignupMain>
                    <Button
                        onClick={onBack}
                        shape="ghost"
                        size="small"
                        className="inline-flex gap-1 items-center self-start ml-custom"
                        style={{ '--ml-custom': 'calc(var(--padding-inline) * -1)' }}
                        data-testid="back-button"
                    >
                        <IcArrowLeft className="shrink-0" />
                        {c('Action').t`Go back`}
                    </Button>

                    {paymentsForm}
                </SignupMain>
                <SignupAside>
                    <PricingCard step="payment" />
                </SignupAside>
            </Wrapper>
            <Footer />
        </ReferralLayout>
    );
};

export default PaymentStep;
