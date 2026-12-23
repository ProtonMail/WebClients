import { isDelinquent } from '@proton/shared/lib/user/helpers';

import { getMinBitcoinAmount } from '../../amount-limits';
import { PAYMENT_METHOD_TYPES, PLANS } from '../../constants';
import type { PaymentMethodFlow } from '../../interface';
import { isFreeSubscription } from '../../type-guards';
import { type PaymentMethodsContext, isB2BPlan } from '../context';
import type { PaymentMethodConfig } from '../types';

const bitcoinEnabledFlows: PaymentMethodFlow[] = [
    'signup-pass',
    'signup-pass-upgrade',
    'signup-wallet',
    'signup-vpn',
    'credit',
    'subscription',
];

const buysPassLifetime = ({ planIDs }: PaymentMethodsContext) => !!planIDs?.[PLANS.PASS_LIFETIME];

const isBitcoinAvailable = (context: PaymentMethodsContext) => {
    const { paymentStatus, amount, currency, flow, user, subscription, isTrial } = context;

    const passLifetimeBuyerWithCreditBalance = (user?.Credit ?? 0) > 0 && buysPassLifetime(context);
    const passLifetimeBuyerWithActiveSubscription =
        !!subscription &&
        !isFreeSubscription(subscription) &&
        subscription.Currency !== currency &&
        buysPassLifetime(context);
    const btcDisabledSpecialCases = passLifetimeBuyerWithCreditBalance || passLifetimeBuyerWithActiveSubscription;

    const notDelinquent = !user || !isDelinquent(user);

    return (
        paymentStatus.VendorStates.Bitcoin &&
        bitcoinEnabledFlows.includes(flow) &&
        amount >= getMinBitcoinAmount(currency) &&
        !isB2BPlan(context) &&
        !btcDisabledSpecialCases &&
        (notDelinquent || flow === 'credit') &&
        !isTrial
    );
};

/** In-house QR code and polling: it never goes through the Chargebee iframe. */
export const bitcoin = {
    type: PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN,
    kind: 'bitcoin',
    savable: false,
    directDebit: false,
    telemetryName: 'bitcoin',
    vendorStateKey: 'Bitcoin',
    savedRequires3ds: false,
    currencies: null,
    isAvailable: isBitcoinAvailable,
} as const satisfies PaymentMethodConfig<PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN>;
