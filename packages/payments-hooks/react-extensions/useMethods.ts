import { useEffect, useRef, useState } from 'react';

import { useGetPaymentStatus } from '@proton/account/paymentStatus/hooks';
import { getPaymentMethods } from '@proton/payments/core/api/api';
import type { BillingAddress } from '@proton/payments/core/billing-address/billing-address';
import { type ADDON_NAMES, PAYMENT_METHOD_TYPES, type PLANS } from '@proton/payments/core/constants';
import type {
    AvailablePaymentMethod,
    Currency,
    FreeSubscription,
    PaymentMethodFlow,
    PaymentMethodType,
    PaymentStatus,
    PlainPaymentMethodType,
    PlanIDs,
    SavedPaymentMethod,
} from '@proton/payments/core/interface';
import type {
    PaymentMethodFlags,
    PaymentMethodsContext,
} from '@proton/payments/core/payment-methods/paymentMethodAvailability';
import {
    getNewMethods,
    getUsedMethods,
    isMethodTypeEnabled,
} from '@proton/payments/core/payment-methods/paymentMethodAvailability';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { isExistingPaymentMethod } from '@proton/payments/core/type-guards';
import { tracePaymentError } from '@proton/payments/sentry/capture';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { User } from '@proton/shared/lib/interfaces/User';

export type OnMethodChangedHandler = (method: AvailablePaymentMethod) => void;

export interface Props {
    amount: number;
    currency: Currency;
    coupon?: string | null;
    flow: PaymentMethodFlow;
    paymentStatus?: PaymentStatus;
    paymentMethods?: SavedPaymentMethod[];
    onMethodChanged?: OnMethodChangedHandler;
    selectedPlanName: PLANS | ADDON_NAMES | undefined;
    billingAddress?: BillingAddress;
    user?: User;
    planIDs?: PlanIDs;
    subscription?: Subscription | FreeSubscription;
    canUseApplePay?: boolean;
    isTrial?: boolean;
    paymentMethodFlags: PaymentMethodFlags;
    sortNewMethods?: (methods: AvailablePaymentMethod[]) => AvailablePaymentMethod[];
}

interface Dependencies {
    api: Api;
    isAuthenticated: boolean;
}

export type MethodsHook = {
    loading: boolean;
    usedMethods: AvailablePaymentMethod[];
    newMethods: AvailablePaymentMethod[];
    allMethods: AvailablePaymentMethod[];
    lastUsedMethod: AvailablePaymentMethod | undefined;
    selectedMethod: AvailablePaymentMethod | undefined;
    savedSelectedMethod: SavedPaymentMethod | undefined;
    selectMethod: (id?: string) => AvailablePaymentMethod | undefined;
    getSavedMethodByID: (id: string | undefined) => SavedPaymentMethod | undefined;
    status: PaymentStatus | undefined;
    savedMethods: SavedPaymentMethod[] | undefined;
    isNewApplePay: boolean;
    isNewGooglePay: boolean;
    isMethodTypeEnabled: (methodType: PlainPaymentMethodType) => boolean;
};

type FetchedData = {
    // stays undefined when the request failed: there is nothing to offer without a status
    status?: PaymentStatus;
    savedMethods: SavedPaymentMethod[];
};

export const useMethods = (
    { paymentStatus, paymentMethods, coupon, onMethodChanged, sortNewMethods, paymentMethodFlags, ...props }: Props,
    { api, isAuthenticated }: Dependencies
): MethodsHook => {
    const [fetched, setFetched] = useState<FetchedData>();
    // undefined means "no explicit choice yet", null means "explicitly cleared"
    const [chosenValue, setChosenValue] = useState<PaymentMethodType | null>();
    const lastSelectedValueRef = useRef<PaymentMethodType>(undefined);

    const getPaymentStatus = useGetPaymentStatus();

    useEffect(() => {
        const traceFailure = (error: unknown) =>
            tracePaymentError(error, {
                component: 'use-methods',
                subscription: props.subscription,
                tags: { flow: props.flow },
            });

        const fetchStatus = async () => {
            try {
                return paymentStatus ?? (await getPaymentStatus({ api }));
            } catch (error) {
                traceFailure(error);
                return undefined;
            }
        };

        const fetchSavedMethods = async () => {
            try {
                return paymentMethods ?? (isAuthenticated ? await getPaymentMethods(api) : []);
            } catch (error) {
                traceFailure(error);
                return [];
            }
        };

        void Promise.all([fetchStatus(), fetchSavedMethods()]).then(([status, savedMethods]) =>
            setFetched({ status, savedMethods })
        );
    }, []);

    const status = paymentStatus ?? fetched?.status;
    const savedMethods = paymentMethods ?? fetched?.savedMethods;

    const context: PaymentMethodsContext | undefined =
        status && savedMethods
            ? {
                  ...props,
                  ...paymentMethodFlags,
                  coupon: coupon ?? '',
                  paymentStatus: status,
                  paymentMethods: savedMethods,
              }
            : undefined;

    const usedMethods = context ? getUsedMethods(context) : [];
    const availableNewMethods = context ? getNewMethods(context) : [];
    const newMethods = context && sortNewMethods ? sortNewMethods(availableNewMethods) : availableNewMethods;
    const allMethods = [...usedMethods, ...newMethods];
    const lastUsedMethod = usedMethods[usedMethods.length - 1];

    const chosenMethod = allMethods.find(({ value }) => value === chosenValue);
    const isChoiceCleared = chosenValue === null;
    const isChoiceUnavailable = !!chosenValue && !chosenMethod && allMethods.length > 0;
    const selectedMethod = isChoiceCleared ? undefined : (chosenMethod ?? allMethods[0]);

    const getSavedMethodByID = (paymentMethodID: string | undefined): SavedPaymentMethod | undefined =>
        savedMethods?.find(({ ID }) => ID === paymentMethodID);

    const selectMethod = (id?: PaymentMethodType) => {
        if (!id) {
            setChosenValue(null);
            return;
        }

        const method = allMethods.find(({ value }) => value === id);
        if (method) {
            if (method.value !== selectedMethod?.value) {
                onMethodChanged?.(method);
            }
            setChosenValue(method.value);
        }

        return method;
    };

    useEffect(() => {
        if (isChoiceUnavailable) {
            setChosenValue(undefined);
        }
    }, [isChoiceUnavailable]);

    useEffect(() => {
        const previousValue = lastSelectedValueRef.current;
        lastSelectedValueRef.current = selectedMethod?.value;

        const isAutomaticChange = selectedMethod?.value !== previousValue && selectedMethod?.value !== chosenValue;
        if (selectedMethod && isAutomaticChange) {
            onMethodChanged?.(selectedMethod);
        }
    }, [selectedMethod?.value]);

    const isNewApplePay =
        selectedMethod?.type === PAYMENT_METHOD_TYPES.APPLE_PAY && !isExistingPaymentMethod(selectedMethod.value);

    const isNewGooglePay =
        selectedMethod?.type === PAYMENT_METHOD_TYPES.GOOGLE_PAY && !isExistingPaymentMethod(selectedMethod.value);

    return {
        selectedMethod,
        savedSelectedMethod: getSavedMethodByID(selectedMethod?.value),
        selectMethod,
        loading: !fetched,
        usedMethods,
        newMethods,
        allMethods,
        lastUsedMethod,
        getSavedMethodByID,
        status,
        savedMethods,
        isNewApplePay,
        isNewGooglePay,
        isMethodTypeEnabled: (methodType) => (context ? isMethodTypeEnabled(context, methodType) : false),
    };
};
