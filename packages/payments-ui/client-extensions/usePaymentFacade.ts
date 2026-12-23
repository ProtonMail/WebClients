import { useEffect, useState } from 'react';

import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import useAuthentication from '@proton/components/hooks/useAuthentication';
import useLoading from '@proton/hooks/useLoading';
import type { ThemeCode, ThemeLike } from '@proton/payments-hooks/client-extensions/helpers';
import { getThemeCode } from '@proton/payments-hooks/client-extensions/helpers';
import type { WalletModalHandles } from '@proton/payments-hooks/payment-processors/useChargebeeWallet';
import type { OnMethodChangedHandler } from '@proton/payments-hooks/react-extensions/useMethods';
import type { OnChargeable } from '@proton/payments-hooks/react-extensions/usePaymentFacade';
import { usePaymentFacade as useInnerPaymentFacade } from '@proton/payments-hooks/react-extensions/usePaymentFacade';
import type { BillingAddress } from '@proton/payments/core/billing-address/billing-address';
import { type ADDON_NAMES, PAYMENT_METHOD_TYPES, type PLANS } from '@proton/payments/core/constants';
import type {
    AvailablePaymentMethod,
    ChargebeeIframeEvents,
    ChargebeeIframeHandles,
    Currency,
    FreeSubscription,
    PaymentMethodFlow,
    PaymentMethodType,
    PaymentStatus,
    PlainPaymentMethodType,
    PlanIDs,
    SavedPaymentMethod,
} from '@proton/payments/core/interface';
import { type WalletMethodType, paymentMethodRegistry } from '@proton/payments/core/payment-methods/registry';
import type { Subscription, SubscriptionEstimation } from '@proton/payments/core/subscription/interface';
import { methodMatches } from '@proton/payments/core/type-guards';
import type { PaymentTelemetryContext } from '@proton/payments/telemetry/helpers';
import type { PaymentStage } from '@proton/payments/telemetry/shared-checkout-telemetry';
import { checkoutTelemetry } from '@proton/payments/telemetry/telemetry';
import type { ProductParam } from '@proton/shared/lib/apps/product';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { User } from '@proton/shared/lib/interfaces/User';
import { SubscriptionMode } from '@proton/shared/lib/payments/subscription/constants';

import { useCbIframe } from '../ui/components/ChargebeeIframe';
import { wrapMethods } from './useMethods';
import { usePaymentMethodFlags } from './usePaymentMethodFlags';
import {
    useApplePayDependencies,
    useChargebeeCardVerifyPayment,
    usePendingModalHandles,
} from './validators/validators';

type PaymentFacadeProps = {
    amount: number;
    currency: Currency;
    coupon?: string;
    /**
     * The flow parameter can modify the list of available payment methods and modify their behavior in certain cases.
     */
    flow: PaymentMethodFlow;
    /**
     * The main callback that will be called when the payment is ready to be charged
     * after the payment token is fetched and verified with 3DS or other confirmation from the user.
     */
    onChargeable: OnChargeable;
    /**
     * The callback that will be called when the payment method is changed by the user.
     */
    onMethodChanged?: OnMethodChangedHandler;
    paymentMethods?: SavedPaymentMethod[];
    paymentStatus?: PaymentStatus;
    /**
     * Optional override for the API object. Can be helpful for auth/unauth flows.
     */
    api?: Api;
    /**
     * The selected plan will impact the displayed payment methods.
     */
    selectedPlanName?: PLANS | ADDON_NAMES;
    checkResult?: SubscriptionEstimation;
    theme?: ThemeLike;
    billingAddress?: BillingAddress;
    user?: User;
    subscription?: Subscription | FreeSubscription;
    onBeforeSepaPayment?: () => Promise<boolean>;
    planIDs?: PlanIDs;
    /** Overrides trial detection for payment behavior. */
    isTrial?: boolean;
    /** The user's intention to start a trial, for telemetry only. Defaults to isTrial, then false. */
    isTrialIntended?: boolean;
    product: ProductParam;
    telemetryContext: PaymentTelemetryContext;
    sortNewMethods?: (methods: AvailablePaymentMethod[]) => AvailablePaymentMethod[];
};

const getMethodTypeToInitialize = (value: PaymentMethodType | undefined) => {
    if (!methodMatches(value, Object.values(PAYMENT_METHOD_TYPES))) {
        return;
    }

    const row = paymentMethodRegistry[value];
    switch (row.kind) {
        case 'paypal':
        case 'ideal':
        case 'wallet':
            return row.type;
        case 'card':
        case 'sepa':
        case 'bitcoin':
        case 'cash':
        case 'token':
            return;
        default:
            return row satisfies never;
    }
};

/**
 * Entry point for the payment logic for the monorepo clients. It's a wrapper around the
 * react-specific facade. The main purpose of this wrapper is to provide the default
 * implementation for the client-specific logic. It includes the implementation of the
 * token verification that depends on the view, as it requires user action. It also includes
 * pre-fetching of the payment tokens for PayPal and PayPal Credit. In addition, the payment
 * methods objects are enriched with the icons and texts.
 */
export const usePaymentFacade = ({
    amount,
    currency,
    onChargeable,
    coupon,
    flow,
    onMethodChanged,
    paymentMethods,
    paymentStatus,
    api: apiOverride,
    selectedPlanName,
    checkResult,
    theme,
    billingAddress,
    user,
    subscription,
    onBeforeSepaPayment,
    planIDs,
    isTrial: isTrialOverride,
    isTrialIntended: isTrialIntendedOverride,
    product,
    telemetryContext,
    sortNewMethods,
}: PaymentFacadeProps) => {
    const { APP_NAME } = useConfig();

    const paymentMethodFlags = usePaymentMethodFlags();

    const defaultApi = useApi();
    const api = apiOverride ?? defaultApi;

    const themeCode: ThemeCode = getThemeCode(theme);

    const { UID } = useAuthentication();
    const isAuthenticated = !!UID;

    const iframeHandles = useCbIframe();
    const chargebeeHandles: ChargebeeIframeHandles = iframeHandles.handles;
    const chargebeeEvents: ChargebeeIframeEvents = iframeHandles.events;

    // Drives payment behavior: whether the actual transaction is a trial, per the estimation.
    const isTrial = isTrialOverride ?? checkResult?.SubscriptionMode === SubscriptionMode.Trial;
    // For telemetry: the user's intention to start a trial, not a lagging indicator derived from the estimation.
    const isTrialIntended = isTrialIntendedOverride ?? isTrialOverride ?? false;

    const verifyPaymentChargebeeCard = useChargebeeCardVerifyPayment(api, {
        checkResult,
        user,
        subscription,
        product,
        telemetryContext,
    });

    const reportPaymentEvent = (
        stage: PaymentStage,
        paymentMethodType: PlainPaymentMethodType,
        paymentMethodValueParam?: PaymentMethodType
    ) => {
        if (checkResult) {
            checkoutTelemetry.reportPayment({
                stage,
                userCurrency: user?.Currency,
                subscription,
                amount: checkResult.AmountDue,
                paymentMethodType,
                paymentMethodValue: paymentMethodValueParam ?? paymentMethodType,
                selectedCurrency: checkResult.Currency,
                selectedPlanIDs: checkResult.requestData.Plans,
                selectedCycle: checkResult.Cycle,
                selectedCoupon: checkResult.Coupon?.Code,
                selectedOffer: checkResult.OfferName,
                build: APP_NAME,
                product,
                context: telemetryContext,
                isTrial: isTrialIntended,
            });
        }
    };

    const paymentEventReportersFor = (paymentMethodType: PlainPaymentMethodType) => ({
        onPaymentFailure: () => reportPaymentEvent('payment_declined', paymentMethodType),
        onVerificationCancelled: () => reportPaymentEvent('verification_rejected_by_user', paymentMethodType),
        onVerificationSuccess: () => reportPaymentEvent('verification_success', paymentMethodType),
    });

    const chargebeePaypalModalHandles = usePendingModalHandles(
        PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL,
        paymentEventReportersFor(PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL),
        { showErrorBeforeClick: false }
    );

    const chargebeeIdealModalHandles = usePendingModalHandles(
        PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL,
        paymentEventReportersFor(PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL),
        { showErrorBeforeClick: false }
    );

    const [applePayAttempt, setApplePayAttempt] = useState(0);
    const { canUseApplePay, applePayModalHandles } = useApplePayDependencies(chargebeeHandles, {
        ...paymentEventReportersFor(PAYMENT_METHOD_TYPES.APPLE_PAY),
        onPendingModalClosed: () => setApplePayAttempt((attempt) => attempt + 1),
    });

    const walletModalHandles = {
        [PAYMENT_METHOD_TYPES.APPLE_PAY]: applePayModalHandles,
        [PAYMENT_METHOD_TYPES.GOOGLE_PAY]: usePendingModalHandles(
            PAYMENT_METHOD_TYPES.GOOGLE_PAY,
            paymentEventReportersFor(PAYMENT_METHOD_TYPES.GOOGLE_PAY),
            { showErrorBeforeClick: true }
        ),
    } satisfies Record<WalletMethodType, WalletModalHandles>;

    const [processingPayment, withProcessingPayment] = useLoading();
    const hook = useInnerPaymentFacade(
        {
            amount,
            currency,
            coupon,
            flow,
            onMethodChanged,
            paymentMethods,
            paymentStatus,
            selectedPlanName,
            billingAddress,
            onChargeable: (operations, data) => {
                const processPayment = async () => {
                    try {
                        return await onChargeable(operations, data);
                    } catch (error) {
                        hook.reset();
                        throw error;
                    }
                };

                const promise = processPayment();
                void withProcessingPayment(promise);
                return promise;
            },
            user,
            subscription,
            onBeforeSepaPayment,
            planIDs,
            isTrial,
            canUseApplePay,
            paymentMethodFlags,
            telemetryContext,
            onDeclined: ({ selectedMethodType, selectedMethodValue }) =>
                reportPaymentEvent('payment_declined', selectedMethodType, selectedMethodValue),
            onValidationFailed: ({ selectedMethodType, selectedMethodValue }) =>
                reportPaymentEvent('attempt_declined_invalid_data', selectedMethodType, selectedMethodValue),
            sortNewMethods,
        },
        {
            api,
            isAuthenticated,
            verifyPaymentChargebeeCard,
            chargebeeHandles,
            chargebeeEvents,
            chargebeePaypalModalHandles,
            chargebeeIdealModalHandles,
            walletModalHandles,
        }
    );

    const methods = wrapMethods(hook.methods, flow);

    const methodTypeToInitialize = getMethodTypeToInitialize(hook.methods.selectedMethod?.value);
    const applePayAttemptWhileSelected =
        methodTypeToInitialize === PAYMENT_METHOD_TYPES.APPLE_PAY ? applePayAttempt : 0;
    useEffect(() => {
        if (!methodTypeToInitialize) {
            return;
        }

        const processorByMethodType = {
            [PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL]: hook.chargebeePaypal,
            [PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL]: hook.chargebeeIdeal,
            ...hook.wallets,
        };
        const processor = processorByMethodType[methodTypeToInitialize];
        const controller = new AbortController();
        processor.reset();
        processor.initialize(controller.signal).catch(() => controller.abort());

        return () => controller.abort();
    }, [methodTypeToInitialize, amount, currency, applePayAttemptWhileSelected]);

    const taxCountryLoading = methods.loading;
    const getShowTaxCountry = (): boolean => {
        if (taxCountryLoading) {
            return false;
        }

        const flowsWithoutTaxCountry: PaymentMethodFlow[] = [
            'invoice',
            'credit',
            'lumo-credit',
            'add-card',
            'add-paypal',
        ];

        const showTaxCountry = !flowsWithoutTaxCountry.includes(flow);
        return showTaxCountry;
    };

    const helpers = {
        selectedMethodValue: methods.selectedMethod?.value,
        selectedMethodType: methods.selectedMethod?.type,
        showTaxCountry: getShowTaxCountry(),
        taxCountryLoading,
        paymentStatus: methods.status,
    };

    return {
        ...hook,
        ...helpers,
        methods,
        api,
        iframeHandles,
        selectedPlanName,
        themeCode,
        user,
        checkResult,
        subscription,
        telemetryContext,
        product,
        processingPayment,
        isTrialIntended,
    };
};

export type PaymentFacade = ReturnType<typeof usePaymentFacade>;
