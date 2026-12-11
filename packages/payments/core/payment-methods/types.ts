import type { PAYMENT_METHOD_TYPES } from '../constants';
import type { Currency, PaymentVendorStates } from '../interface';
import type { PaymentMethodsContext } from './context';

/**
 * Telemetry-friendly name. Changing one of these changes what the data team receives.
 */
export type TelemetryMethodName =
    | 'card'
    | 'paypal'
    | 'apple_pay'
    | 'google_pay'
    | 'sepa'
    | 'ideal'
    | 'bitcoin'
    | 'cash'
    | 'token';

export type PaymentMethodConfig<T extends PAYMENT_METHOD_TYPES = PAYMENT_METHOD_TYPES> = {
    type: T;
    /** Whether the system can keep this method on file for subsequent payments. */
    savable: boolean;
    /** Mirrors backend `PaymentMethodType::isDirectDebit()`. Drives `ProrationMode.Exact` on /check. Not the same as "charged asynchronously". */
    directDebit: boolean;
    telemetryName: TelemetryMethodName;
    /** The backend switch that says whether this method is offered at all. `null` when there is none. */
    vendorStateKey: keyof PaymentVendorStates | null;
    /** Whether paying with the saved method goes through the Chargebee 3DS flow. */
    savedRequires3ds: boolean;
    /** The only currencies the method is offered in, new or saved. `null` when it is offered in every currency. */
    currencies: readonly Currency[] | null;
    /** Whether the method is offered as a new method in this checkout. */
    isAvailable: (context: PaymentMethodsContext) => boolean;
};
