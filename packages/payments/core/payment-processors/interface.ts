import type { PAYMENT_METHOD_TYPES } from '../constants';
import type { PaymentProcessor } from './paymentProcessor';

export type PaymentProcessorType =
    | Exclude<PAYMENT_METHOD_TYPES, PAYMENT_METHOD_TYPES.CASH | PAYMENT_METHOD_TYPES.TOKEN>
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
