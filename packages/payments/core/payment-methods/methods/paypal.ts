import { getMinPaypalAmountChargebee } from '../../amount-limits';
import { PAYMENT_METHOD_TYPES } from '../../constants';
import type { PaymentMethodsContext } from '../context';
import type { PaymentMethodConfig } from '../types';

const isPaypalAvailable = (context: PaymentMethodsContext) => {
    const { paymentStatus, paymentMethods, amount, currency, flow, isTrial } = context;

    const alreadyHasPayPal = paymentMethods.some(({ Type }) => Type === PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL);

    const isPaypalAmountValid = amount >= getMinPaypalAmountChargebee(currency);
    const isInvoice = flow === 'invoice';

    // KRW has a separate flag because it requires additional support from PayPal
    const isKrwCurrency = currency === 'KRW';

    return (
        paymentStatus.VendorStates.Paypal &&
        !alreadyHasPayPal &&
        (isPaypalAmountValid || isInvoice) &&
        !isTrial &&
        (!isKrwCurrency || !!context.enablePaypalKrw)
    );
};

export const paypal = {
    type: PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL,
    kind: 'paypal',
    savable: true,
    directDebit: false,
    telemetryName: 'paypal',
    vendorStateKey: 'Paypal',
    savedRequires3ds: false,
    currencies: null,
    isAvailable: isPaypalAvailable,
    button: {
        iframeType: 'paypal',
        bePaymentType: 'paypal',
        threeDs: false,
        reinitOnFailure: false,
        getNotChargeableMessage: null,
    },
} as const satisfies PaymentMethodConfig<PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL>;
