import type { PAYMENT_METHOD_TYPES } from '../constants';
import type { PaymentMethodRow } from '../payment-methods/registry';
import type { PaymentProcessor } from './paymentProcessor';

export type PaymentProcessorType =
    | Exclude<PAYMENT_METHOD_TYPES, Extract<PaymentMethodRow, { kind: 'cash' | 'token' }>['type']>
    | 'saved-chargebee';

export interface PaymentProcessorHook {
    fetchPaymentToken: () => Promise<unknown>;
    fetchingToken: boolean;
    verifyPaymentToken: () => Promise<unknown>;
    verifyingToken: boolean;
    paymentProcessor?: PaymentProcessor;
    processPaymentToken: () => Promise<unknown>;
    processingToken: boolean;
    reset: () => void;
    userInitiatedProcessing: boolean;
    meta: {
        type: PaymentProcessorType;
        data?: any;
    };
}
