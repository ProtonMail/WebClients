import { type ReactElement, useEffect, useState } from 'react';

import { SkeletonLoader, type Props as SkeletonLoaderProps } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import { usePaymentsPreloaded } from '@proton/payments-hooks/ui/context/paymentsContext';
import type { PaymentsCheckoutUI } from '@proton/payments/core/checkout';
import { type PlanToCheck, getPlanToCheck } from '@proton/payments/core/subscription/plan-to-check';
import { getIsVpnB2BPlan, getPlanNameFromIDs, isLifetimePlanSelected } from '@proton/shared/lib/payments/plan/helpers';
import noop from '@proton/utils/noop';

import Price, { type Props as PriceProps } from '../../components/price/Price';

export type Props = {
    planToCheck: PlanToCheck;
    autosizeSkeletonLoader?: boolean;
    skeletonLoaderProps?: SkeletonLoaderProps;
    loader?: ReactElement;
    /** Replaces the suffix when the backend check applied the coupon of `planToCheck` */
    couponAppliedSuffix?: string;
} & Omit<PriceProps, 'children' | 'currency'>;

export const OfferPrice = ({
    planToCheck: planToCheckParam,
    autosizeSkeletonLoader = true,
    skeletonLoaderProps,
    loader,
    couponAppliedSuffix,
    ...rest
}: Props) => {
    const payments = usePaymentsPreloaded();

    const planToCheck = getPlanToCheck(planToCheckParam);

    const price = payments.getPrice(planToCheck);

    const [priceLoading, setPriceLoading] = useState(
        !!planToCheck.groupId && !payments.isGroupChecked(planToCheck.groupId)
    );

    const planName = getPlanNameFromIDs(planToCheck.planIDs);
    useEffect(
        function checkPrice() {
            async function run() {
                if (price || !planToCheck.coupon) {
                    setPriceLoading(false);
                    return;
                }

                setPriceLoading(true);
                try {
                    await payments.checkMultiplePlans([planToCheck]);
                } finally {
                    setPriceLoading(false);
                }
            }

            if (payments.preloaded) {
                run().catch(noop);
            }
        },
        [price, planName, planToCheck.currency, planToCheck.cycle, planToCheck.coupon, payments.preloaded]
    );

    const value: number = (() => {
        const isLifetime = isLifetimePlanSelected(planToCheck.planIDs);

        const planName = getPlanNameFromIDs(planToCheck.planIDs);

        let priceProp: keyof PaymentsCheckoutUI;
        if (isLifetime) {
            priceProp = 'withDiscountPerCycle';
        } else if (planName && getIsVpnB2BPlan(planName)) {
            priceProp = 'withDiscountOneMemberPerMonth';
        } else {
            priceProp = 'withDiscountPerMonth';
        }

        if (price) {
            return price.checkoutUi[priceProp];
        }

        return payments.getPriceOrFallback(planToCheck).checkoutUi[priceProp];
    })();

    const groupLoading = planToCheck.groupId ? payments.isGroupLoading(planToCheck.groupId) : false;

    const loading = priceLoading || groupLoading;

    const isCouponApplied =
        !!planToCheck.coupon &&
        !!price &&
        !price.checkResult.optimistic &&
        !price.checkResult.error &&
        price.checkResult.Coupon?.Code?.toUpperCase() === planToCheck.coupon.toUpperCase();

    const priceElement = (
        <Price
            {...rest}
            {...(couponAppliedSuffix && isCouponApplied ? { suffix: couponAppliedSuffix } : {})}
            currency={planToCheck.currency}
        >
            {value}
        </Price>
    );

    if (loading) {
        const skeletonLoaderChildren = autosizeSkeletonLoader ? (
            <div className="opacity-0">{priceElement}</div>
        ) : undefined;
        const defaultLoader = <SkeletonLoader {...skeletonLoaderProps}>{skeletonLoaderChildren}</SkeletonLoader>;
        return loader ?? defaultLoader;
    }

    return priceElement;
};
