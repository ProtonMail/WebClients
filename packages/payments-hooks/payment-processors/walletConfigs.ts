import { c } from 'ttag';

import { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';

import type { WalletConfig } from './useChargebeeWallet';

export const paypalWalletConfig: WalletConfig = {
    type: PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL,
    bePaymentType: 'paypal',
    iframeType: 'paypal',
};

export const applePayWalletConfig: WalletConfig = {
    type: PAYMENT_METHOD_TYPES.APPLE_PAY,
    bePaymentType: PAYMENT_METHOD_TYPES.APPLE_PAY,
    iframeType: 'apple-pay',
};

export const googlePayWalletConfig: WalletConfig = {
    type: PAYMENT_METHOD_TYPES.GOOGLE_PAY,
    bePaymentType: PAYMENT_METHOD_TYPES.GOOGLE_PAY,
    iframeType: 'google-pay',
    reinitOnFailure: true,
    getNotChargeableMessage: () => c('Payments.error').t`Something went wrong. Google Pay verification failed.`,
};
