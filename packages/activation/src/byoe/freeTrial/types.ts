import type { Currency } from '@proton/payments/core/interface';

/** What the card form hands over once the card is tokenized and verified. */
export interface FreeTrialPayment {
    paymentToken: string;
    currency: Currency;
}

/** Result of the activation, shown on the success modal. */
export interface FreeTrialActivation {
    trialEndDate?: Date;
}

/** Activates the trial with the card. Rejects when the activation fails, the card modal then shows the error. */
export type ActivateFreeTrial = (payment: FreeTrialPayment) => Promise<FreeTrialActivation>;
