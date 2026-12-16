import type { ReactNode } from 'react';

import { act, render, waitFor } from '@testing-library/react';

import { getModelState } from '@proton/account/testing/getModelState';
import { getStoreWrapper } from '@proton/payments-hooks/testing/renderWithProviders';
import { type PaymentsContextType, usePayments } from '@proton/payments-hooks/ui/context/paymentsContext';
import { PAYMENTS_API_ERROR_CODES } from '@proton/payments/core/api-error-codes';
import { queryPlans } from '@proton/payments/core/api/api';
import type { BillingAddressExtraProperties } from '@proton/payments/core/billing-address/billing-address';
import { ADDON_NAMES, COUPON_CODES, CYCLE, PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import type { PaymentStatus } from '@proton/payments/core/interface';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import { GUARD_ERROR_CODES, type GuardError } from '@proton/payments/core/subscription/guard';
import type { Subscription, SubscriptionEstimation } from '@proton/payments/core/subscription/interface';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import {
    buildLumoSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { SubscriptionMode } from '@proton/shared/lib/payments/subscription/constants';
import { addApiMock, addApiResolver, apiMock } from '@proton/test-api/vitest/api';
import { useFlag } from '@proton/unleash/useFlag';
import isTruthy from '@proton/utils/isTruthy';

import { useBillingAddress } from '../billing-address/hooks/useBillingAddress';
import { PaymentsContextProvider } from './PaymentContext';

const checkSubscription = vi.fn();
// The checks go through the real payments api, to the mocked endpoint
addApiMock('payments/v5/subscription/check', ({ data, signal, silence }) =>
    checkSubscription(data, { signal, silence })
);

const createNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification }),
}));

const unleashClient = { offersEnabled: true, isReady: () => true, isEnabled: () => unleashClient.offersEnabled };

vi.mock('@unleash/proxy-client-react', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useUnleashClient: () => unleashClient,
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: vi.fn().mockReturnValue(false),
}));

const guardError: GuardError = { Code: GUARD_ERROR_CODES.TOO_LITTLE_SPACE, Message: 'raw' };

const buildCheckResult = (overrides: Partial<SubscriptionEstimation> = {}): SubscriptionEstimation =>
    ({
        Amount: 11988,
        AmountDue: 11988,
        Currency: 'CHF',
        Cycle: 12,
        Proration: 0,
        CouponDiscount: 0,
        Credit: 0,
        Coupon: null,
        Gift: 0,
        Taxes: [],
        TaxInclusive: 1,
        PeriodEnd: 0,
        RenewCycle: 12,
        SubscriptionMode: 0,
        BaseRenewAmount: null,
        RenewDiscount: 0,
        optimistic: false,
        requestData: { Plans: { [PLANS.VPN2024]: 1 }, Currency: 'CHF', Cycle: 12 },
        GuardResult: [],
        ...overrides,
    }) as unknown as SubscriptionEstimation;

const createDeferred = <T,>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => {
        resolve = res;
    });
    return { promise, resolve };
};

const applyingRequestedCoupon = (data: { Codes?: string[] }) =>
    buildCheckResult({
        Coupon: data.Codes?.[0] ? { Code: data.Codes[0], Description: '', MaximumRedemptionsPerUser: null } : null,
    });

/** Mimics the real api client: a request whose signal gets aborted rejects instead of resolving. */
const respondWith = (signal: AbortSignal | undefined, result: Promise<SubscriptionEstimation>) =>
    new Promise<SubscriptionEstimation>((resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        result.then(resolve, reject);
    });

const driveYearly = { planIDs: { [PLANS.DRIVE]: 1 }, cycle: CYCLE.YEARLY, currency: 'CHF' as const };
const vpnYearly = { planIDs: { [PLANS.VPN2024]: 1 }, cycle: CYCLE.YEARLY, currency: 'CHF' as const };
const vpnTwoYears = { ...vpnYearly, cycle: CYCLE.TWO_YEARS };

const getSubscriptionState = (subscription: Subscription) => ({
    ...getModelState(subscription),
    meta: { fetchedAt: 0, fetchedEphemeral: undefined, type: 1 },
});

const currentSubscriptionState = getSubscriptionState(
    buildSubscription({ planName: PLANS.DRIVE, cycle: CYCLE.YEARLY, currency: 'CHF' })
);

const renderContext = ({
    withGuards,
    subscriptionState = currentSubscriptionState,
    plans = getLongTestPlans('CHF'),
    entitlementCatalog,
    paymentStatus,
    billingDetails,
    offer,
    onRender,
    children,
}: {
    withGuards?: boolean;
    paymentStatus?: PaymentStatus;
    billingDetails?: BillingAddressExtraProperties;
    offer?: string;
    subscriptionState?: ReturnType<typeof getSubscriptionState>;
    plans?: Plan[];
    entitlementCatalog?: EntitlementCatalog;
    /** Reads the context while rendering, as a consumer does */
    onRender?: (context: PaymentsContextType) => void;
    children?: ReactNode;
} = {}) => {
    const contextRef: { current: PaymentsContextType | undefined } = { current: undefined };

    const Probe = () => {
        contextRef.current = usePayments();
        onRender?.(contextRef.current);
        return null;
    };

    const { Wrapper } = getStoreWrapper({
        preloadedState: {
            plans: getModelState({ plans, freePlan: FREE_PLAN }),
            subscription: subscriptionState,
            ...(entitlementCatalog && { entitlementCatalog: getModelState(entitlementCatalog) }),
            ...(paymentStatus && { paymentStatus: getModelState(paymentStatus) }),
        },
    });

    render(
        <Wrapper>
            <PaymentsContextProvider
                preload={!!offer}
                offer={offer}
                withGuards={withGuards}
                billingDetails={billingDetails}
            >
                <Probe />
                {children}
            </PaymentsContextProvider>
        </Wrapper>
    );

    const getContext = () => contextRef.current!;

    return {
        select: (planToCheck: Parameters<PaymentsContextType['selectNewPlan']>[0]) =>
            act(() =>
                getContext()
                    .selectNewPlan(planToCheck)
                    .then(undefined, () => undefined)
            ),
        getContext,
    };
};

const sentData = () => checkSubscription.mock.calls.map(([data]) => data);
/** The checks of the prices shown next to the selection, which are sent silently */
const multiCheckedData = () => checkSubscription.mock.calls.filter(([, { silence }]) => silence).map(([data]) => data);

describe('PaymentsContext subscription guards', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        checkSubscription.mockImplementation((_data, { signal } = {}) =>
            respondWith(signal, Promise.resolve(buildCheckResult()))
        );
    });

    it('does not send ValidateGuards when the provider did not opt in', async () => {
        const { select } = renderContext();

        await select(vpnYearly);

        expect(sentData()[0]).not.toHaveProperty('ValidateGuards', true);
    });

    it('sends ValidateGuards once when a paid subscriber settles on a different selection', async () => {
        const { select } = renderContext({ withGuards: true });

        await select(vpnYearly);

        expect(sentData()).toHaveLength(1);
        expect(sentData()[0]).toMatchObject({ ValidateGuards: true });
    });

    it('sends no check at all when the selection equals the current subscription', async () => {
        const { select } = renderContext({ withGuards: true });

        await select(driveYearly);

        expect(sentData()).toHaveLength(0);
    });

    it('exposes the guard errors next to the pricing from the same response', async () => {
        checkSubscription.mockResolvedValue(buildCheckResult({ GuardResult: [guardError], AmountDue: 4242 }));
        const { select, getContext } = renderContext({ withGuards: true });

        await select(vpnYearly);

        expect(getContext().checkResult.GuardResult).toEqual([guardError]);
        expect(getContext().checkResult.AmountDue).toBe(4242);
    });

    it('clears the stale guard errors synchronously when the selection changes, before the new response lands', async () => {
        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        const { select, getContext } = renderContext({ withGuards: true });
        await select(vpnYearly);
        expect(getContext().checkResult.GuardResult).toEqual([guardError]);

        const pending = createDeferred<SubscriptionEstimation>();
        checkSubscription.mockImplementationOnce((_data, { signal } = {}) => respondWith(signal, pending.promise));
        let selection!: Promise<unknown>;
        act(() => {
            selection = getContext().selectNewPlan(vpnTwoYears);
        });

        expect(getContext().checkResult.GuardResult).toEqual([]);
        expect(sentData()[1]).toMatchObject({ ValidateGuards: true, Cycle: CYCLE.TWO_YEARS });

        await act(async () => {
            pending.resolve(buildCheckResult());
            await selection;
        });
        expect(getContext().checkResult.GuardResult).toEqual([]);
    });

    it('shows the new guard errors after switching from a passing selection to a blocked one', async () => {
        const { select, getContext } = renderContext({ withGuards: true });
        await select(vpnYearly);
        expect(getContext().checkResult.GuardResult).toEqual([]);

        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        await select(vpnTwoYears);

        expect(getContext().checkResult.GuardResult).toEqual([guardError]);
    });

    it('keeps the guard verdict and skips validation on a passive re-check of the same selection', async () => {
        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        const { select, getContext } = renderContext({ withGuards: true });
        await select(vpnYearly);

        await select({ ...vpnYearly, currency: 'EUR' });

        expect(sentData()[1].ValidateGuards).toBeFalsy();
        expect(getContext().checkResult.GuardResult).toEqual([guardError]);
    });

    it('validates again when returning to a previously guarded selection through the current subscription', async () => {
        const { select, getContext } = renderContext({ withGuards: true });
        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        await select(vpnYearly);
        await select(driveYearly);
        expect(getContext().checkResult.GuardResult ?? []).toEqual([]);

        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        await select(vpnYearly);

        expect(sentData().filter((data) => data.ValidateGuards === true)).toHaveLength(2);
        expect(getContext().checkResult.GuardResult).toEqual([guardError]);
    });

    it('only displays the latest response when selections change rapidly', async () => {
        const first = createDeferred<SubscriptionEstimation>();
        const second = createDeferred<SubscriptionEstimation>();
        checkSubscription
            .mockImplementationOnce((_data, { signal } = {}) => respondWith(signal, first.promise))
            .mockImplementationOnce((_data, { signal } = {}) => respondWith(signal, second.promise));
        const { getContext } = renderContext({ withGuards: true });

        let firstSelection!: Promise<unknown>;
        let secondSelection!: Promise<unknown>;
        act(() => {
            firstSelection = getContext()
                .selectNewPlan(vpnYearly)
                .catch(() => undefined);
            secondSelection = getContext()
                .selectNewPlan(vpnTwoYears)
                .catch(() => undefined);
        });

        await act(async () => {
            second.resolve(buildCheckResult({ GuardResult: [] }));
            first.resolve(buildCheckResult({ GuardResult: [guardError] }));
            await Promise.all([firstSelection, secondSelection]);
        });

        expect(getContext().checkResult.GuardResult).toEqual([]);
    });

    it('validates again when a passive re-check (coupon change) cancels a pending validating check', async () => {
        const pending = createDeferred<SubscriptionEstimation>();
        checkSubscription
            .mockImplementationOnce((_data, { signal } = {}) => respondWith(signal, pending.promise))
            .mockImplementationOnce((_data, { signal } = {}) =>
                respondWith(signal, Promise.resolve(buildCheckResult({ GuardResult: [guardError] })))
            );
        const { getContext } = renderContext({ withGuards: true });

        let validatingSelection!: Promise<unknown>;
        let couponSelection!: Promise<unknown>;
        act(() => {
            validatingSelection = getContext()
                .selectNewPlan(vpnYearly)
                .catch(() => undefined);
            couponSelection = getContext()
                .selectNewPlan({ ...vpnYearly, coupon: 'GIFT' })
                .catch(() => undefined);
        });
        await act(async () => {
            await Promise.all([validatingSelection, couponSelection]);
        });

        expect(sentData()[1]).toMatchObject({ ValidateGuards: true });
        expect(getContext().checkResult.GuardResult).toEqual([guardError]);
    });

    it('validates again when returning to a guarded selection while another validation is pending', async () => {
        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        const { select, getContext } = renderContext({ withGuards: true });
        await select(vpnYearly);

        const pending = createDeferred<SubscriptionEstimation>();
        checkSubscription
            .mockImplementationOnce((_data, { signal } = {}) => respondWith(signal, pending.promise))
            .mockImplementationOnce((_data, { signal } = {}) =>
                respondWith(signal, Promise.resolve(buildCheckResult({ GuardResult: [guardError] })))
            );
        let twoYearsSelection!: Promise<unknown>;
        let backToYearlySelection!: Promise<unknown>;
        act(() => {
            twoYearsSelection = getContext()
                .selectNewPlan(vpnTwoYears)
                .catch(() => undefined);
            backToYearlySelection = getContext()
                .selectNewPlan(vpnYearly)
                .catch(() => undefined);
        });
        await act(async () => {
            await Promise.all([twoYearsSelection, backToYearlySelection]);
        });

        expect(sentData()[2]).toMatchObject({ ValidateGuards: true, Cycle: CYCLE.YEARLY });
        expect(getContext().checkResult.GuardResult).toEqual([guardError]);
    });

    it('validates again after a validating check answered with a frontend-built optimistic result', async () => {
        checkSubscription.mockResolvedValueOnce(buildCheckResult({ optimistic: true, GuardResult: undefined }));
        const { select, getContext } = renderContext({ withGuards: true });
        await select(vpnYearly);

        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        await select({ ...vpnYearly, coupon: 'GIFT' });

        expect(sentData()[1]).toMatchObject({ ValidateGuards: true });
        expect(getContext().checkResult.GuardResult).toEqual([guardError]);
    });

    it.each([
        ['a free plan', { ...vpnYearly, planIDs: {} }],
        ['the current subscription', driveYearly],
    ])('drops a pending check when the user switches to %s', async (_case, nextSelection) => {
        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        const { select, getContext } = renderContext({ withGuards: true });
        await select(vpnYearly);

        const pending = createDeferred<SubscriptionEstimation>();
        checkSubscription.mockImplementationOnce((_data, { signal } = {}) => respondWith(signal, pending.promise));
        let passiveSelection!: Promise<unknown>;
        act(() => {
            passiveSelection = getContext()
                .selectNewPlan({ ...vpnYearly, currency: 'EUR' })
                .catch(() => undefined);
        });
        await select(nextSelection);
        await act(async () => {
            pending.resolve(buildCheckResult({ AmountDue: 4242 }));
            await passiveSelection;
        });

        expect(getContext().checkResult.AmountDue).not.toBe(4242);
        expect(getContext().checkResult.GuardResult ?? []).toEqual([]);
        expect(getContext().loading).toBe(false);
    });

    it('carries the guard verdict forward without changing the API response object', async () => {
        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        const { select, getContext } = renderContext({ withGuards: true });
        await select(vpnYearly);

        const passiveResponse = buildCheckResult();
        checkSubscription.mockResolvedValueOnce(passiveResponse);
        await select({ ...vpnYearly, currency: 'EUR' });

        expect(getContext().checkResult.GuardResult).toEqual([guardError]);
        expect(passiveResponse.GuardResult).toEqual([]);
    });

    it('keeps the guard verdict when a passive re-check fails and the next one succeeds', async () => {
        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        const { select, getContext } = renderContext({ withGuards: true });
        await select(vpnYearly);

        checkSubscription.mockRejectedValueOnce(new Error('network down'));
        await select({ ...vpnYearly, currency: 'EUR' });
        await select({ ...vpnYearly, currency: 'USD' });

        expect(sentData()[2].ValidateGuards).toBeFalsy();
        expect(getContext().checkResult.GuardResult).toEqual([guardError]);
    });

    it('leaves no guard verdict and does not throw when the check fails, so the user can retry', async () => {
        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        const { select, getContext } = renderContext({ withGuards: true });
        await select(vpnYearly);

        checkSubscription.mockRejectedValueOnce(new Error('network down'));
        await select(vpnTwoYears);
        expect(getContext().checkResult.GuardResult ?? []).toEqual([]);

        checkSubscription.mockResolvedValueOnce(buildCheckResult({ GuardResult: [guardError] }));
        await select(vpnTwoYears);

        expect(sentData()[2]).toMatchObject({ ValidateGuards: true });
        expect(getContext().checkResult.GuardResult).toEqual([guardError]);
    });
});

describe('PaymentsContext currency for the selection', () => {
    const webMailPlusInUsdState = getSubscriptionState(
        buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'USD' })
    );
    const lumoMonthlyInChf = { planIDs: { [PLANS.LUMO]: 1 }, cycle: CYCLE.MONTHLY, currency: 'CHF' as const };

    const renderWithWebMailPlusInUsd = () =>
        renderContext({
            subscriptionState: webMailPlusInUsdState,
            plans: [...getLongTestPlans('CHF'), ...getLongTestPlans('USD')],
            entitlementCatalog: multiSubscriptionTestCatalog,
        });

    beforeEach(() => {
        vi.clearAllMocks();
        checkSubscription.mockImplementation((data, { signal } = {}) =>
            respondWith(signal, Promise.resolve(buildCheckResult({ Currency: data.Currency })))
        );
    });

    afterEach(() => {
        vi.mocked(useFlag).mockReturnValue(false);
    });

    it('checks Lumo added next to web Mail Plus in the Mail Plus currency', async () => {
        vi.mocked(useFlag).mockImplementation((flag) => flag === 'LumoMultiSubscriptions');
        const { select } = renderWithWebMailPlusInUsd();

        await select(lumoMonthlyInChf);

        expect(sentData()[0]).toEqual(expect.objectContaining({ Plans: { [PLANS.LUMO]: 1 }, Currency: 'USD' }));
    });

    it('checks in the requested currency with the flag off', async () => {
        const { select } = renderWithWebMailPlusInUsd();

        await select(lumoMonthlyInChf);

        expect(sentData()[0]).toEqual(expect.objectContaining({ Plans: { [PLANS.LUMO]: 1 }, Currency: 'CHF' }));
    });
});

const paymentStatus = {
    CountryCode: 'DE',
    State: null,
    VendorStates: { Card: true, Paypal: true, Apple: true, Cash: true, Bitcoin: true, Google: true },
} as unknown as PaymentStatus;

describe('PaymentsContext VAT number', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        checkSubscription.mockImplementation((data, { signal } = {}) =>
            respondWith(signal, Promise.resolve(buildCheckResult({ Currency: data.Currency })))
        );
    });

    const initialize = (getContext: () => PaymentsContextType, vatNumber?: string) =>
        act(() =>
            getContext().initialize({
                api: apiMock,
                planToCheck: { planIDs: vpnYearly.planIDs, cycle: vpnYearly.cycle },
                paramCurrency: 'CHF',
                vatNumber,
                telemetryContext: 'other',
                product: 'proton-vpn-settings',
            })
        );

    it('includes the VAT number given on initialization in the first check', async () => {
        const { getContext } = renderContext({ paymentStatus });

        await initialize(getContext, 'DE123456789');

        expect(sentData()[0]).toEqual(expect.objectContaining({ VatId: 'DE123456789' }));
        expect(getContext().vatNumber).toBe('DE123456789');
    });

    it('fills in the billing address with the details given, from the first render on, without sending them in checks', async () => {
        const { getContext } = renderContext({
            paymentStatus,
            billingDetails: { Company: 'Acme', FirstName: 'Ada', City: undefined },
        });
        // A billing form reads its initial address once, before the prices load
        expect(getContext().billingAddress).toEqual(expect.objectContaining({ Company: 'Acme', FirstName: 'Ada' }));

        await initialize(getContext);

        expect(getContext().billingAddress).toEqual(
            expect.objectContaining({ CountryCode: 'DE', Company: 'Acme', FirstName: 'Ada' })
        );
        // A price check only needs where the user pays from
        expect(sentData()[0].BillingAddress).not.toHaveProperty('Company');
        expect(sentData()[0].BillingAddress).not.toHaveProperty('FirstName');
        // A missing detail isn't added as an empty field, which the subscription rejects
        expect(getContext().billingAddress).not.toHaveProperty('City');

        // What the user types in the billing form wins over the link's details
        act(() => {
            getContext().selectFullBillingAddress({ CountryCode: 'DE', State: null, Company: 'Typed' });
        });
        await waitFor(() =>
            expect(getContext().billingAddress).toEqual(expect.objectContaining({ Company: 'Typed', FirstName: 'Ada' }))
        );
    });

    it('checks the available plans along with the selection, each with its own coupon', async () => {
        const pending = createDeferred<SubscriptionEstimation>();
        checkSubscription.mockImplementation((data, { signal, silence } = {}) =>
            respondWith(signal, silence ? Promise.resolve(applyingRequestedCoupon(data)) : pending.promise)
        );
        const { getContext } = renderContext({ paymentStatus });

        let initialized = false;
        const initializing = getContext()
            .initialize({
                api: apiMock,
                planToCheck: { planIDs: vpnYearly.planIDs, cycle: vpnYearly.cycle, coupon: 'SELECTION' },
                availablePlans: [
                    { planIDs: vpnTwoYears.planIDs, cycle: vpnTwoYears.cycle },
                    { planIDs: { [PLANS.VPN_PASS_BUNDLE]: 1 }, cycle: CYCLE.YEARLY, coupon: 'OWN' },
                    { planIDs: { [PLANS.VPN_PASS_BUNDLE]: 1 }, cycle: CYCLE.TWO_YEARS, coupon: undefined },
                ],
                paramCurrency: 'CHF',
                telemetryContext: 'other',
                product: 'proton-vpn-settings',
            })
            .then(() => {
                initialized = true;
            });

        await waitFor(() => expect(multiCheckedData()).toHaveLength(3));
        // The selection's check is still pending
        expect(initialized).toBe(false);
        // Without a coupon of its own, a plan gets the selection's; with one, that one; with none, its automatic one
        expect(multiCheckedData().map((data) => data.Codes)).toEqual([['SELECTION'], ['OWN'], ['VPNPASSINTRO2026']]);

        await act(async () => {
            pending.resolve(buildCheckResult());
            await initializing;
        });
        expect(initialized).toBe(true);
    });

    it('leaves the selection out of the available plans, as its own check caches its price', async () => {
        checkSubscription.mockImplementation((data, { signal } = {}) =>
            respondWith(signal, Promise.resolve(applyingRequestedCoupon(data)))
        );
        const { getContext } = renderContext({ paymentStatus });

        await act(() =>
            getContext().initialize({
                api: apiMock,
                planToCheck: { planIDs: vpnYearly.planIDs, cycle: vpnYearly.cycle, coupon: 'SELECTION' },
                availablePlans: [
                    { planIDs: vpnYearly.planIDs, cycle: vpnYearly.cycle },
                    { planIDs: vpnTwoYears.planIDs, cycle: vpnTwoYears.cycle },
                ],
                paramCurrency: 'CHF',
                telemetryContext: 'other',
                product: 'proton-vpn-settings',
            })
        );

        expect(multiCheckedData().map((data) => data.Cycle)).toEqual([CYCLE.TWO_YEARS]);
    });

    it('starts a plan with a minimum seat count at that minimum', async () => {
        const { getContext } = renderContext({ paymentStatus });

        await act(() =>
            getContext().initialize({
                api: apiMock,
                planToCheck: { planIDs: { [PLANS.PASS_PRO]: 1 }, cycle: CYCLE.YEARLY },
                paramCurrency: 'CHF',
                telemetryContext: 'other',
                product: 'proton-pass',
            })
        );

        expect(sentData()[0].Plans).toEqual({ [PLANS.PASS_PRO]: 1, [ADDON_NAMES.MEMBER_PASS_PRO]: 2 });
        expect(getContext().selectedPlan.planIDs).toEqual({ [PLANS.PASS_PRO]: 1, [ADDON_NAMES.MEMBER_PASS_PRO]: 2 });
    });

    it('renders again once multiple plans are checked, so the prices found in the cache show', async () => {
        const planToCheck = { ...vpnTwoYears, coupon: 'COUPON' };
        const renderedAmounts: (number | undefined)[] = [];
        const { getContext } = renderContext({
            paymentStatus,
            onRender: (context) => renderedAmounts.push(context.getPrice(planToCheck)?.checkResult.AmountDue),
        });
        await initialize(getContext);
        expect(renderedAmounts.at(-1)).toBeUndefined();

        checkSubscription.mockImplementation((data, { signal } = {}) =>
            respondWith(signal, Promise.resolve(buildCheckResult({ Cycle: data.Cycle, AmountDue: 4242 })))
        );
        await act(() => getContext().checkMultiplePlans([planToCheck]));

        expect(renderedAmounts.at(-1)).toBe(4242);
    });

    it('prices a plan without a coupon from its last check, and from its list price before', async () => {
        const { getContext } = renderContext({ paymentStatus });
        await initialize(getContext);
        expect(getContext().getPrice(vpnTwoYears)?.checkResult.optimistic).toBe(true);

        const Taxes = [{ Name: 'VAT', Rate: 8.1, Amount: 54 }];
        checkSubscription.mockImplementation((data, { signal } = {}) =>
            respondWith(signal, Promise.resolve(buildCheckResult({ Cycle: data.Cycle, AmountDue: 4242, Taxes })))
        );
        await act(() => getContext().selectNewPlan(vpnTwoYears));

        expect(getContext().getPrice(vpnTwoYears)?.checkResult).toEqual(
            expect.objectContaining({ AmountDue: 4242, Taxes })
        );
    });
});

describe('PaymentsContext changes made while a check runs', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        checkSubscription.mockImplementation((data, { signal } = {}) =>
            respondWith(signal, Promise.resolve(buildCheckResult({ Currency: data.Currency, Cycle: data.Cycle })))
        );
    });

    /** The next check runs until a newer change aborts it */
    const holdNextCheck = () =>
        checkSubscription.mockImplementationOnce((_data, { signal } = {}) =>
            respondWith(signal, createDeferred<SubscriptionEstimation>().promise)
        );

    it('keeps a cycle change when the billing country changes before its check returns', async () => {
        const { select, getContext } = renderContext({ paymentStatus });
        await select(vpnYearly);

        holdNextCheck();
        act(() => {
            void getContext()
                .selectCycle(CYCLE.TWO_YEARS)
                .catch(() => undefined);
            getContext().selectFullBillingAddress({ CountryCode: 'FR', State: null });
        });

        await waitFor(() => expect(getContext().billingAddress.CountryCode).toBe('FR'));
        expect(getContext().selectedPlan.cycle).toBe(CYCLE.TWO_YEARS);
        expect(sentData().at(-1)).toMatchObject({ Cycle: CYCLE.TWO_YEARS, BillingAddress: { CountryCode: 'FR' } });
    });

    it('stays loading until the check of the latest change returns, so the previous price cannot be paid', async () => {
        const { select, getContext } = renderContext({ paymentStatus });
        await select(vpnYearly);

        holdNextCheck();
        const countryCheck = createDeferred<SubscriptionEstimation>();
        checkSubscription.mockImplementationOnce((_data, { signal } = {}) => respondWith(signal, countryCheck.promise));
        let cycleSelection!: Promise<unknown>;
        act(() => {
            cycleSelection = getContext()
                .selectCycle(CYCLE.TWO_YEARS)
                .catch(() => undefined);
            getContext().selectFullBillingAddress({ CountryCode: 'FR', State: null });
        });
        // The cycle check is aborted, the country check carries the cycle
        await act(() => cycleSelection);

        expect(getContext().loading).toBe(true);
        await act(async () => {
            countryCheck.resolve(buildCheckResult({ Cycle: CYCLE.TWO_YEARS }));
        });
        await waitFor(() => expect(getContext().loading).toBe(false));
    });

    it('keeps a billing country change when another plan is selected before its check returns', async () => {
        const { select, getContext } = renderContext({ paymentStatus });
        await select(vpnYearly);

        holdNextCheck();
        act(() => {
            getContext().selectFullBillingAddress({ CountryCode: 'FR', State: null });
            void getContext()
                .selectNewPlan(vpnTwoYears)
                .catch(() => undefined);
        });

        await waitFor(() => expect(getContext().selectedPlan.cycle).toBe(CYCLE.TWO_YEARS));
        // The subscription is created with this billing address
        expect(getContext().billingAddress.CountryCode).toBe('FR');
        expect(sentData().at(-1)).toMatchObject({ Cycle: CYCLE.TWO_YEARS, BillingAddress: { CountryCode: 'FR' } });
    });

    it('keeps a billing country change when the VAT number is cleared before its check returns', async () => {
        const { select, getContext } = renderContext({ paymentStatus });
        await select(vpnYearly);
        act(() => {
            getContext().setVatNumber('DE123456789');
        });
        await waitFor(() => expect(getContext().vatNumber).toBe('DE123456789'));

        holdNextCheck();
        act(() => {
            getContext().selectFullBillingAddress({ CountryCode: 'FR', State: null });
            // The billing form clears the VAT number of the previous country, which is checked 500 ms later
            getContext().setVatNumber('');
        });

        await waitFor(() => expect(getContext().vatNumber).toBe(''));
        expect(getContext().billingAddress.CountryCode).toBe('FR');
        expect(sentData().at(-1)).toMatchObject({ BillingAddress: { CountryCode: 'FR' } });
        expect(sentData().at(-1)).not.toHaveProperty('VatId');
    });

    it('keeps the company details when a VAT number is entered before their check returns', async () => {
        const { select, getContext } = renderContext({ paymentStatus });
        await select(vpnYearly);

        holdNextCheck();
        act(() => {
            getContext().selectFullBillingAddress({
                CountryCode: 'DE',
                State: null,
                Company: 'Acme',
                Address: 'Main 1',
                City: 'Berlin',
                VatId: '',
            });
        });
        await waitFor(() => expect(sentData()).toHaveLength(2));
        act(() => {
            getContext().setVatNumber('DE123456789');
        });

        await waitFor(() => expect(getContext().vatNumber).toBe('DE123456789'));
        expect(getContext().billingAddress).toEqual(
            expect.objectContaining({ Company: 'Acme', Address: 'Main 1', City: 'Berlin' })
        );
        expect(sentData().at(-1)).toMatchObject({ VatId: 'DE123456789', BillingAddress: { Company: 'Acme' } });
    });

    it('keeps a plan selected while initialize checks the first selection', async () => {
        holdNextCheck();
        const { getContext } = renderContext({ paymentStatus });

        let initializing!: Promise<void>;
        act(() => {
            initializing = getContext().initialize({
                api: apiMock,
                planToCheck: { planIDs: vpnYearly.planIDs, cycle: vpnYearly.cycle },
                paramCurrency: 'CHF',
                telemetryContext: 'other',
                product: 'proton-vpn-settings',
            });
        });
        await waitFor(() => expect(sentData()).toHaveLength(1));

        await act(async () => {
            await getContext()
                .selectNewPlan(vpnTwoYears)
                .catch(() => undefined);
            await initializing;
        });

        // The first selection isn't checked again in another currency, which would replace the user's
        expect(sentData().map((data) => data.Cycle)).toEqual([CYCLE.YEARLY, CYCLE.TWO_YEARS]);
        expect(getContext().selectedPlan.cycle).toBe(CYCLE.TWO_YEARS);
    });
});

describe('PaymentsContext billing details', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        checkSubscription.mockImplementation((data, { signal } = {}) =>
            respondWith(signal, Promise.resolve(buildCheckResult({ Currency: data.Currency })))
        );
    });

    it('keeps the company details when the country changes, as that part of the form only sends the tax fields', async () => {
        const { select, getContext } = renderContext({ paymentStatus });
        await select(vpnYearly);
        act(() => {
            getContext().selectFullBillingAddress({
                CountryCode: 'DE',
                State: null,
                ZipCode: null,
                Company: 'Acme',
                Address: 'Main 1',
                City: 'Berlin',
            });
        });
        await waitFor(() => expect(getContext().billingAddress.Company).toBe('Acme'));

        act(() => {
            getContext().selectFullBillingAddress({ CountryCode: 'AT', State: null, ZipCode: null });
        });

        await waitFor(() => expect(getContext().billingAddress.CountryCode).toBe('AT'));
        expect(getContext().billingAddress).toEqual(
            expect.objectContaining({ Company: 'Acme', Address: 'Main 1', City: 'Berlin' })
        );
    });

    it.each([
        ['checked at once', { CountryCode: 'CH', State: null, ZipCode: null }],
        [
            'checked after the debounce, as it also clears the ZIP code',
            { CountryCode: 'US', State: 'CA', ZipCode: '90210' },
        ],
    ])('keeps a company typed right before a country change %s', async (_, startAddress) => {
        const { select, getContext } = renderContext({ paymentStatus });
        await select(vpnYearly);
        act(() => getContext().selectFullBillingAddress(startAddress));
        await waitFor(() => expect(getContext().billingAddress).toEqual(startAddress));

        // The business part of the form sends the whole address as it rendered it, the country part only the tax fields
        act(() => getContext().selectFullBillingAddress({ ...startAddress, Company: 'Acme' }));
        act(() => getContext().selectFullBillingAddress({ CountryCode: 'DE', State: null, ZipCode: null }));

        const expected = { CountryCode: 'DE', State: null, ZipCode: null, Company: 'Acme' };
        await waitFor(() => expect(getContext().billingAddress).toEqual(expected));
        // No change still waiting for its debounce undoes it
        await act(() => new Promise((resolve) => setTimeout(resolve, 700)));
        expect(getContext().billingAddress).toEqual(expected);
        expect(sentData().at(-1).BillingAddress).toEqual(expected);
    });

    it('keeps what the user typed or cleared over the details given, after a country change too', async () => {
        const { select, getContext } = renderContext({
            paymentStatus,
            billingDetails: { Company: 'Link Co', City: 'Link City' },
        });
        await select(vpnYearly);
        act(() => {
            getContext().selectFullBillingAddress({
                CountryCode: 'DE',
                State: null,
                ZipCode: null,
                Company: 'Typed Co',
                City: undefined,
            });
        });
        await waitFor(() => expect(getContext().billingAddress.Company).toBe('Typed Co'));
        expect(getContext().billingAddress.City).toBeUndefined();

        act(() => {
            getContext().selectFullBillingAddress({ CountryCode: 'AT', State: null, ZipCode: null });
        });

        await waitFor(() => expect(getContext().billingAddress.CountryCode).toBe('AT'));
        expect(getContext().billingAddress.Company).toBe('Typed Co');
        expect(getContext().billingAddress.City).toBeUndefined();
    });

    it('drops the VAT number and the business details once the user no longer purchases as a business', async () => {
        const form: { current?: ReturnType<typeof useBillingAddress> } = {};
        const BillingForm = () => {
            const payments = usePayments();
            form.current = useBillingAddress({
                onBillingAddressChange: payments.selectFullBillingAddress,
                onVatChange: payments.setVatNumber,
                initialBillingAddress: payments.billingAddress,
                selectedPlanName: PLANS.BUNDLE_PRO_2024,
                telemetryContext: 'other',
                isAuthenticated: false,
            });
            return null;
        };
        const { select, getContext } = renderContext({
            paymentStatus: { ...paymentStatus, CountryCode: 'BE' },
            children: <BillingForm />,
        });
        const vatForm = () => form.current!.vatNumber!;
        await select({ planIDs: { [PLANS.BUNDLE_PRO_2024]: 1 }, cycle: CYCLE.YEARLY, currency: 'CHF' });
        vi.useFakeTimers();
        onTestFinished(() => {
            vi.useRealTimers();
        });
        const settleDebouncedChecks = () => act(() => vi.runOnlyPendingTimersAsync());
        act(() => vatForm().setUnauthenticatedCollapsed(false));
        act(() => vatForm().setCompany('Acme'));
        act(() => vatForm().setAddress('Main 1'));
        act(() => vatForm().setCity('Brussels'));
        act(() => vatForm().setVatNumber('BE0123123123'));
        await settleDebouncedChecks();
        expect(getContext().vatNumber).toBe('BE0123123123');
        expect(getContext().billingAddress.Company).toBe('Acme');

        // Unchecks "I'm purchasing as a business"
        act(() => vatForm().setUnauthenticatedCollapsed(true));

        await settleDebouncedChecks();
        expect(getContext().vatNumber).toBe('');
        expect(getContext().billingAddress.Company).toBeUndefined();
        expect(getContext().loading).toBe(false);
        expect(sentData().at(-1)).not.toHaveProperty('VatId');
    });

    it.each([
        [
            'billing address',
            (context: PaymentsContextType) =>
                context.selectFullBillingAddress({
                    CountryCode: 'DE',
                    State: null,
                    Company: 'Acme',
                    VatId: 'DE123456789',
                }),
        ],
        ['VAT number', (context: PaymentsContextType) => context.setVatNumber('DE123456789')],
    ])('drops the failed check of a %s change, as nothing can await it', async (_change, change) => {
        const onUnhandledRejection = vi.fn();
        process.on('unhandledRejection', onUnhandledRejection);
        onTestFinished(() => {
            process.off('unhandledRejection', onUnhandledRejection);
        });
        const { select, getContext } = renderContext({ paymentStatus });
        await select(vpnYearly);
        let refuseCheck!: (error: unknown) => void;
        checkSubscription.mockImplementationOnce(
            () =>
                new Promise((_resolve, reject) => {
                    refuseCheck = reject;
                })
        );

        act(() => {
            change(getContext());
        });

        await waitFor(() => expect(sentData().at(-1)).toHaveProperty('VatId', 'DE123456789'));
        await waitFor(() => expect(getContext().loading).toBe(true));
        await act(async () => {
            refuseCheck({ data: { Code: PAYMENTS_API_ERROR_CODES.VAT_REVERSE_CHARGE_NOT_SUPPORTED } });
        });
        // Its failure must have settled before the next change, otherwise that change aborts it and still asks for it
        await waitFor(() => expect(getContext().loading).toBe(false));

        // The refused VAT number isn't sent again with the next change
        await act(() => getContext().selectCycle(CYCLE.TWO_YEARS));
        expect(sentData().at(-1)).toMatchObject({ Cycle: CYCLE.TWO_YEARS });
        expect(sentData().at(-1)).not.toHaveProperty('VatId');
        expect(onUnhandledRejection).not.toHaveBeenCalled();
    });

    it('keeps a cycle change when the VAT number it carries is refused, and drops that VAT number', async () => {
        const { select, getContext } = renderContext({ paymentStatus });
        await select(vpnYearly);
        // The check of the VAT number is still running when the cycle changes, which aborts it
        checkSubscription.mockImplementationOnce((_data, { signal } = {}) =>
            respondWith(signal, createDeferred<SubscriptionEstimation>().promise)
        );
        act(() => getContext().setVatNumber('DE123456789'));
        await waitFor(() => expect(sentData().at(-1)).toHaveProperty('VatId', 'DE123456789'));

        checkSubscription.mockImplementationOnce(() =>
            Promise.reject({ data: { Code: PAYMENTS_API_ERROR_CODES.VAT_REVERSE_CHARGE_NOT_SUPPORTED } })
        );
        await act(() => getContext().selectCycle(CYCLE.TWO_YEARS));

        expect(sentData().at(-2)).toMatchObject({ Cycle: CYCLE.TWO_YEARS, VatId: 'DE123456789' });
        expect(sentData().at(-1)).toMatchObject({ Cycle: CYCLE.TWO_YEARS });
        expect(sentData().at(-1)).not.toHaveProperty('VatId');
        expect(getContext().selectedPlan.cycle).toBe(CYCLE.TWO_YEARS);
        expect(getContext().vatNumber).not.toBe('DE123456789');
        expect(getContext().loading).toBe(false);

        // The refused VAT number isn't sent again with the next change either
        await act(() => getContext().selectCycle(CYCLE.YEARLY));
        expect(sentData().at(-1)).not.toHaveProperty('VatId');
    });
});

describe('PaymentsContext with web Mail Plus yearly and web Lumo Plus monthly', () => {
    const webMailPlus = buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'CHF' });
    const webLumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'lumo-plus', Cycle: CYCLE.MONTHLY, Currency: 'CHF' });

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useFlag).mockImplementation((flag) => flag === 'LumoMultiSubscriptions');
        checkSubscription.mockImplementation((_data, { signal } = {}) =>
            respondWith(signal, Promise.resolve(buildCheckResult()))
        );
    });

    afterEach(() => {
        vi.mocked(useFlag).mockReturnValue(false);
    });

    it('computes the optimistic mode of a Lumo Plus cycle change against Lumo Plus', () => {
        const { getContext } = renderContext({
            subscriptionState: getSubscriptionState({ ...webMailPlus, SecondarySubscriptions: [webLumoPlus] }),
            entitlementCatalog: multiSubscriptionTestCatalog,
        });

        const optimisticCheckResult = getContext().getOptimisticCheckResult({
            planIDs: { [PLANS.LUMO]: 1 },
            cycle: CYCLE.YEARLY,
            currency: 'CHF',
        });

        expect(optimisticCheckResult.SubscriptionMode).toBe(SubscriptionMode.ScheduledChargedImmediately);
    });

    it('does not validate guards for a new Lumo Plus subscription next to Mail Plus', async () => {
        const { select } = renderContext({
            withGuards: true,
            subscriptionState: getSubscriptionState(webMailPlus),
            entitlementCatalog: multiSubscriptionTestCatalog,
        });

        await select({ planIDs: { [PLANS.LUMO]: 1 }, cycle: CYCLE.MONTHLY, currency: 'CHF' });

        expect(sentData()).toHaveLength(1);
        expect(sentData()[0]).not.toHaveProperty('ValidateGuards', true);
    });
});

describe('PaymentsContext private offer', () => {
    const offerPlans = getLongTestPlans('CHF').map((plan) =>
        plan.Name === PLANS.VPN2024 ? { ...plan, Offers: { 12: { Name: 'SUMMITDEAL', Description: 'Summit' } } } : plan
    );
    const requestedOffers: (string | undefined)[] = [];

    beforeEach(() => {
        vi.clearAllMocks();
        requestedOffers.length = 0;
        unleashClient.offersEnabled = true;
        addApiMock(queryPlans({}).url, ({ params }) => {
            requestedOffers.push(params?.Offer);
            return { Code: 1000, Plans: params?.Offer ? offerPlans : getLongTestPlans('CHF') };
        });
        checkSubscription.mockImplementation((data, { signal } = {}) =>
            respondWith(signal, Promise.resolve(buildCheckResult({ Currency: data.Currency })))
        );
    });

    const initialize = (getContext: () => PaymentsContextType, offer?: string, coupon?: string) =>
        act(() =>
            getContext().initialize({
                api: apiMock,
                planToCheck: { planIDs: vpnYearly.planIDs, cycle: vpnYearly.cycle, offer, coupon },
                paramCurrency: 'CHF',
                telemetryContext: 'other',
                product: 'proton-vpn-settings',
            })
        );

    it('loads the plans priced with the offer of the selection and checks it with the offer', async () => {
        const { getContext } = renderContext({ paymentStatus });

        await initialize(getContext, 'SUMMITDEAL');

        expect(requestedOffers).toContain('SUMMITDEAL');
        expect(getContext().plansMap[PLANS.VPN2024]?.Offers?.[12]?.Name).toBe('SUMMITDEAL');
        expect(sentData()[0]).toEqual(expect.objectContaining({ Offer: 'SUMMITDEAL', Codes: ['VPNINTRO449349'] }));
    });

    it('checks the offer together with the coupon that comes with it', async () => {
        const { getContext } = renderContext({ paymentStatus });

        await initialize(getContext, 'SUMMITDEAL', 'COUPON1');

        expect(sentData()[0]).toEqual(expect.objectContaining({ Offer: 'SUMMITDEAL', Codes: ['COUPON1'] }));
    });

    it('ignores the offer and checks the coupon when PaymentsOffers is off', async () => {
        unleashClient.offersEnabled = false;
        const { getContext } = renderContext({ paymentStatus });

        await initialize(getContext, 'SUMMITDEAL', 'COUPON1');

        expect(requestedOffers.filter(isTruthy)).toEqual([]);
        expect(sentData()[0]).toEqual(expect.objectContaining({ Codes: ['COUPON1'] }));
        expect(sentData()[0].Offer).toBeUndefined();
    });

    it('keeps the regular plans without an offer', async () => {
        const { getContext } = renderContext({ paymentStatus });

        await initialize(getContext);

        expect(requestedOffers.filter(isTruthy)).toEqual([]);
        expect(getContext().plansMap[PLANS.VPN2024]?.Offers?.[12]).toBeUndefined();
    });
});

describe('PaymentsContext private offer without initialize', () => {
    const offerPlans = getLongTestPlans('CHF').map((plan) =>
        plan.Name === PLANS.VPN2024
            ? {
                  ...plan,
                  Pricing: { ...plan.Pricing, [CYCLE.YEARLY]: 4788 },
                  DefaultPricing: plan.Pricing,
                  Offers: { [CYCLE.YEARLY]: { Name: 'SUMMITDEAL', Description: 'Summit' } },
              }
            : plan
    );

    beforeEach(() => {
        vi.clearAllMocks();
        addApiMock(queryPlans({}).url, ({ params }) => ({
            Code: 1000,
            Plans: params?.Offer ? offerPlans : getLongTestPlans('CHF'),
        }));
    });

    it('prices the plan cards with the offer once the regular plans are already loaded', async () => {
        const { getContext } = renderContext({ paymentStatus, offer: 'SUMMITDEAL' });

        await waitFor(() =>
            expect(getContext().plansMap[PLANS.VPN2024]?.Offers?.[CYCLE.YEARLY]?.Name).toBe('SUMMITDEAL')
        );

        const price = getContext().getPriceOrFallback({
            planIDs: vpnYearly.planIDs,
            cycle: CYCLE.YEARLY,
            currency: 'CHF',
        });
        expect(price.checkoutUi.withDiscountPerMonth).toBe(399);
    });

    it('is not preloaded until the offer plans are loaded', async () => {
        const plansRequest = addApiResolver(queryPlans({}).url);
        const { getContext } = renderContext({ paymentStatus, offer: 'SUMMITDEAL' });

        expect(getContext().preloaded).toBe(false);
        expect(getContext().plans).toEqual([]);

        await act(async () => plansRequest.resolve({ Code: 1000, Plans: offerPlans }));

        await waitFor(() => expect(getContext().preloaded).toBe(true));
        expect(getContext().plansMap[PLANS.VPN2024]?.Offers?.[CYCLE.YEARLY]?.Name).toBe('SUMMITDEAL');
    });

    it('reports the failed offer plans and stays not preloaded', async () => {
        const error = new Error('offer plans failed');
        const plansRequest = addApiResolver(queryPlans({}).url);
        const { getContext } = renderContext({ paymentStatus, offer: 'SUMMITDEAL' });

        await act(async () => plansRequest.reject(error));

        await waitFor(() => expect(getContext().initializationStatus.error).toBe(error));
        expect(getContext().preloaded).toBe(false);
        expect(getContext().plans).toEqual([]);
    });
});

describe('PaymentsContext refused trial', () => {
    const trialRefusal = {
        status: 422,
        data: { Code: PAYMENTS_API_ERROR_CODES.NOT_ELIGIBLE_FOR_TRIAL, Error: 'not eligible for trial' },
    };
    const vpnTwoYearsTrial = { ...vpnTwoYears, coupon: 'COUPON1', trial: true };
    const paidCheckResult = buildCheckResult({
        AmountDue: 23976,
        Cycle: CYCLE.TWO_YEARS,
        SubscriptionMode: SubscriptionMode.Regular,
    });

    beforeEach(() => {
        vi.clearAllMocks();
        checkSubscription.mockImplementation((data, { signal } = {}) =>
            respondWith(
                signal,
                Promise.resolve({ ...applyingRequestedCoupon(data), Currency: data.Currency, Cycle: data.Cycle })
            )
        );
    });

    const selectAndCatch = (
        getContext: () => PaymentsContextType,
        planToCheck: Parameters<PaymentsContextType['selectNewPlan']>[0]
    ) =>
        act(() =>
            getContext()
                .selectNewPlan(planToCheck)
                .then(
                    (result) => ({ result, error: undefined }),
                    (error: unknown) => ({ result: undefined, error })
                )
        );

    it('checks the selection again without the trial, keeping the coupon, and shows that paid result', async () => {
        checkSubscription.mockRejectedValueOnce(trialRefusal);
        checkSubscription.mockResolvedValueOnce({
            ...paidCheckResult,
            Coupon: applyingRequestedCoupon({ Codes: ['COUPON1'] }).Coupon,
        });
        const { getContext } = renderContext();

        const { result } = await selectAndCatch(getContext, vpnTwoYearsTrial);

        const [trialData, retryData] = sentData();
        expect(sentData()).toHaveLength(2);
        expect(trialData).toMatchObject({ Plans: vpnTwoYears.planIDs, Cycle: CYCLE.TWO_YEARS, IsTrial: true });
        expect(trialData.Codes).toEqual(['COUPON1']);
        expect(retryData).toEqual({ ...trialData, IsTrial: false });
        expect(result?.AmountDue).toBe(23976);
        expect(getContext().checkResult.AmountDue).toBe(23976);
        expect(getContext().checkResult.SubscriptionMode).toBe(SubscriptionMode.Regular);
        expect(getContext().selectedPlan.cycle).toBe(CYCLE.TWO_YEARS);
        expect(getContext().loading).toBe(false);
    });

    it('asks for the trial again when another plan is selected after a refusal', async () => {
        checkSubscription.mockRejectedValueOnce(trialRefusal);
        const { getContext } = renderContext();
        await selectAndCatch(getContext, vpnTwoYearsTrial);

        await selectAndCatch(getContext, { ...vpnTwoYearsTrial, cycle: CYCLE.YEARLY });

        expect(sentData()).toHaveLength(3);
        expect(sentData()[2]).toMatchObject({ Cycle: CYCLE.YEARLY, IsTrial: true, Codes: ['COUPON1'] });
    });

    it.each([
        { name: 'a server error', error: { status: 500, data: { Code: 2500, Error: 'Internal error' } } },
        {
            name: 'another unprocessable request',
            error: { status: 422, data: { Code: 2000, Error: 'Invalid requirements' } },
        },
    ])('does not check again after $name', async ({ error }) => {
        checkSubscription.mockRejectedValueOnce(error);
        const { getContext } = renderContext();

        const outcome = await selectAndCatch(getContext, vpnTwoYearsTrial);

        expect(outcome.error).toBe(error);
        expect(sentData()).toHaveLength(1);
        expect(sentData()[0].IsTrial).toBe(true);
    });

    it('does not check again when the refused check had no trial', async () => {
        checkSubscription.mockRejectedValueOnce(trialRefusal);
        const { getContext } = renderContext();

        const outcome = await selectAndCatch(getContext, { ...vpnTwoYearsTrial, trial: false });

        expect(outcome.error).toBe(trialRefusal);
        expect(sentData()).toHaveLength(1);
        expect(sentData()[0].IsTrial).toBe(false);
    });

    it('checks again with the automatic coupon a trial selection left out', async () => {
        checkSubscription.mockRejectedValueOnce(trialRefusal);
        checkSubscription.mockResolvedValueOnce(paidCheckResult);
        const { getContext } = renderContext();

        await selectAndCatch(getContext, { ...vpnTwoYears, trial: true });

        const [trialData, retryData] = sentData();
        expect(trialData).toMatchObject({ IsTrial: true, Codes: [] });
        expect(retryData).toMatchObject({ IsTrial: false, Codes: [COUPON_CODES.VPNINTRO449349] });
    });

    it('does not drop the trial when the selection changes a running trial', async () => {
        checkSubscription.mockRejectedValueOnce(trialRefusal);
        const runningTrial = buildSubscription(PLANS.BUNDLE_PRO_2024, {
            IsTrial: true,
            Cycle: CYCLE.YEARLY,
            Currency: 'CHF',
        });
        const { getContext } = renderContext({
            subscriptionState: getSubscriptionState(runningTrial),
            entitlementCatalog: buildEntitlementCatalog({ [PLANS.BUNDLE_PRO_2024]: [EntitlementName.Business] }),
        });

        const outcome = await selectAndCatch(getContext, {
            planIDs: { [PLANS.BUNDLE_PRO_2024]: 1, [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 2 },
            cycle: CYCLE.YEARLY,
            currency: 'CHF',
        });

        expect(outcome.error).toBe(trialRefusal);
        expect(sentData()).toHaveLength(1);
        expect(sentData()[0].IsTrial).toBe(true);
    });

    it('does not check again when a newer selection aborted the check before the refusal arrived', async () => {
        let refuseTrialCheck!: (error: unknown) => void;
        checkSubscription.mockImplementationOnce(
            () =>
                new Promise((_resolve, reject) => {
                    refuseTrialCheck = reject;
                })
        );
        const { getContext } = renderContext();

        let trialSelection!: Promise<unknown>;
        act(() => {
            trialSelection = getContext()
                .selectNewPlan(vpnTwoYearsTrial)
                .catch(() => undefined);
        });
        await waitFor(() => expect(sentData()).toHaveLength(1));
        await selectAndCatch(getContext, { ...vpnYearly, coupon: 'COUPON1', trial: false });
        await act(async () => {
            refuseTrialCheck(trialRefusal);
            await trialSelection;
        });

        expect(sentData()).toHaveLength(2);
        expect(sentData()[1]).toMatchObject({ Cycle: CYCLE.YEARLY, IsTrial: false });
        expect(getContext().selectedPlan.cycle).toBe(CYCLE.YEARLY);
    });
});
