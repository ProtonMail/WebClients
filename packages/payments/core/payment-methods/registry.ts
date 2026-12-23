import { PAYMENT_METHOD_TYPES } from '../constants';
import { applePay } from './methods/applePay';
import { bitcoin } from './methods/bitcoin';
import { card } from './methods/card';
import { cash } from './methods/cash';
import { googlePay } from './methods/googlePay';
import { ideal } from './methods/ideal';
import { paypal } from './methods/paypal';
import { sepaDirectDebit } from './methods/sepaDirectDebit';
import { token } from './methods/token';
import type { ButtonKind, PaymentMethodConfig } from './types';

/** One row per payment method, in display order. */
export const paymentMethodRegistry = {
    [PAYMENT_METHOD_TYPES.CHARGEBEE_CARD]: card,
    [PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL]: paypal,
    [PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN]: bitcoin,
    [PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT]: sepaDirectDebit,
    [PAYMENT_METHOD_TYPES.CASH]: cash,
    [PAYMENT_METHOD_TYPES.APPLE_PAY]: applePay,
    [PAYMENT_METHOD_TYPES.GOOGLE_PAY]: googlePay,
    [PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL]: ideal,
    [PAYMENT_METHOD_TYPES.TOKEN]: token,
} as const satisfies { [T in PAYMENT_METHOD_TYPES]: PaymentMethodConfig<T> };

export type PaymentMethodRow = (typeof paymentMethodRegistry)[PAYMENT_METHOD_TYPES];

export type WalletMethodType = Extract<PaymentMethodRow, { kind: 'wallet' }>['type'];
export type ButtonMethodType = Extract<PaymentMethodRow, { kind: ButtonKind }>['type'];
export type ButtonPaymentType = Extract<PaymentMethodRow, { kind: ButtonKind }>['button']['bePaymentType'];

export const getPaymentMethodConfig = (type: PAYMENT_METHOD_TYPES): PaymentMethodConfig | undefined =>
    paymentMethodRegistry[type];
