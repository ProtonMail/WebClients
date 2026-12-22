import type { Ref } from 'react';

import { useConfig } from '@proton/app-context/useConfig';
import useAuthentication from '@proton/components/hooks/useAuthentication';
import type { ThemeCode } from '@proton/payments-hooks/client-extensions/helpers';
import type { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type { AvailablePaymentMethod, FreeSubscription } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { checkoutTelemetry } from '@proton/payments/telemetry/telemetry';

import type { usePaymentFacade } from '../../client-extensions/usePaymentFacade';
import type { TaxCountryHook } from '../../ui/billing-address/hooks/useTaxCountry';
import type { VatNumberHook } from '../../ui/billing-address/hooks/useVatNumber';
import { PaymentsNoApi } from './Payment';

type Props = ReturnType<typeof usePaymentFacade> & {
    noMaxWidth?: boolean;
    hideFirstLabel?: boolean;
    hideSavedMethodsDetails?: boolean;
    isAuthenticated?: boolean;
    defaultMethod?: PAYMENT_METHOD_TYPES;
    themeCode: ThemeCode;
    onMethod?: (availablePaymentMethod: AvailablePaymentMethod | undefined, source?: 'user_action') => void;
    /** Called when the user picks a payment method: it's only selected once `select` is called */
    confirmUserMethod?: (paymentMethodValue: string | undefined, select: () => void) => void;
    onChargebeeInitialized?: () => void;
    showCardIcons?: boolean;
    startTrial?: boolean;
    taxCountry?: TaxCountryHook;
    vatNumber?: VatNumberHook;
    loadingBitcoin?: boolean;
    subscription?: Subscription | FreeSubscription;
    changedSubscription?: Subscription;
    creditCardDetailsRef?: Ref<HTMLDivElement>;
    minCreditAmount?: number;
    minCreditLabel?: string;
};

const PaymentWrapper = ({
    methods,
    isAuthenticated: isAuthenticatedProp,
    onMethod,
    confirmUserMethod,
    ...rest
}: Props) => {
    const { UID } = useAuthentication();
    const { APP_NAME } = useConfig();
    const isAuthenticated = !!UID || !!isAuthenticatedProp;

    const selectMethod = (newPaymentMethodValue: string | undefined, source: 'user_action' | undefined) => {
        const newAvailablePaymentMethod = methods.selectMethod(newPaymentMethodValue);
        onMethod?.(newAvailablePaymentMethod, source);
        if (source === 'user_action' && newAvailablePaymentMethod && rest.checkResult) {
            checkoutTelemetry.reportSubscriptionEstimationChange({
                action: 'payment_method_changed',
                subscription: rest.subscription,
                userCurrency: rest.user?.Currency,
                selectedPlanIDs: rest.checkResult.requestData.Plans,
                selectedCurrency: rest.checkResult.Currency,
                selectedCycle: rest.checkResult.Cycle,
                selectedCoupon: rest.checkResult.Coupon?.Code,
                selectedOffer: rest.checkResult.OfferName,
                paymentMethodValue: newAvailablePaymentMethod.value,
                paymentMethodType: newAvailablePaymentMethod.type,
                context: rest.telemetryContext,
                build: APP_NAME,
                product: rest.product,
                isTrial: rest.isTrialIntended,
            });
        }
    };

    return (
        <PaymentsNoApi
            {...rest}
            method={methods.selectedMethod?.value}
            onMethod={(newPaymentMethod, source) => {
                const newPaymentMethodValue =
                    typeof newPaymentMethod === 'string' ? newPaymentMethod : newPaymentMethod?.value;

                if (source === 'user_action' && confirmUserMethod) {
                    confirmUserMethod(newPaymentMethodValue, () => selectMethod(newPaymentMethodValue, source));
                    return;
                }
                selectMethod(newPaymentMethodValue, source);
            }}
            lastUsedMethod={methods.lastUsedMethod}
            loading={methods.loading}
            savedMethod={methods.savedSelectedMethod}
            allMethods={methods.allMethods}
            isAuthenticated={isAuthenticated}
            savedPaymentMethods={methods.savedMethods ?? []}
        />
    );
};

export default PaymentWrapper;
