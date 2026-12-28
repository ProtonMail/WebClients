import { useRef } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import StandardLoadErrorPage from '@proton/components/containers/app/StandardLoadErrorPage';
import Alert3ds from '@proton/components/containers/payments/Alert3ds';
import { ProtonPlanCustomizer } from '@proton/components/containers/payments/planCustomizer/ProtonPlanCustomizer';
import { getHasPlanCustomizer } from '@proton/components/containers/payments/planCustomizer/helpers';
import useLoading from '@proton/hooks/useLoading';
import { IcArrowLeft } from '@proton/icons/icons/IcArrowLeft';
import { IcShield } from '@proton/icons/icons/IcShield';
import { usePaymentFacade } from '@proton/payments-ui/client-extensions/usePaymentFacade';
import PaymentWrapper from '@proton/payments-ui/containers/payments/PaymentWrapper';
import { useBillingAddress } from '@proton/payments-ui/ui/billing-address/hooks/useBillingAddress';
import { PayButton } from '@proton/payments-ui/ui/components/PayButton';
import { usePaymentOptimistic } from '@proton/payments-ui/ui/context/PaymentContextOptimistic';
import { getBillingAddressFromPaymentStatus } from '@proton/payments/core/billing-address/billing-address-from-payments-status';
import { ADDON_PREFIXES, PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type { PaymentProcessorHook } from '@proton/payments/core/payment-processors/interface';
import { tracePaymentError } from '@proton/payments/sentry/capture';
import { APPS } from '@proton/shared/lib/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import { getIsB2BAudienceFromPlan, getPlanFromPlanIDs } from '@proton/shared/lib/payments/plan/helpers';
import noop from '@proton/utils/noop';

import { usePaypalFirstSort } from '../../../../signup/usePaypalFirstSort';
import Terms from '../../../components/Terms';
import { useSignup } from '../../../context/SignupContext';
import { SignupAside } from '../../../shared/layout/SignupAside';
import { SignupFooter } from '../../../shared/layout/SignupFooter';
import { SignupHeader } from '../../../shared/layout/SignupHeader';
import { SignupMain } from '../../../shared/layout/SignupMain';
import { SignupWrapper } from '../../../shared/layout/SignupWrapper';
import DriveLayout from '../components/DriveLayout';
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
        onChargeable: async (operations, data) => {
            signup.submitPaymentData(options, data);
            // Keeps Pay disabled until the signup is done: the processor doesn't wait for onChargeable
            return withSigningUp(onPaymentTokenProcessed());
        },
        paymentStatus: payments.paymentStatus,
        flow: 'signup',
        product: APPS.PROTONDRIVE,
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
                    component: 'drive-ctx-payment-step',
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

    const planName = payments.selectedPlan.getPlanName();
    const isB2BPlan = getIsB2BAudienceFromPlan(planName);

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
                            audience={isB2BPlan ? Audience.B2B : Audience.B2C}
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
                    vatNumber={billingAddressHook.vatNumber}
                />

                <PayButton
                    size="large"
                    color="norm"
                    fullWidth
                    pill
                    taxCountry={billingAddressHook.taxCountry}
                    vatNumber={billingAddressHook.vatNumber}
                    paymentFacade={paymentFacade}
                    loading={submitting}
                    data-testid="pay"
                    className="py-4 text-semibold"
                    paypalClassName=""
                    product={APPS.PROTONDRIVE}
                    telemetryContext={payments.telemetryContext}
                    suffix={
                        <div className="text-center mt-8">
                            <span className="color-success">
                                <IcShield className="align-text-bottom mr-1" />
                                <span>{c('Info').t`30-day money-back guarantee`}</span>
                            </span>
                        </div>
                    }
                >
                    {c('Action').t`Confirm purchase`}
                </PayButton>
                {showAlert3ds && <Alert3ds />}
            </form>
        </>
    );

    return (
        <DriveLayout>
            <SignupHeader app={APPS.PROTONDRIVE} />

            <SignupWrapper minHeight="calc(100vh - 4.25rem - 3.75rem)">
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
                    <h1 className="font-arizona text-semibold text-8xl mb-4">
                        {c('Signup').t`Confirm payment, access your Drive`}
                    </h1>
                    {paymentsForm}

                    <Terms className="mt-4" />
                </SignupMain>
                <SignupAside>
                    <PricingCard step="payment" />
                </SignupAside>
            </SignupWrapper>
            <SignupFooter app={APPS.PROTONDRIVE} />
        </DriveLayout>
    );
};

export default PaymentStep;
