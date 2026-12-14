import type { User } from '@proton/shared/lib/interfaces/User';
import { getIsB2BAudienceFromPlan } from '@proton/shared/lib/payments/plan/helpers';

import type { BillingAddress } from '../billing-address/billing-address';
import type { ADDON_NAMES, PLANS } from '../constants';
import type {
    Currency,
    FreeSubscription,
    PaymentMethodFlow,
    PaymentStatus,
    PlanIDs,
    SavedPaymentMethod,
} from '../interface';
import { getHas2025OfferCoupon } from '../subscription/helpers';
import type { Subscription } from '../subscription/interface';

/** Feature flags the availability rules read, resolved by `usePaymentMethodFlags`. */
export type PaymentMethodFlags = {
    enableSepa?: boolean;
    enableSepaB2C?: boolean;
    enablePaypalKrw?: boolean;
    enableIdeal?: boolean;
};

export type PaymentMethodsContext = PaymentMethodFlags & {
    paymentStatus: PaymentStatus;
    paymentMethods: SavedPaymentMethod[];
    amount: number;
    currency: Currency;
    coupon: string;
    flow: PaymentMethodFlow;
    selectedPlanName: PLANS | ADDON_NAMES | undefined;
    billingAddress?: BillingAddress;
    user?: User;
    planIDs?: PlanIDs;
    subscription?: Subscription | FreeSubscription;
    canUseApplePay?: boolean;
    isTrial?: boolean;
};

export const walletPaymentEnabledFlows: PaymentMethodFlow[] = [
    'signup',
    'signup-pass',
    'signup-pass-upgrade',
    'signup-wallet',
    'signup-v2',
    'signup-v2-upgrade',
    'signup-vpn',
    'subscription',
    'invoice',
    'credit',
];

export const isB2BPlan = ({ selectedPlanName }: PaymentMethodsContext) =>
    selectedPlanName ? getIsB2BAudienceFromPlan(selectedPlanName) : false;

export const isBF2025Offer = ({ coupon }: PaymentMethodsContext) => getHas2025OfferCoupon(coupon);

export const isLumoCreditFlow = ({ flow }: PaymentMethodsContext) => flow === 'lumo-credit';
