import { useMemo, useRef } from 'react';

import { useConfig } from '@proton/app-context/useConfig';
import { type PaymentsVersion, buyCredit, payInvoice, setPaymentMethodV5 } from '@proton/payments/core/api/api';
import { createPaymentSubscription } from '@proton/payments/core/api/createPaymentSubscription';
import type { BillingAddress } from '@proton/payments/core/billing-address/billing-address';
import { type ADDON_NAMES, PAYMENT_METHOD_TYPES, type PLANS } from '@proton/payments/core/constants';
import type { PaymentVerificatorV5 } from '@proton/payments/core/createPaymentToken';
import type {
    AmountAndCurrency,
    AvailablePaymentMethod,
    ChargeablePaymentParameters,
    ChargebeeIframeEvents,
    ChargebeeIframeHandles,
    Currency,
    Cycle,
    FreeSubscription,
    PaymentMethodFlow,
    PaymentMethodType,
    PaymentStatus,
    PlainPaymentMethodType,
    PlanIDs,
    SavedPaymentMethod,
} from '@proton/payments/core/interface';
import type { PaymentMethodFlags } from '@proton/payments/core/payment-methods/context';
import type { WalletMethodType } from '@proton/payments/core/payment-methods/registry';
import type { PaymentProcessorHook, PaymentProcessorType } from '@proton/payments/core/payment-processors/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import type { PaymentTelemetryContext } from '@proton/payments/telemetry/helpers';
import type { ProductParam } from '@proton/shared/lib/apps/product';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { User } from '@proton/shared/lib/interfaces/User';

import {
    type WalletModalHandles,
    type WalletProcessorHook,
    useChargebeeWallet,
} from '../payment-processors/useChargebeeWallet';
import { selectPaymentProcessor } from './paymentProcessorSelection';
import useBitcoin from './useBitcoin';
import { useChargebeeCard } from './useChargebeeCard';
import { type ChargebeeIdealModalHandles, useChargebeeIdeal } from './useChargebeeIdeal';
import type { OnMethodChangedHandler } from './useMethods';
import { useMethods } from './useMethods';
import { useSavedChargebeeMethod } from './useSavedChargebeeMethod';
import { useSepaDirectDebit } from './useSepaDirectDebit';

export interface OperationsSubscriptionData {
    Plans: PlanIDs;
    Cycle: Cycle;
    Codes?: string[];
    Offer?: string;
    product: ProductParam;
    taxBillingAddress: BillingAddress;
    StartTrial?: boolean;
    vatNumber?: string;
}

interface OperationsInvoiceData {
    invoiceId: string;
}

export interface OperationsData {
    subscription?: OperationsSubscriptionData;
    invoice?: OperationsInvoiceData;
}

/**
 * Common operations that can be performed with a chargeable payment token. The operations are ment to be available in
 * onChargeable callback.
 */
export interface Operations {
    buyCredit: () => Promise<unknown>;
    payInvoice: (invoiceId: string, paymentsVersion: PaymentsVersion) => Promise<unknown>;
    subscribe: (operationsDataParam?: OperationsSubscriptionData) => Promise<unknown>;
    savePaymentMethod: () => Promise<unknown>;
}

/**
 * The main callback that will be called when the payment is ready to be charged
 * after the payment token is fetched and verified with 3DS or other confirmation from the user.
 * @param operations - provides a common set of actions that can be performed with the verified payment token.
 * For example, the verified (that is, chargeable) payment token can be used to create a subscription or buy
 * credits.
 * @param data - provides the raw payment token, the payment source (or processor type) and operation context
 * like Plan or Cycle for subscription.
 */
export type OnChargeable = (
    operations: Operations,
    data: {
        chargeablePaymentParameters: ChargeablePaymentParameters;
        source: PaymentMethodType;
        sourceType: PlainPaymentMethodType;
        context: OperationsData;
        paymentProcessorType: PaymentProcessorType;
    }
) => Promise<unknown>;

function getOperations(
    api: Api,
    params: ChargeablePaymentParameters,
    operationsData: OperationsData,
    {
        afterOperation,
        paymentMethodValue,
        userCurrency,
        subscription,
        build,
        telemetryContext,
    }: {
        afterOperation?: () => void;
        paymentMethodValue: PaymentMethodType;
        userCurrency: Currency | undefined;
        subscription: Subscription | FreeSubscription | undefined;
        build: APP_NAMES;
        telemetryContext: PaymentTelemetryContext;
    }
): Operations {
    const wrappedAfterOperation = <T>(result: T) => {
        afterOperation?.();
        return result;
    };

    return {
        buyCredit: async () => {
            return api(buyCredit(params)).then(wrappedAfterOperation);
        },
        payInvoice: async (invoiceId: string, version: PaymentsVersion) => {
            return api(payInvoice(invoiceId, params, version)).then(wrappedAfterOperation);
        },
        subscribe: async (operationsDataParam?: OperationsSubscriptionData) => {
            if (!operationsData?.subscription && !operationsDataParam) {
                throw new Error('The operations data for subscription must be provided in the facade');
            }

            const { product, taxBillingAddress, vatNumber, ...data } = (operationsData.subscription ??
                operationsDataParam) as OperationsSubscriptionData;

            const BillingAddress: BillingAddress = {
                State: taxBillingAddress.State,
                CountryCode: taxBillingAddress.CountryCode,
                ZipCode: taxBillingAddress.ZipCode,
            };

            return createPaymentSubscription(
                api,
                {
                    PaymentToken: params.PaymentToken,
                    BillingAddress,
                    VatId: vatNumber,
                    ...params,
                    ...data,
                },
                {
                    product,
                    paymentMethodType: params.type,
                    paymentMethodValue,
                    userCurrency,
                    subscription,
                    build,
                    telemetryContext,
                }
            ).then(wrappedAfterOperation);
        },
        savePaymentMethod: async () => {
            const PaymentToken = params.PaymentToken;
            if (!PaymentToken) {
                throw new Error('Could not save payment method without a payment token');
            }

            return api(
                setPaymentMethodV5({
                    PaymentToken,
                    v: 5,
                })
            );
        },
    };
}

/**
 * Stores the data for operations. That's meant to bypass React's rendering cycle.
 * Perhaps will be changed in the future.
 */
const usePaymentContext = () => {
    const subscriptionData = useRef<OperationsSubscriptionData>(undefined);

    return {
        setSubscriptionData: (data: OperationsSubscriptionData | undefined) => {
            subscriptionData.current = data;
        },
        getSubscriptionData: () => {
            return subscriptionData.current;
        },
        getOperationsData: (): OperationsData => {
            return {
                subscription: subscriptionData.current,
            };
        },
    };
};

/**
 * The idea of this hook is gather together all the payment methods and their implementation and provide some
 * meaningful default configurations. This facade might be reused in other apps (like static) in the future.
 * The implementation attempts to avoid dependencies on the monorepo's client-specific code. There are still some
 * leftovers that might be removed later.
 */
export const usePaymentFacade = (
    {
        amount,
        currency,
        onChargeable,
        coupon,
        flow,
        onMethodChanged,
        paymentMethods,
        paymentStatus,
        selectedPlanName,
        billingAddress,
        user,
        onBeforeSepaPayment,
        planIDs,
        subscription,
        isTrial,
        canUseApplePay,
        paymentMethodFlags,
        onDeclined,
        onValidationFailed,
        telemetryContext,
        sortNewMethods,
    }: {
        amount: number;
        currency: Currency;
        onChargeable: OnChargeable;
        coupon?: string;
        flow: PaymentMethodFlow;
        onMethodChanged?: OnMethodChangedHandler;
        paymentMethods?: SavedPaymentMethod[];
        paymentStatus?: PaymentStatus;
        selectedPlanName: PLANS | ADDON_NAMES | undefined;
        billingAddress?: BillingAddress;
        user: User | undefined;
        onBeforeSepaPayment?: () => Promise<boolean>;
        planIDs?: PlanIDs;
        subscription?: Subscription | FreeSubscription;
        isTrial?: boolean;
        canUseApplePay?: boolean;
        paymentMethodFlags: PaymentMethodFlags;
        telemetryContext: PaymentTelemetryContext;
        onDeclined: ({
            selectedMethodType,
            selectedMethodValue,
        }: {
            selectedMethodType: PlainPaymentMethodType;
            selectedMethodValue: PaymentMethodType;
        }) => void;
        onValidationFailed: ({
            selectedMethodType,
            selectedMethodValue,
        }: {
            selectedMethodType: PlainPaymentMethodType;
            selectedMethodValue: PaymentMethodType;
        }) => void;
        sortNewMethods?: (methods: AvailablePaymentMethod[]) => AvailablePaymentMethod[];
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
    }: {
        api: Api;
        isAuthenticated: boolean;
        verifyPaymentChargebeeCard: PaymentVerificatorV5;
        chargebeeHandles: ChargebeeIframeHandles;
        chargebeeEvents: ChargebeeIframeEvents;
        chargebeePaypalModalHandles?: WalletModalHandles;
        chargebeeIdealModalHandles?: ChargebeeIdealModalHandles;
        walletModalHandles?: Record<WalletMethodType, WalletModalHandles>;
    }
) => {
    const { APP_NAME } = useConfig();

    const amountAndCurrency: AmountAndCurrency = useMemo(
        () => ({
            Amount: amount,
            Currency: currency,
        }),
        [amount, currency]
    );

    const paymentContext = usePaymentContext();

    const methods = useMethods(
        {
            amount,
            currency,
            coupon: coupon ?? '',
            flow,
            onMethodChanged,
            paymentMethods,
            paymentStatus,
            selectedPlanName,
            billingAddress,
            user,
            planIDs,
            subscription,
            canUseApplePay,
            isTrial,
            paymentMethodFlags,
            sortNewMethods,
        },
        {
            api,
            isAuthenticated,
        }
    );

    const operationProps = {
        userCurrency: user?.Currency,
        subscription,
        build: APP_NAME,
        telemetryContext,
    };

    const forwardChargeable = (
        params: ChargeablePaymentParameters,
        paymentMethodValue: PaymentMethodType,
        paymentProcessorType: PaymentProcessorType
    ) =>
        onChargeable(
            getOperations(api, params, paymentContext.getOperationsData(), { paymentMethodValue, ...operationProps }),
            {
                chargeablePaymentParameters: params,
                source: paymentMethodValue,
                sourceType: params.type,
                context: paymentContext.getOperationsData(),
                paymentProcessorType,
            }
        );

    const bindChargeable =
        (type: Exclude<PaymentProcessorType, 'saved-chargebee'>) => (params: ChargeablePaymentParameters) =>
            forwardChargeable(params, type, type);

    const savedChargebeeMethod = useSavedChargebeeMethod(
        {
            amountAndCurrency,
            savedMethod: methods.savedSelectedMethod,
            onBeforeSepaPayment,
            onChargeable: (params, paymentMethodId) => forwardChargeable(params, paymentMethodId, 'saved-chargebee'),
            onDeclined,
        },
        {
            api,
            verifyPayment: verifyPaymentChargebeeCard,
            handles: chargebeeHandles,
            events: chargebeeEvents,
        }
    );

    const chargebeeCard = useChargebeeCard(
        {
            amountAndCurrency,
            onChargeable: bindChargeable(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD),
            verifyOnly: flow === 'add-card' || isTrial,
            paymentStatus,
            onDeclined,
            onValidationFailed,
        },
        {
            api,
            verifyPayment: verifyPaymentChargebeeCard,
            handles: chargebeeHandles,
            events: chargebeeEvents,
        }
    );

    const chargebeePaypal = useChargebeeWallet(
        PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL,
        {
            amountAndCurrency,
            onChargeable: bindChargeable(PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL),
        },
        {
            api,
            handles: chargebeeHandles,
            events: chargebeeEvents,
            modalHandles: chargebeePaypalModalHandles,
            verifyPayment: verifyPaymentChargebeeCard,
        }
    );

    const chargebeeIdeal = useChargebeeIdeal(
        {
            amountAndCurrency,
            onChargeable: bindChargeable(PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL),
        },
        {
            api,
            handles: chargebeeHandles,
            events: chargebeeEvents,
            chargebeeIdealModalHandles,
        }
    );

    const paymentMethodValue: PaymentMethodType | undefined = methods.selectedMethod?.value;
    const bitcoinChargebee = useBitcoin({
        api,
        Amount: amount,
        Currency: currency,
        enablePolling: paymentMethodValue === PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN,
        billingAddress,
        onTokenValidated: bindChargeable(PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN),
    });

    const directDebit = useSepaDirectDebit(
        {
            amountAndCurrency,
            selectedPlanName,
            onBeforeSepaPayment,
            onChargeable: bindChargeable(PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT),
            onValidationFailed,
        },
        {
            api,
            handles: chargebeeHandles,
            events: chargebeeEvents,
            verifyPayment: verifyPaymentChargebeeCard,
        }
    );

    const wallets = {
        [PAYMENT_METHOD_TYPES.APPLE_PAY]: useChargebeeWallet(
            PAYMENT_METHOD_TYPES.APPLE_PAY,
            {
                amountAndCurrency,
                onChargeable: bindChargeable(PAYMENT_METHOD_TYPES.APPLE_PAY),
            },
            {
                api,
                handles: chargebeeHandles,
                events: chargebeeEvents,
                modalHandles: walletModalHandles?.[PAYMENT_METHOD_TYPES.APPLE_PAY],
                verifyPayment: verifyPaymentChargebeeCard,
            }
        ),
        [PAYMENT_METHOD_TYPES.GOOGLE_PAY]: useChargebeeWallet(
            PAYMENT_METHOD_TYPES.GOOGLE_PAY,
            {
                amountAndCurrency,
                onChargeable: bindChargeable(PAYMENT_METHOD_TYPES.GOOGLE_PAY),
            },
            {
                api,
                handles: chargebeeHandles,
                events: chargebeeEvents,
                modalHandles: walletModalHandles?.[PAYMENT_METHOD_TYPES.GOOGLE_PAY],
                verifyPayment: verifyPaymentChargebeeCard,
            }
        ),
    } satisfies { [T in WalletMethodType]: WalletProcessorHook<T> };

    const newMethodProcessors = {
        [PAYMENT_METHOD_TYPES.CHARGEBEE_CARD]: chargebeeCard,
        [PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL]: chargebeePaypal,
        [PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL]: chargebeeIdeal,
        [PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN]: bitcoinChargebee,
        [PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT]: directDebit,
        ...wallets,
        [PAYMENT_METHOD_TYPES.CASH]: undefined,
        [PAYMENT_METHOD_TYPES.TOKEN]: undefined,
    } satisfies Record<PlainPaymentMethodType, PaymentProcessorHook | undefined>;

    const selectedProcessor = selectPaymentProcessor(methods.selectedMethod, savedChargebeeMethod, newMethodProcessors);

    const initialized = !methods.loading;

    const reset = () =>
        [savedChargebeeMethod, ...Object.values(newMethodProcessors)].forEach((processor) => processor?.reset());

    return {
        methods,
        chargebeeCard,
        chargebeePaypal,
        chargebeeIdeal,
        wallets,
        applePay: wallets[PAYMENT_METHOD_TYPES.APPLE_PAY],
        googlePay: wallets[PAYMENT_METHOD_TYPES.GOOGLE_PAY],
        bitcoinChargebee,
        selectedProcessor,
        flow,
        amount,
        currency,
        paymentContext,
        directDebit,
        initialized,
        reset,
    };
};
