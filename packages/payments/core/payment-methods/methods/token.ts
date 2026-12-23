import { PAYMENT_METHOD_TYPES } from '../../constants';
import type { PaymentMethodConfig } from '../types';

export const token = {
    type: PAYMENT_METHOD_TYPES.TOKEN,
    kind: 'token',
    savable: false,
    directDebit: false,
    telemetryName: 'token',
    vendorStateKey: null,
    savedRequires3ds: false,
    currencies: null,
    isAvailable: () => false,
} as const satisfies PaymentMethodConfig<PAYMENT_METHOD_TYPES.TOKEN>;
