import { render, screen } from '@testing-library/react';

import { usePlans, usePlansWithOffer } from '@proton/account/plans/hooks';
import { PLANS } from '@proton/payments/core/constants';
import { getTestPlans } from '@proton/payments/testing/data-plans';
import { FREE_SUBSCRIPTION } from '@proton/shared/lib/payments/constants';
import { useFlag } from '@proton/unleash/useFlag';

import SubscribeAccount from './SubscribeAccount';

vi.mock('@proton/account/user/hooks', () => ({ useUser: () => [{ isFree: true, canPay: true, Role: 2 }] }));
vi.mock('@proton/account/subscription/hooks', () => ({
    useSubscription: () => [FREE_SUBSCRIPTION, false],
}));
vi.mock('@proton/account/plans/hooks', () => ({ usePlans: vi.fn(), usePlansWithOffer: vi.fn() }));
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({ useEntitlementCatalog: () => [{}, false] }));
vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: () => [{}, false] }));
vi.mock('@proton/payments-hooks/react-extensions/useMultiSubscriptionContext', () => ({
    useMultiSubscriptionContext: () => ({}),
}));
vi.mock('@proton/payments-hooks/react-extensions/usePaymentsApi', () => ({
    usePaymentsApi: () => ({ paymentsApi: {} }),
}));
vi.mock('@proton/payments/core/billing-address/load-initial-billing-address', () => ({
    loadInitialBillingAddress: () => Promise.resolve({ paymentStatus: {}, billingAddress: {} }),
}));
vi.mock('@proton/payments/core/subscription/purchase-eligibility', () => ({
    isCheckoutBlockedByStoreSubscriptions: () => false,
}));
vi.mock('@proton/components/hooks/useActiveBreakpoint', () => ({
    __esModule: true,
    default: () => ({ viewportWidth: {} }),
}));
vi.mock('@proton/unleash/useVariant', () => ({ useVariant: () => ({ name: 'A' }) }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: vi.fn() }));
vi.mock('@proton/shared/lib/user/helpers', () => ({ canPay: () => true }));
vi.mock('./getIsPromotionAlreadyApplied', () => ({ getIsPromotionAlreadyApplied: () => false }));
vi.mock('@proton/payments-ui/containers/payments/subscription/SubscriptionContainer', () => ({
    __esModule: true,
    default: ({
        coupon,
        offer,
        plans,
        cycle,
    }: {
        coupon?: string;
        offer?: string;
        plans: { ID: string }[];
        cycle?: number;
    }) => (
        <div data-testid="subscription-container">
            <span data-testid="cycle">{cycle ?? 'none'}</span>
            <span data-testid="coupon">{coupon ?? 'none'}</span>
            <span data-testid="offer">{offer ?? 'none'}</span>
            <span data-testid="plans">{plans.map(({ ID }) => ID).join(',')}</span>
        </div>
    ),
}));

const regularPlans = getTestPlans('CHF');
const offerPlans = regularPlans.map((plan) => ({ ...plan, ID: `offer-${plan.ID}` }));

const renderSubscribeAccount = (search: string) =>
    render(
        <SubscribeAccount
            app="proton-mail"
            searchParams={new URLSearchParams(search)}
            loader={<div data-testid="loader" />}
            layout={(children) => children}
            protonLogoScale={1}
        />
    );

beforeEach(() => {
    vi.mocked(usePlans).mockReturnValue([{ plans: regularPlans, freePlan: {} as any }, false]);
    vi.mocked(usePlansWithOffer)
        .mockReset()
        .mockImplementation((offer) => [offer ? { plans: offerPlans, freePlan: {} as any } : undefined, false]);
});

describe('SubscribeAccount', () => {
    it('loads the offer plans and passes the offer and the coupon on', async () => {
        vi.mocked(useFlag).mockReturnValue(true);

        renderSubscribeAccount(`?plan=${PLANS.MAIL}&offer=SUMMITDEAL&coupon=COUPON1`);

        expect(await screen.findByTestId('offer')).toHaveTextContent('SUMMITDEAL');
        expect(screen.getByTestId('coupon')).toHaveTextContent('COUPON1');
        expect(screen.getByTestId('plans')).toHaveTextContent(offerPlans.map(({ ID }) => ID).join(','));
        expect(usePlansWithOffer).toHaveBeenCalledWith('SUMMITDEAL');
    });

    it('keeps the coupon and the regular plans for a coupon-only link', async () => {
        vi.mocked(useFlag).mockReturnValue(true);

        renderSubscribeAccount(`?plan=${PLANS.MAIL}&coupon=COUPON1`);

        expect(await screen.findByTestId('coupon')).toHaveTextContent('COUPON1');
        expect(screen.getByTestId('offer')).toHaveTextContent('none');
        expect(screen.getByTestId('plans')).toHaveTextContent(regularPlans.map(({ ID }) => ID).join(','));
        expect(usePlansWithOffer).toHaveBeenCalledWith(undefined);
    });

    it('falls back to the regular plans without the offer when the plans with the offer fail to load', async () => {
        vi.mocked(useFlag).mockReturnValue(true);
        vi.mocked(usePlansWithOffer).mockReturnValue([undefined, false]);

        renderSubscribeAccount(`?plan=${PLANS.MAIL}&offer=SUMMITDEAL`);

        expect(await screen.findByTestId('offer')).toHaveTextContent('none');
        expect(screen.getByTestId('plans')).toHaveTextContent(regularPlans.map(({ ID }) => ID).join(','));
    });
});
