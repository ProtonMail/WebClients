import { PAYMENT_METHOD_TYPES } from '../../constants';
import type { PaymentMethodConfig } from '../types';

export const card = {
    type: PAYMENT_METHOD_TYPES.CHARGEBEE_CARD,
    kind: 'card',
    savable: true,
    directDebit: false,
    telemetryName: 'card',
    vendorStateKey: 'Card',
    savedRequires3ds: true,
    currencies: null,
    isAvailable: ({ paymentStatus }) => paymentStatus.VendorStates.Card,
} as const satisfies PaymentMethodConfig<PAYMENT_METHOD_TYPES.CHARGEBEE_CARD>;
