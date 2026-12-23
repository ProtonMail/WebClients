import type { ChargebeeButtonType } from '@proton/chargebee/lib/types';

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

/** How the user pays with the method; methods of one kind share a payment flow. */
type MethodKind = 'card' | 'sepa' | 'paypal' | 'ideal' | 'wallet' | 'bitcoin' | 'cash' | 'token';

/** Kinds paid with a button rendered in the Chargebee iframe. */
export type ButtonKind = 'paypal' | 'wallet';

type ButtonConfig = {
    iframeType: Exclude<ChargebeeButtonType, 'ideal'>;
    /** `Payment.Type` the backend expects, which is not always the PAYMENT_METHOD_TYPES value. */
    bePaymentType: string;
    /** Whether the button can raise a 3DS challenge, which defers reporting authorization until the token is chargeable. */
    threeDs: boolean;
    /** Start over after a failure rather than leaving the button dead. */
    reinitOnFailure: boolean;
    /**
     * Message for when the user authorized but the token never became chargeable. Only buttons that
     * have one route authorized-path failures to `onFailure`. A thunk so ttag resolves it in the
     * active locale rather than at module load.
     */
    getNotChargeableMessage: (() => string) | null;
};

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
} & ({ kind: ButtonKind; button: ButtonConfig } | { kind: Exclude<MethodKind, ButtonKind>; button?: never });
