import { PAYMENT_METHOD_TYPES } from '../../constants';
import { isSignupFlow } from '../../helpers';
import { type PaymentMethodsContext, isBF2025Offer, isLumoCreditFlow } from '../context';
import type { PaymentMethodConfig } from '../types';

const isCashAvailable = (context: PaymentMethodsContext) => {
    const { paymentStatus, flow, coupon, isTrial } = context;

    return (
        paymentStatus.VendorStates.Cash &&
        !isSignupFlow(flow) &&
        !isLumoCreditFlow(context) &&
        !isBF2025Offer(context) &&
        !coupon &&
        !isTrial
    );
};

export const cash = {
    type: PAYMENT_METHOD_TYPES.CASH,
    savable: false,
    directDebit: false,
    telemetryName: 'cash',
    vendorStateKey: 'Cash',
    savedRequires3ds: false,
    currencies: null,
    isAvailable: isCashAvailable,
} as const satisfies PaymentMethodConfig<PAYMENT_METHOD_TYPES.CASH>;
