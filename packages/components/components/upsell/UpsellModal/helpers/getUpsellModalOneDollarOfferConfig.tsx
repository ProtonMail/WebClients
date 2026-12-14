import { c } from 'ttag';

import { type COUPON_CODES, CYCLE, PLAN_NAMES } from '@proton/payments/core/constants';
import { isMainCurrency } from '@proton/payments/core/currencies';
import type { Currency, PlanIDs } from '@proton/payments/core/interface';
import { getPlanNameFromIDs } from '@proton/shared/lib/payments/plan/helpers';

import Price from '../../../price/Price';
import type { UpsellModalConfigParams, UpsellModalConfigResult } from '../interface';
import { getUpsellPlanMonthlyPrice } from './getUpsellPlanMonthlyPrice';

export const ONE_DOLLAR_PROMO_DEFAULT_AMOUNT_DUE = 100;

interface DiscountNoteParams {
    currency: Currency;
    couponMonthlyPrice: number;
    regularMonthlyPrice: number;
}

const getDiscountNote = ({ currency, couponMonthlyPrice, regularMonthlyPrice }: DiscountNoteParams) => {
    const priceLine = (
        <Price
            key="monthly-price"
            currency={currency}
            suffix={c('specialoffer: Offers').t`/month`}
            isDisplayedInSentence
        >
            {regularMonthlyPrice}
        </Price>
    );

    const priceCoupon = (
        <Price currency={currency} key="monthly-amount">
            {couponMonthlyPrice}
        </Price>
    );

    return c('new_plans: Subtext')
        .jt`The discounted price of ${priceCoupon} is valid for the first month. Then it will automatically be renewed at ${priceLine}. You can cancel at any time.`;
};

interface SubmitTextParams {
    currency: Currency;
    planIDs: PlanIDs;
    displayedPrice: number;
}

const getSubmitText = ({ currency, planIDs, displayedPrice }: SubmitTextParams) => {
    const planID = getPlanNameFromIDs(planIDs);
    if (!planID) {
        return c('Action').t`Upgrade`;
    }
    const planName = PLAN_NAMES[planID];

    const priceCoupon = (
        <Price currency={currency} key="monthlyAmount">
            {displayedPrice}
        </Price>
    );

    return c('Action').jt`Get ${planName} for ${priceCoupon}`;
};

interface OneDollarOfferConfigParams extends Pick<UpsellModalConfigParams, 'currency' | 'paymentsApi' | 'plans'> {
    planIDs: PlanIDs;
    /** The $1 intro coupon, or undefined to offer the plan at its regular monthly price */
    coupon?: COUPON_CODES;
}

export const getUpsellModalOneDollarOfferConfig = async ({
    currency,
    paymentsApi,
    plans,
    planIDs,
    coupon,
}: OneDollarOfferConfigParams): Promise<UpsellModalConfigResult> => {
    const cycle = CYCLE.MONTHLY;

    const offerMonthlyPrice = await getUpsellPlanMonthlyPrice({
        currency,
        cycle,
        paymentsApi,
        planIDs,
        plans,
        coupon,
    });

    // Main currencies skip the /check call in getUpsellPlanMonthlyPrice, so couponPrice there is just the list
    // price. The intro coupons used here bring the first month to 1.00 in main currencies, so we hardcode it.
    // Other currencies already go through /check with the coupon, so couponPrice is the real discounted amount.
    const couponMonthlyPrice = isMainCurrency(currency)
        ? ONE_DOLLAR_PROMO_DEFAULT_AMOUNT_DUE
        : offerMonthlyPrice.couponPrice;

    const displayedPrice = coupon ? couponMonthlyPrice : offerMonthlyPrice.regularPrice;

    const offerPrice = (
        <Price currency={currency} key="offerPrice">
            {displayedPrice}
        </Price>
    );

    const footerText = coupon
        ? getDiscountNote({ currency, couponMonthlyPrice, regularMonthlyPrice: offerMonthlyPrice.regularPrice })
        : undefined;

    return {
        planIDs,
        cycle,
        coupon,
        footerText,
        offerPrice,
        submitText: getSubmitText({ currency, planIDs, displayedPrice }),
    };
};
