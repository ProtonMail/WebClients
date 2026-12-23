import { useRef } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import StandardLoadErrorPage from '@proton/components/containers/app/StandardLoadErrorPage';
import Alert3ds from '@proton/components/containers/payments/Alert3ds';
import { ProtonPlanCustomizer } from '@proton/components/containers/payments/planCustomizer/ProtonPlanCustomizer';
import { getHasPlanCustomizer } from '@proton/components/containers/payments/planCustomizer/helpers';
import useLoading from '@proton/hooks/useLoading';
import { IcArrowLeft } from '@proton/icons/icons/IcArrowLeft';
import { usePaymentFacade } from '@proton/payments-ui/client-extensions/usePaymentFacade';
import PaymentWrapper from '@proton/payments-ui/containers/payments/PaymentWrapper';
import { useBillingAddress } from '@proton/payments-ui/ui/billing-address/hooks/useBillingAddress';
import { PayButton } from '@proton/payments-ui/ui/components/PayButton';
import { usePaymentOptimistic } from '@proton/payments-ui/ui/context/PaymentContextOptimistic';
import { getBillingAddressFromPaymentStatus } from '@proton/payments/core/billing-address/billing-address-from-payments-status';
import { ADDON_PREFIXES, PAYMENT_METHOD_TYPES, PLANS } from '@proton/payments/core/constants';
import type { PaymentProcessorHook } from '@proton/payments/core/payment-processors/interface';
import { tracePaymentError } from '@proton/payments/sentry/capture';
import { APPS } from '@proton/shared/lib/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import { getPlanFromPlanIDs } from '@proton/shared/lib/payments/plan/helpers';
import noop from '@proton/utils/noop';

import { usePaypalFirstSort } from '../../../../signup/usePaypalFirstSort';
import { useSignup } from '../../../context/SignupContext';
import { SignupAside } from '../../../shared/layout/SignupAside';
import { SignupFooter } from '../../../shared/layout/SignupFooter';
import { SignupHeader } from '../../../shared/layout/SignupHeader';
import { SignupMain } from '../../../shared/layout/SignupMain';
import { SignupWrapper } from '../../../shared/layout/SignupWrapper';
import MeetB2CPlanLayout from '../components/MeetB2CPlanLayout';
import { PricingCard } from '../components/PricingCard/PricingCard';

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

    const { options } = payments;

    const sortNewMethods = usePaypalFirstSort();
    const paymentFacade = usePaymentFacade({
        sortNewMethods,
        checkResult: options.checkResult,
        amount: options.checkResult.AmountDue,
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
        product: APPS.PROTONMEET,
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
                    component: 'meet-b2c-plan-ctx-payment-step',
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
                <h1 className="font-arizona lh120 text-5xl lg:text-7xl text-semibold mb-2">
                    {c('Signup').t`Confirm payment`}
                </h1>

                {(() => {
                    const planIDs = payments.options.planIDs;

                    if (!getHasPlanCustomizer(planIDs)) {
                        return null;
                    }
                    return (
                        <ProtonPlanCustomizer
                            separator
                            mode="signup"
                            currency={payments.options.currency}
                            cycle={payments.options.cycle}
                            plansMap={payments.plansMap}
                            selectedPlanIDs={planIDs}
                            onChangePlanIDs={(planIDs) => payments.selectPlanIDs(planIDs)}
                            audience={payments.selectedPlan.name === PLANS.MEET_BUSINESS ? Audience.B2B : Audience.B2C}
                            addonFlags={{
                                [ADDON_PREFIXES.SCRIBE]: true,
                                // This flow offers scribe only
                                [ADDON_PREFIXES.LUMO]: false,
                                [ADDON_PREFIXES.MEET]: false,
                            }}
                            showUsersTooltip
                            multiSubscriptionContext={payments.multiSubscriptionContext}
                            telemetryContext={payments.telemetryContext}
                        />
                    );
                })()}

                <PaymentWrapper
                    {...paymentFacade}
                    noMaxWidth
                    hideFirstLabel
                    taxCountry={billingAddressHook.taxCountry}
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
                    product={APPS.PROTONMEET}
                    telemetryContext={payments.telemetryContext}
                >
                    {c('Action').t`Confirm purchase`}
                </PayButton>
                {showAlert3ds && <Alert3ds />}
            </form>
        </>
    );

    return (
        <MeetB2CPlanLayout>
            <SignupHeader />

            <SignupWrapper minHeight="calc(100vh - 4.25rem - 3.85rem)">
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
            </SignupWrapper>
            <SignupFooter />
        </MeetB2CPlanLayout>
    );
};

export default PaymentStep;
