import { renderHook } from '@testing-library/react';

import { usePayments } from '@proton/payments-hooks/ui/context/paymentsContext';
import { usePaymentFacade } from '@proton/payments-ui/client-extensions/usePaymentFacade';
import { CYCLE, PLANS } from '@proton/payments/core/constants';

import useSubscriptionCheckout from './useSubscriptionCheckout';

vi.mock('@proton/account/appName', () => ({ useAppName: () => 'proton-account-lite' }));
vi.mock('@proton/account/user/hooks', () => ({ useUser: () => [{ Credit: 0 }] }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => vi.fn() }));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification: vi.fn() }) }));
vi.mock('@proton/calendar/calendars/hooks', () => ({ useGetCalendars: () => vi.fn() }));
vi.mock('@proton/components/components/modalTwo/useModalTwo', () => ({ useModalTwoPromise: () => [null, vi.fn()] }));
vi.mock('@proton/components/containers/payments/DefaultPaymentMethodMessage', () => ({
    changeDefaultPaymentMethodBeforePayment: vi.fn(),
}));
vi.mock('@proton/components/containers/payments/subscription/cancelSubscription/useCancelSubscriptionFlow', () => ({
    useCancelSubscriptionFlow: () => ({ cancelSubscriptionModals: null, cancelSubscription: vi.fn() }),
}));
vi.mock('@proton/components/hooks/useEventManager', () => ({
    __esModule: true,
    default: () => ({ start: vi.fn(), stop: vi.fn() }),
}));
vi.mock('@proton/payments-hooks/ui/context/paymentsContext', () => ({ usePayments: vi.fn() }));
vi.mock('@proton/payments-hooks/ui/hooks/usePaymentPollers', () => ({
    usePaymentPollers: () => ({ createSubscriptionPoller: () => () => Promise.resolve() }),
}));
vi.mock('@proton/payments-ui/client-extensions/usePaymentFacade', () => ({ usePaymentFacade: vi.fn() }));
vi.mock('@proton/payments-ui/containers/payments/subscription/modal-components/SubscriptionCheckout', () => ({
    useAvailableCurrenciesForPlan: () => [],
}));
vi.mock('@proton/shared/lib/calendar/plans', () => ({
    getShouldCalendarPreventSubscripitionChange: () => Promise.resolve(false),
}));

type PaymentsValue = ReturnType<typeof usePayments>;
type FacadeParams = Parameters<typeof usePaymentFacade>[0];

const subscribeWith = async ({
    coupon,
    offer,
    gift,
    offerApplied = true,
}: {
    coupon?: string;
    offer?: string;
    gift?: string;
    offerApplied?: boolean;
}) => {
    vi.mocked(usePayments).mockReturnValue({
        checkoutUi: { planName: PLANS.MAIL, planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.YEARLY, currency: 'CHF' },
        checkResult: {
            AmountDue: 100,
            Coupon: coupon ? { Code: coupon } : null,
            OfferName: offer && offerApplied ? offer : null,
            requestData: { Offer: offer },
        },
        coupon: coupon ?? gift,
        plans: [],
        plansMap: {},
    } as unknown as PaymentsValue);
    vi.mocked(usePaymentFacade).mockReturnValue({ methods: { savedMethods: [] } } as any);

    renderHook(() =>
        useSubscriptionCheckout({ onStepChange: vi.fn(), onSubscribed: vi.fn(), onUnsubscribed: vi.fn() })
    );

    const { onChargeable } = vi.mocked(usePaymentFacade).mock.lastCall![0] as FacadeParams;
    const subscribe = vi.fn().mockResolvedValue(undefined);
    await onChargeable!({ subscribe } as any, { paymentProcessorType: 'card', source: 'card' } as any);

    return subscribe.mock.calls[0][0];
};

describe('useSubscriptionCheckout', () => {
    it('subscribes with the checked offer and no codes', async () => {
        const subscriptionData = await subscribeWith({ offer: 'SUMMITDEAL' });

        expect(subscriptionData.Offer).toBe('SUMMITDEAL');
        expect(subscriptionData.Codes).toEqual([]);
    });

    it('subscribes without the offer when the check did not apply it', async () => {
        const subscriptionData = await subscribeWith({ offer: 'SUMMITDEAL', offerApplied: false });

        expect(subscriptionData.Offer).toBeUndefined();
    });

    it('subscribes with the coupon when there is no offer', async () => {
        const subscriptionData = await subscribeWith({ coupon: 'COUPON1' });

        expect(subscriptionData.Offer).toBeUndefined();
        expect(subscriptionData.Codes).toEqual(['COUPON1']);
    });

    it('does not send the coupon as a gift code when the check result is not a gift', async () => {
        const subscriptionData = await subscribeWith({ gift: 'GIFT1' });

        expect(subscriptionData.Codes).toEqual([]);
    });
});
