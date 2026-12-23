import { c } from 'ttag';

import { PAYMENT_METHOD_TYPES } from '../../constants';
import { getNaiveCurrencyRate } from '../../currencies';
import type { Currency } from '../../interface';
import { type PaymentMethodsContext, walletPaymentEnabledFlows } from '../context';
import type { PaymentMethodConfig } from '../types';

export function getMinGooglePayAmount(currency: Currency): number {
    const minUsdAmount = 100;
    const rate = getNaiveCurrencyRate(currency);
    return minUsdAmount * rate;
}

const isGooglePayAvailable = ({ paymentStatus, amount, currency, flow, isTrial }: PaymentMethodsContext) =>
    paymentStatus.VendorStates.Google &&
    amount >= getMinGooglePayAmount(currency) &&
    walletPaymentEnabledFlows.includes(flow) &&
    !isTrial;

export const googlePay = {
    type: PAYMENT_METHOD_TYPES.GOOGLE_PAY,
    kind: 'wallet',
    savable: true,
    directDebit: false,
    telemetryName: 'google_pay',
    vendorStateKey: 'Google',
    // a saved Google Pay is authorized by chargebee.js like a card, sometimes with 3DS
    savedRequires3ds: true,
    currencies: null,
    isAvailable: isGooglePayAvailable,
    button: {
        iframeType: 'google-pay',
        bePaymentType: PAYMENT_METHOD_TYPES.GOOGLE_PAY,
        threeDs: true,
        reinitOnFailure: true,
        getNotChargeableMessage: () => c('Payments.error').t`Something went wrong. Google Pay verification failed.`,
    },
} as const satisfies PaymentMethodConfig<PAYMENT_METHOD_TYPES.GOOGLE_PAY>;
