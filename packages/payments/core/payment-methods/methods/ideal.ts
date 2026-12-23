import { PAYMENT_METHOD_TYPES } from '../../constants';
import { type PaymentMethodsContext, isLumoCreditFlow } from '../context';
import type { PaymentMethodConfig } from '../types';

const isIdealAvailable = (context: PaymentMethodsContext) => {
    const { paymentStatus, paymentMethods, billingAddress, isTrial, enableIdeal } = context;
    const alreadyHasIdeal = paymentMethods.some(({ Type }) => Type === PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL);

    const billingCountryIsNetherlands = billingAddress?.CountryCode === 'NL';

    return (
        paymentStatus.VendorStates.Ideal &&
        billingCountryIsNetherlands &&
        !alreadyHasIdeal &&
        !isTrial &&
        !!enableIdeal &&
        !isLumoCreditFlow(context)
    );
};

export const ideal = {
    type: PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL,
    kind: 'ideal',
    savable: true,
    directDebit: true,
    telemetryName: 'ideal',
    vendorStateKey: 'Ideal',
    savedRequires3ds: false,
    currencies: ['EUR'],
    isAvailable: isIdealAvailable,
} as const satisfies PaymentMethodConfig<PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL>;
