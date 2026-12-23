import { PAYMENT_METHOD_TYPES } from '../../constants';
import { getNaiveCurrencyRate } from '../../currencies';
import type { Currency } from '../../interface';
import { type PaymentMethodsContext, walletPaymentEnabledFlows } from '../context';
import type { PaymentMethodConfig } from '../types';

export function getMinApplePayAmount(currency: Currency): number {
    const minUsdAmount = 100;
    const rate = getNaiveCurrencyRate(currency);
    return minUsdAmount * rate;
}

const isApplePayAvailable = ({
    paymentStatus,
    amount,
    currency,
    flow,
    canUseApplePay,
    isTrial,
}: PaymentMethodsContext) =>
    paymentStatus.VendorStates.Apple &&
    amount >= getMinApplePayAmount(currency) &&
    walletPaymentEnabledFlows.includes(flow) &&
    !!canUseApplePay &&
    !isTrial;

export const applePay = {
    type: PAYMENT_METHOD_TYPES.APPLE_PAY,
    kind: 'wallet',
    savable: true,
    directDebit: false,
    telemetryName: 'apple_pay',
    vendorStateKey: 'Apple',
    savedRequires3ds: false,
    currencies: null,
    isAvailable: isApplePayAvailable,
    button: {
        iframeType: 'apple-pay',
        bePaymentType: PAYMENT_METHOD_TYPES.APPLE_PAY,
        threeDs: false,
        reinitOnFailure: false,
        getNotChargeableMessage: null,
    },
} as const satisfies PaymentMethodConfig<PAYMENT_METHOD_TYPES.APPLE_PAY>;
