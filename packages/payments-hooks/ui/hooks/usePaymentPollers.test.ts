import { renderHook } from '@testing-library/react';

import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { CacheType } from '@proton/redux-utilities/interface';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';
import { buildUser } from '@proton/shared/testing/buildUser';

import { usePaymentPollers } from './usePaymentPollers';

const mockGetAllSubscriptions = vi.fn();
vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    __esModule: true,
    useGetAllSubscriptions: () => mockGetAllSubscriptions,
}));

const mockGetPaymentMethods = vi.fn();
vi.mock('@proton/account/paymentMethods/hooks', () => ({
    __esModule: true,
    useGetPaymentMethods: () => mockGetPaymentMethods,
}));

const mockGetUser = vi.fn();
vi.mock('@proton/account/user/hooks', () => ({
    __esModule: true,
    useGetUser: () => mockGetUser,
}));

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

it('should return all four polling factory methods', () => {
    const { result } = renderHook(() => usePaymentPollers());
    expect(result.current).toEqual({
        createSubscriptionPoller: expect.any(Function),
        createPaymentMethodsPoller: expect.any(Function),
        createCreditsPoller: expect.any(Function),
        createSubscriptionRenewEnabledPoller: expect.any(Function),
    });
});

describe('createSubscriptionPoller', () => {
    beforeEach(() => {
        mockGetUser.mockResolvedValue(buildUser());
    });

    it('should resolve true when subscription changes', async () => {
        const initial = [buildSubscription(undefined, { Amount: 100 })];
        const updated = [buildSubscription(undefined, { Amount: 200 })];
        mockGetAllSubscriptions.mockResolvedValueOnce(initial).mockResolvedValue(updated);

        const { result } = renderHook(() => usePaymentPollers());
        const pollSubscription = result.current.createSubscriptionPoller();
        const promise = pollSubscription();
        await vi.runAllTimersAsync();

        await expect(promise).resolves.toBe(true);
    });

    it('should resolve false when subscription stays the same', async () => {
        const initial = [buildSubscription(undefined, { Amount: 100 })];
        mockGetAllSubscriptions.mockResolvedValue(initial);

        const { result } = renderHook(() => usePaymentPollers());
        const pollSubscription = result.current.createSubscriptionPoller();
        const promise = pollSubscription();
        await vi.runAllTimersAsync();

        await expect(promise).resolves.toBe(false);
    });

    it('should detect nested changes via deep equality', async () => {
        const initial = [buildSubscription(undefined, { Plans: [] })];
        const updated = [buildSubscription(undefined, { Plans: [{ Name: 'mail2022' }] as any })];
        mockGetAllSubscriptions.mockResolvedValueOnce(initial).mockResolvedValue(updated);

        const { result } = renderHook(() => usePaymentPollers());
        const pollSubscription = result.current.createSubscriptionPoller();
        const promise = pollSubscription();
        await vi.runAllTimersAsync();

        await expect(promise).resolves.toBe(true);
    });

    it('should resolve true when a second subscription is added', async () => {
        const mailPlus = buildSubscription(PLANS.MAIL, { ID: 'mail' });
        const lumoPlus = buildSubscription(PLANS.LUMO, { ID: 'lumo' });
        mockGetAllSubscriptions.mockResolvedValueOnce([mailPlus]).mockResolvedValue([mailPlus, lumoPlus]);

        const { result } = renderHook(() => usePaymentPollers());
        const pollSubscription = result.current.createSubscriptionPoller();
        const promise = pollSubscription();
        await vi.runAllTimersAsync();

        await expect(promise).resolves.toBe(true);
    });

    it('should resolve true when only the second subscription changes', async () => {
        const mailPlus = buildSubscription(PLANS.MAIL, { ID: 'mail' });
        const lumoMonthly = buildSubscription(PLANS.LUMO, { ID: 'lumo', Cycle: CYCLE.MONTHLY });
        const lumoYearly = buildSubscription(PLANS.LUMO, { ID: 'lumo', Cycle: CYCLE.YEARLY });
        mockGetAllSubscriptions
            .mockResolvedValueOnce([mailPlus, lumoMonthly])
            .mockResolvedValue([mailPlus, lumoYearly]);

        const { result } = renderHook(() => usePaymentPollers());
        const pollSubscription = result.current.createSubscriptionPoller();
        const promise = pollSubscription();
        await vi.runAllTimersAsync();

        await expect(promise).resolves.toBe(true);
    });

    it('should pass CacheType.None to getAllSubscriptions for polling calls', async () => {
        const initial = [buildSubscription()];
        mockGetAllSubscriptions.mockResolvedValue(initial);

        const { result } = renderHook(() => usePaymentPollers());
        const pollSubscription = result.current.createSubscriptionPoller();
        void pollSubscription();
        await vi.runAllTimersAsync();

        expect(mockGetAllSubscriptions).toHaveBeenCalledWith({ cache: CacheType.None });
    });

    it('should keep polling without fetching the subscription while the user stays free', async () => {
        mockGetUser.mockResolvedValue(buildUser({ isFree: true }));
        mockGetAllSubscriptions
            .mockResolvedValueOnce([buildSubscription(undefined, { Amount: 100 })])
            .mockResolvedValue([buildSubscription(undefined, { Amount: 200 })]);

        const { result } = renderHook(() => usePaymentPollers());
        const pollSubscription = result.current.createSubscriptionPoller();
        const promise = pollSubscription();
        await vi.runAllTimersAsync();

        await expect(promise).resolves.toBe(false);
        expect(mockGetUser).toHaveBeenCalledWith({ cache: CacheType.None });
        expect(mockGetAllSubscriptions).not.toHaveBeenCalledWith({ cache: CacheType.None });
    });

    it('should force-fetch the subscription once the user upgrades from free to paid', async () => {
        mockGetUser.mockResolvedValueOnce(buildUser({ isFree: true })).mockResolvedValue(buildUser({ isFree: false }));
        mockGetAllSubscriptions
            .mockResolvedValueOnce([buildSubscription(undefined, { Amount: 100 })])
            .mockResolvedValue([buildSubscription(undefined, { Amount: 200 })]);

        const { result } = renderHook(() => usePaymentPollers());
        const pollSubscription = result.current.createSubscriptionPoller();
        const promise = pollSubscription();
        await vi.runAllTimersAsync();

        await expect(promise).resolves.toBe(true);
        expect(mockGetUser).toHaveBeenCalledWith({ cache: CacheType.None });
        expect(mockGetAllSubscriptions).toHaveBeenCalledWith({ cache: CacheType.None });
    });
});

describe('createPaymentMethodsPoller', () => {
    it('should resolve true when payment methods change', async () => {
        const initial = [{ ID: 'pm-1' }] as any;
        const updated = [{ ID: 'pm-1' }, { ID: 'pm-2' }] as any;
        mockGetPaymentMethods.mockResolvedValueOnce(initial).mockResolvedValue(updated);

        const { result } = renderHook(() => usePaymentPollers());
        const pollPaymentMethods = result.current.createPaymentMethodsPoller();
        const promise = pollPaymentMethods();
        await vi.runAllTimersAsync();

        await expect(promise).resolves.toBe(true);
    });

    it('should resolve false when payment methods stay the same', async () => {
        const initial = [{ ID: 'pm-1' }] as any;
        mockGetPaymentMethods.mockResolvedValue(initial);

        const { result } = renderHook(() => usePaymentPollers());
        const pollPaymentMethods = result.current.createPaymentMethodsPoller();
        const promise = pollPaymentMethods();
        await vi.runAllTimersAsync();

        await expect(promise).resolves.toBe(false);
    });

    it('should pass CacheType.None to getPaymentMethods for polling calls', async () => {
        const initial = [] as any;
        mockGetPaymentMethods.mockResolvedValue(initial);

        const { result } = renderHook(() => usePaymentPollers());
        const pollPaymentMethods = result.current.createPaymentMethodsPoller();
        void pollPaymentMethods();
        await vi.runAllTimersAsync();

        expect(mockGetPaymentMethods).toHaveBeenCalledWith({ cache: CacheType.None });
    });
});

describe('createCreditsPoller', () => {
    it('should resolve true when credits change', async () => {
        mockGetUser.mockResolvedValueOnce(buildUser({ Credit: 0 })).mockResolvedValue(buildUser({ Credit: 500 }));

        const { result } = renderHook(() => usePaymentPollers());
        const pollCredits = result.current.createCreditsPoller();
        const promise = pollCredits();
        await vi.runAllTimersAsync();

        await expect(promise).resolves.toBe(true);
    });

    it('should resolve false when credits stay the same', async () => {
        mockGetUser.mockResolvedValue(buildUser({ Credit: 0 }));

        const { result } = renderHook(() => usePaymentPollers());
        const pollCredits = result.current.createCreditsPoller();
        const promise = pollCredits();
        await vi.runAllTimersAsync();

        await expect(promise).resolves.toBe(false);
    });

    it('should pass CacheType.None to getUser for polling calls', async () => {
        mockGetUser.mockResolvedValue(buildUser());

        const { result } = renderHook(() => usePaymentPollers());
        const pollCredits = result.current.createCreditsPoller();
        void pollCredits();
        await vi.runAllTimersAsync();

        expect(mockGetUser).toHaveBeenCalledWith({ cache: CacheType.None });
    });
});

describe('createSubscriptionRenewEnabledPoller', () => {
    const pollRenewEnabled = async (subscriptionId: string) => {
        const { result } = renderHook(() => usePaymentPollers());
        const pollSubscriptionRenewEnabled = result.current.createSubscriptionRenewEnabledPoller(subscriptionId);
        const promise = pollSubscriptionRenewEnabled();
        await vi.runAllTimersAsync();
        return promise;
    };

    it('should resolve true when Renew becomes Enabled', async () => {
        mockGetAllSubscriptions
            .mockResolvedValueOnce([buildSubscription(PLANS.MAIL, { ID: 'mail', Renew: Renew.Disabled })])
            .mockResolvedValue([buildSubscription(PLANS.MAIL, { ID: 'mail', Renew: Renew.Enabled })]);

        await expect(pollRenewEnabled('mail')).resolves.toBe(true);
        expect(mockGetAllSubscriptions).toHaveBeenCalledWith({ cache: CacheType.None });
    });

    it('should resolve false when Renew stays Disabled', async () => {
        mockGetAllSubscriptions.mockResolvedValue([
            buildSubscription(PLANS.MAIL, { ID: 'mail', Renew: Renew.Disabled }),
        ]);

        await expect(pollRenewEnabled('mail')).resolves.toBe(false);
    });

    it('should wait for the given subscription when another one already renews', async () => {
        mockGetAllSubscriptions.mockResolvedValue([
            buildSubscription(PLANS.LUMO, { ID: 'lumo', Renew: Renew.Enabled }),
            buildSubscription(PLANS.MAIL, { ID: 'mail', Renew: Renew.Disabled }),
        ]);

        await expect(pollRenewEnabled('mail')).resolves.toBe(false);
    });

    it('should resolve true when the given second subscription renews', async () => {
        mockGetAllSubscriptions.mockResolvedValue([
            buildSubscription(PLANS.LUMO, { ID: 'lumo', Renew: Renew.Disabled }),
            buildSubscription(PLANS.MAIL, { ID: 'mail', Renew: Renew.Enabled }),
        ]);

        await expect(pollRenewEnabled('mail')).resolves.toBe(true);
    });
});
