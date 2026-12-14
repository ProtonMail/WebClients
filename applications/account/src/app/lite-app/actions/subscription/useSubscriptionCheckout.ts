import { c } from 'ttag';

import { useAppName } from '@proton/account/appName';
import { useUser } from '@proton/account/user/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { useGetCalendars } from '@proton/calendar/calendars/hooks';
import { getShouldCalendarPreventSubscripitionChange } from '@proton/calendar/plans';
import { useModalTwoPromise } from '@proton/components/components/modalTwo/useModalTwo';
import { changeDefaultPaymentMethodBeforePayment } from '@proton/components/containers/payments/DefaultPaymentMethodMessage';
import { useCancelSubscriptionFlow } from '@proton/components/containers/payments/subscription/cancelSubscription/useCancelSubscriptionFlow';
import useEventManager from '@proton/components/hooks/useEventManager';
import useLoading from '@proton/hooks/useLoading';
import type { Operations, OperationsSubscriptionData } from '@proton/payments-hooks/react-extensions/usePaymentFacade';
import { usePayments } from '@proton/payments-hooks/ui/context/paymentsContext';
import { usePaymentPollers } from '@proton/payments-hooks/ui/hooks/usePaymentPollers';
import { sortMethodsBasedOnDevice } from '@proton/payments-ui/client-extensions/useMethods';
import { usePaymentFacade } from '@proton/payments-ui/client-extensions/usePaymentFacade';
import { useAvailableCurrenciesForPlan } from '@proton/payments-ui/containers/payments/subscription/modal-components/SubscriptionCheckout';
import { ProrationMode } from '@proton/payments/core/api/api';
import type { PaymentMethodType } from '@proton/payments/core/interface';
import type { PaymentProcessorType } from '@proton/payments/core/payment-processors/interface';
import { hasPlanIDs } from '@proton/payments/core/planIDs';
import { getAppliedOffer, getCodes } from '@proton/payments/core/subscription/helpers';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { isLifetimePlanSelected } from '@proton/shared/lib/payments/plan/helpers';
import { SubscriptionMode } from '@proton/shared/lib/payments/subscription/constants';
import noop from '@proton/utils/noop';

type SubscriptionContext = {
    operationsSubscriptionData: OperationsSubscriptionData;
    paymentProcessorType: PaymentProcessorType;
    paymentMethodValue: PaymentMethodType;
};

interface Props {
    onStepChange: (step: SUBSCRIPTION_STEPS) => void;
    onSubscribed: () => void;
    onUnsubscribed: () => void;
}

const useSubscriptionCheckout = ({ onStepChange, onSubscribed, onUnsubscribed }: Props) => {
    const appName = useAppName();
    const [user] = useUser();
    const getCalendars = useGetCalendars();

    const {
        checkoutUi,
        checkResult,
        paymentStatus,
        billingAddress,
        vatNumber,
        subscription,
        loading,
        plansMap,
        plans,
        telemetryContext,
        coupon,
        reRunPaymentChecks,
        multiSubscriptionContext,
    } = usePayments();
    const { planName, planIDs, cycle, currency } = checkoutUi;
    const [subscribing, withSubscribing] = useLoading();
    const api = useApi();
    const { createSubscriptionPoller } = usePaymentPollers();
    const app = useAppName();
    const { createNotification } = useNotifications();
    const { cancelSubscriptionModals, cancelSubscription } = useCancelSubscriptionFlow({ app });
    const [calendarDowngradeModal, showCalendarDowngradeModal] = useModalTwoPromise();
    const eventManager = useEventManager();

    const availableCurrencies = useAvailableCurrenciesForPlan(plansMap[planName], multiSubscriptionContext);

    const Offer = getAppliedOffer(checkResult);
    const Codes = getCodes({ gift: checkResult?.Gift ? coupon : '', coupon: checkResult?.Coupon?.Code });

    const handleSubscribe = async (
        operations: Operations,
        { operationsSubscriptionData, paymentMethodValue }: SubscriptionContext
    ) => {
        if (!hasPlanIDs(operationsSubscriptionData.Plans)) {
            const result = await cancelSubscription({ subscription });
            if (result?.status === 'kept') {
                return;
            }
            onUnsubscribed?.();
            return;
        }

        const shouldCalendarPreventSubscriptionChangePromise = getShouldCalendarPreventSubscripitionChange({
            user,
            api,
            getCalendars,
            newPlan: operationsSubscriptionData.Plans,
            plans,
            multiSubscriptionContext,
        });

        if (await shouldCalendarPreventSubscriptionChangePromise) {
            return showCalendarDowngradeModal();
        }

        try {
            const pollSubscription = createSubscriptionPoller();
            eventManager.stop();
            onStepChange(SUBSCRIPTION_STEPS.UPGRADE);
            try {
                await changeDefaultPaymentMethodBeforePayment(
                    api,
                    paymentMethodValue,
                    // eslint-disable-next-line @typescript-eslint/no-use-before-define
                    paymentFacade.methods.savedMethods ?? []
                );

                await operations.subscribe({
                    Codes,
                    Offer,
                    Plans: planIDs,
                    Cycle: cycle,
                    product: app,
                    taxBillingAddress: billingAddress,
                    StartTrial: checkResult?.SubscriptionMode === SubscriptionMode.Trial,

                    vatNumber: vatNumber,
                });
            } catch (error) {
                // eslint-disable-next-line @typescript-eslint/no-use-before-define
                paymentFacade.reset();

                throw error;
            }

            await pollSubscription().catch(noop);

            onSubscribed();
        } catch (error: any) {
            const { Code = 0 } = error.data || {};

            if (Code === API_CUSTOM_ERROR_CODES.PAYMENTS_SUBSCRIPTION_AMOUNT_MISMATCH) {
                // translator: this message pops in a notification, in case user is waiting really too long, or does the checkout in another tab, which makes this ones not valid/expiring
                createNotification({ text: c('Error').t`Checkout expired, please try again`, type: 'error' });
            }

            onStepChange(SUBSCRIPTION_STEPS.CHECKOUT);
            throw error;
        } finally {
            eventManager.start();
        }
    };

    const paymentFacade = usePaymentFacade({
        checkResult,
        amount: checkResult?.AmountDue || 0,
        currency,
        selectedPlanName: planName,
        billingAddress,
        paymentStatus,
        onChargeable: async (operations, { paymentProcessorType, source }) => {
            const context: SubscriptionContext = {
                operationsSubscriptionData: {
                    Plans: planIDs,
                    Cycle: cycle,
                    product: appName,
                    Codes,
                    Offer,
                    taxBillingAddress: billingAddress,
                    StartTrial: checkResult?.SubscriptionMode === SubscriptionMode.Trial,
                    vatNumber: vatNumber,
                },
                paymentProcessorType,
                paymentMethodValue: source,
            };

            return withSubscribing(handleSubscribe(operations, context)).catch(noop);
        },
        flow: 'subscription',
        product: appName,
        telemetryContext,
        user,
        subscription,
        planIDs: planIDs,
        coupon: checkResult?.Coupon?.Code,
        onBeforeSepaPayment: async () => {
            if (checkResult.requestData.ProrationMode === ProrationMode.Exact) {
                const currentAmountDue = checkResult.AmountDue;

                const newCheckResult = await reRunPaymentChecks();
                if (newCheckResult?.AmountDue !== currentAmountDue) {
                    createNotification({
                        text: c('Error').t`The amount due has changed. Please try again.`,
                        type: 'warning',
                        expiration: -1,
                    });
                    return false;
                }
            }

            return true;
        },
        sortNewMethods: sortMethodsBasedOnDevice,
    });

    const isLifetimeWithCredits = user.Credit > 0 && isLifetimePlanSelected(planIDs);

    const disableCurrencySelector = isLifetimeWithCredits || loading || availableCurrencies.length <= 1;

    return {
        paymentFacade,
        subscribing,
        cancelSubscriptionModals,
        shouldDisableCurrencySelection: disableCurrencySelector,
        availableCurrencies,
        calendarDowngradeModal,
    };
};

export default useSubscriptionCheckout;
