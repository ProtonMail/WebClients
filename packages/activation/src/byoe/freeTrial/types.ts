import type { BillingAddress } from '@proton/payments/core/billing-address/billing-address';
import type { Currency } from '@proton/payments/core/interface';

import type { ConnectBYOEAddressResult } from '../connectBYOEAddress.interface';

/** What the card form hands over once the card is tokenized and verified. Without a token the trial starts cardless. */
export interface FreeTrialPayment {
    paymentToken?: string;
    currency: Currency;
    /** Where the card is registered. Left out when there is no card. */
    billingAddress?: BillingAddress;
}

/** What the free trial flow registers with its host when it mounts, so the connect session can reach it. */
export interface FreeTrialHandlers {
    /**
     * The address is connected and the import runs in the background. Resolves to `true` when the trial goes on
     * to the card step, `false` when the user already left: the regular completion then takes over.
     */
    onConnected: (result: Extract<ConnectBYOEAddressResult, { status: 'success' }>) => Promise<boolean>;
}

/** Result of the activation, shown on the success modal. */
export interface FreeTrialActivation {
    trialEndDate?: Date;
}

/** Activates the trial with the card. Rejects when the activation fails, the card modal then shows the error. */
export type ActivateFreeTrial = (payment: FreeTrialPayment) => Promise<FreeTrialActivation>;
