import { COUPON_CODES, type PLANS } from '@proton/payments/core/constants';
import type { Currency } from '@proton/payments/core/interface';

export type SupportedPlans = PLANS.MAIL | PLANS.DRIVE | PLANS.BUNDLE;

export const OfferDuration = 7 as const;
export const ReminderMaxHours = 24 as const;
export const HIDE_OFFER = -1 as const;

/**
 * Reminder windows, in days since the subscription was created (`CreateTime`, which unlike `PeriodStart` doesn't
 * change when the subscription is renewed).
 */
export const ReminderDates: Record<string, number> = {
    day4: 4,
    day34: 34,
} as const;

/**
 * Coupon offered in each reminder window, keyed like `ReminderDates`.
 */
export const ReminderCoupons: Record<string, COUPON_CODES> = {
    day4: COUPON_CODES.ANNUALOFFER25,
    day34: COUPON_CODES.ANNUALOFFER33,
} as const;

export interface PriceData {
    yearlyPrice: number;
    discountedPrice: number;
    savedAmount: number;
    currency: Currency;
}
