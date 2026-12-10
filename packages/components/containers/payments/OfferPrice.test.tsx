import { render, screen } from '@testing-library/react';

import { usePaymentsPreloaded } from '@proton/payments-hooks/ui/context/paymentsContext';
import { COUPON_CODES, CYCLE, PLANS } from '@proton/payments/core/constants';
import type { SubscriptionEstimation } from '@proton/payments/core/subscription/interface';

import { OfferPrice } from './OfferPrice';

vi.mock('@proton/payments-hooks/ui/context/paymentsContext', () => ({
    usePaymentsPreloaded: vi.fn(),
}));

const FALLBACK_AMOUNT = 499;
const PROMO_AMOUNT = 100;

const mockPayments = (checkResult: Partial<SubscriptionEstimation> | null) => {
    vi.mocked(usePaymentsPreloaded).mockReturnValue({
        initialized: true,
        preloaded: true,
        getPrice: () => (checkResult ? { checkResult, checkoutUi: { withDiscountPerMonth: PROMO_AMOUNT } } : null),
        getPriceOrFallback: () => ({ checkResult: {}, checkoutUi: { withDiscountPerMonth: FALLBACK_AMOUNT } }),
        checkMultiplePlans: vi.fn().mockResolvedValue([]),
        isGroupChecked: () => true,
        isGroupLoading: () => false,
    } as any);
};

const getOfferPrice = ({
    coupon = COUPON_CODES.TRYMAILPLUS0724,
    couponAppliedSuffix = 'for the first month',
}: { coupon?: string; couponAppliedSuffix?: string } = {}) => (
    <OfferPrice
        planToCheck={{ planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.MONTHLY, currency: 'USD', coupon }}
        suffix="/month"
        couponAppliedSuffix={couponAppliedSuffix}
    />
);

const renderOfferPrice = (props: Parameters<typeof getOfferPrice>[0] = {}) => render(getOfferPrice(props));

describe('OfferPrice', () => {
    it('shows the coupon suffix and the discounted monthly amount when the check applied the coupon', () => {
        mockPayments({ Coupon: { Code: COUPON_CODES.TRYMAILPLUS0724 } as any });
        const { container } = renderOfferPrice();

        expect(screen.getByText('for the first month')).toBeInTheDocument();
        expect(screen.queryByText('/month')).not.toBeInTheDocument();
        expect(container).toHaveTextContent('$1');
    });

    it.each([
        { name: 'has no coupon', checkResult: { Coupon: null } },
        { name: 'has a different coupon', checkResult: { Coupon: { Code: 'OTHERCOUPON' } } },
        {
            name: 'has an error',
            checkResult: { Coupon: { Code: COUPON_CODES.TRYMAILPLUS0724 }, error: new Error('error') },
        },
        { name: 'is optimistic', checkResult: { Coupon: { Code: COUPON_CODES.TRYMAILPLUS0724 }, optimistic: true } },
    ])('keeps the given suffix when the check $name', ({ checkResult }) => {
        mockPayments(checkResult as any);
        renderOfferPrice();

        expect(screen.getByText('/month')).toBeInTheDocument();
        expect(screen.queryByText('for the first month')).not.toBeInTheDocument();
    });

    it("keeps the given suffix when couponAppliedSuffix isn't passed", () => {
        mockPayments({ Coupon: { Code: COUPON_CODES.TRYMAILPLUS0724 } as any });
        render(
            <OfferPrice
                planToCheck={{
                    planIDs: { [PLANS.MAIL]: 1 },
                    cycle: CYCLE.MONTHLY,
                    currency: 'USD',
                    coupon: COUPON_CODES.TRYMAILPLUS0724,
                }}
                suffix="/month"
            />
        );

        expect(screen.getByText('/month')).toBeInTheDocument();
    });
});
