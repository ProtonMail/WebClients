import { type SubscribeData, createPaymentSubscription } from '@proton/payments/core/api/createPaymentSubscription';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { ProductParam } from '@proton/shared/lib/apps/product';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import { TrialType } from '@proton/shared/lib/payments/subscription/constants';

import type { ActivateFreeTrial, FreeTrialPayment } from './types';

/**
 * Starts the Mail Plus trial of the mail import offer (DAWG-173): a monthly Mail Plus subscription, 0 to pay
 * today, the verified card is kept for the renewal after the trial. `Not now` calls it without a token: the
 * backend starts the trial cardless and disables the renewal. The end date comes from the response, the backend
 * computes it (30 days).
 */
export const activateFreeTrial =
    (api: Api, build: APP_NAMES, app: ProductParam): ActivateFreeTrial =>
    async (payment: FreeTrialPayment) => {
        // `Not now` has neither a card nor a billing address, which the strict `SubscribeData` type does not model
        const base = {
            Plans: { [PLANS.MAIL]: 1 },
            Currency: payment.currency,
            Cycle: CYCLE.MONTHLY,
            Amount: 0,
            ...(payment.billingAddress ? { BillingAddress: payment.billingAddress } : {}),
            StartTrial: true,
            TrialType: TrialType.MailImport,
        };
        const data = (payment.paymentToken
            ? { ...base, PaymentToken: payment.paymentToken }
            : base) as unknown as SubscribeData;

        const { Subscription } = await createPaymentSubscription(api, data, {
            build,
            userCurrency: payment.currency,
            subscription: undefined,
            product: app,
            telemetryContext: 'other',
            paymentMethodType: undefined,
            paymentMethodValue: undefined,
        });

        if (!Subscription?.PeriodEnd) {
            throw new Error('Trial activation returned no period end');
        }

        return { trialEndDate: new Date(Subscription.PeriodEnd * 1000) };
    };
