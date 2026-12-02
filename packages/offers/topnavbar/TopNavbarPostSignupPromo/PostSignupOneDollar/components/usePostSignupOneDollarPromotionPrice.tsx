import { useEffect, useState } from 'react';

import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import Price from '@proton/components/components/price/Price';
import { useAutomaticCurrency } from '@proton/payments-hooks/client-extensions/useAutomaticCurrency';
import { getNormalizedPlanTitleToPlus } from '@proton/payments-hooks/subscription/plusToPlusHelper';
import { useRegionalPricing } from '@proton/payments-hooks/ui/hooks/useRegionalPricing';
import { COUPON_CODES, CYCLE, PLANS } from '@proton/payments/core/constants';
import { isMainCurrency } from '@proton/payments/core/currencies';
import type { Currency } from '@proton/payments/core/interface';
import clsx from '@proton/utils/clsx';

import type { SUPPORTED_PRODUCTS } from '../interface';

interface Props {
    offerProduct: SUPPORTED_PRODUCTS;
    priceWithGradient?: boolean;
}

const ONE_DOLLAR = 100;

export const usePostSignupOneDollarPromotionPrice = ({ offerProduct, priceWithGradient = false }: Props) => {
    const { fetchPrice } = useRegionalPricing();
    const [currency, loadingCurrency] = useAutomaticCurrency();

    const [amount, setAmount] = useState<number>();

    const isMail = offerProduct === 'mail';
    const plan = isMail ? PLANS.MAIL : PLANS.DRIVE;

    useEffect(() => {
        const fetchRegionalPrice = async (curr: Currency) => {
            if (isMainCurrency(curr)) {
                setAmount(ONE_DOLLAR);
                return;
            }

            const result = await fetchPrice({
                data: {
                    Plans: { [plan]: 1 },
                    Currency: curr,
                    Cycle: CYCLE.MONTHLY,
                    CouponCode: isMail ? COUPON_CODES.TRYMAILPLUS0724 : COUPON_CODES.TRYDRIVEPLUS2024,
                },
                currency: curr,
            });

            setAmount(result);
        };

        if (!currency) {
            return;
        }

        void fetchRegionalPrice(currency);
    }, [currency, loadingCurrency]);

    const pricingTitle = amount ? (
        <Price currency={currency} key="monthlyAmount" className={clsx(priceWithGradient && 'fancy-gradient')}>
            {amount}
        </Price>
    ) : (
        <SkeletonLoader width="3em" key="monthlyLoader" />
    );

    const planName = getNormalizedPlanTitleToPlus(plan);

    return {
        planName,
        amountDue: amount,
        pricingTitle,
    };
};
