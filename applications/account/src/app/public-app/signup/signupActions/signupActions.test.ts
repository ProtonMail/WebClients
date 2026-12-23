import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { SubscriptionMode } from '@proton/shared/lib/payments/subscription/constants';
import { srpAuth } from '@proton/shared/lib/srp';
import { addApiMock, apiMock, clearApiMocks } from '@proton/test-api/vitest/api';

import type { SignupContextSubscriptionData } from '../../signupCtx/context/helpers/handleSetupUser';
import { handleSetupUser as handleSetupUserSignupCtx } from '../../signupCtx/context/helpers/handleSetupUser';
import type { SignupCacheResult, SubscriptionData } from '../interfaces';
import { SignupType } from '../interfaces';
import { handleSetupUser as handleSetupUserLegacy, handleSetupOrg } from './signupActions';

vi.mock('@proton/shared/lib/srp', () => ({
    srpAuth: vi.fn(async () => ({ json: async () => ({ UID: 'uid', AccessToken: 'token' }) })),
}));
vi.mock('@proton/shared/lib/authentication/persistedSessionHelper', () => ({
    persistSession: vi.fn(async () => ({})),
}));
vi.mock('@proton/key-transparency/shared/createPreAuthKTVerifier', () => ({
    createPreAuthKTVerifier: () => ({ preAuthKTVerify: vi.fn(), preAuthKTCommit: vi.fn(async () => {}) }),
}));
vi.mock('@proton/shared/lib/keys/getDecryptedUserKeys', () => ({
    getDecryptedUserKeysHelper: vi.fn(async () => [{ privateKey: {} }]),
}));
vi.mock('@proton/shared/lib/keys/organizationKeys', () => ({
    generatePasswordlessOrganizationKey: vi.fn(async () => ({
        encryptedToken: 'token',
        signature: 'signature',
        privateKeyArmored: 'key',
    })),
}));

const subscribeUrl = 'payments/v5/subscription';

const paymentToken = {
    Type: 'token',
    Details: { Token: 'payment-token' },
    paymentMethodType: 'card',
    paymentMethodValue: 'card',
} as any;

const billingAddress = { CountryCode: 'CH', State: null };

const baseSubscriptionData = {
    currency: 'EUR',
    cycle: CYCLE.YEARLY,
    planIDs: { [PLANS.MAIL]: 1 },
    billingAddress,
    vatNumber: undefined,
} as const;

const checkResult = (overrides: object = {}) =>
    ({ AmountDue: 4788, Coupon: null, SubscriptionMode: SubscriptionMode.Regular, ...overrides }) as any;

const accountData = {
    username: 'user',
    email: '',
    domain: 'proton.me',
    password: 'password',
    signupType: SignupType.Proton,
} as any;

const runLegacy = (
    subscriptionData: Partial<SubscriptionData>,
    cache: Partial<SignupCacheResult> = {},
    isRetry = false
) =>
    handleSetupUserLegacy({
        cache: {
            accountData,
            subscriptionData: { ...baseSubscriptionData, payment: paymentToken, ...subscriptionData },
            persistent: false,
            productParam: 'generic',
            ktActivation: {},
            ...cache,
        } as any,
        api: apiMock,
        canGenerateMnemonic: false,
        isRetry,
    });

const runSignupCtx = (subscriptionData: Partial<SignupContextSubscriptionData>, referralData?: any, isRetry = false) =>
    handleSetupUserSignupCtx({
        accountData,
        api: apiMock,
        persistent: false,
        subscriptionData: { ...baseSubscriptionData, paymentToken, ...subscriptionData } as any,
        productParam: 'generic',
        keyTransparencyActivation: {} as any,
        traceSignupSentryError: vi.fn(),
        referralData,
        referralRegistrationPlan: undefined,
        build: 'proton-account',
        telemetryContext: 'other',
        isRetry,
    });

const getSubscribeCalls = () =>
    apiMock.mock.calls.map(([config]) => config).filter((config) => config.url === subscribeUrl);

beforeEach(() => {
    vi.clearAllMocks();
    clearApiMocks();
    addApiMock('core/v4/addresses', () => ({ Addresses: [], Total: 0 }));
    addApiMock('core/v4/users', () => ({ User: { ID: 'user-id', Name: 'user' } }));
    addApiMock(subscribeUrl, () => ({ Subscription: { ID: 'sub-id' } }), 'post');
});

/**
 * Regression for P2-2727 / P2-2741: both signup flows create the subscription through their own copy of
 * `handleSubscribeUser`. These tests pin the request body sent to the backend from the outer `handleSetupUser`
 * of each flow, so the unification can be verified to keep the payloads unchanged.
 */
describe('signup subscription creation', () => {
    describe.each([
        ['signupActions (single signup)', runLegacy],
        ['signupCtx', runSignupCtx],
    ] as const)('%s', (_, run) => {
        it('creates the subscription with the checked offer and no codes', async () => {
            await run({ checkResult: checkResult({ OfferName: 'SUMMITDEAL', requestData: { Offer: 'SUMMITDEAL' } }) });

            const [call] = getSubscribeCalls();
            expect(call.data.Offer).toBe('SUMMITDEAL');
            expect(call.data).not.toHaveProperty('Codes');
        });

        it('creates the subscription without the offer when the check did not apply it', async () => {
            await run({ checkResult: checkResult({ OfferName: null, requestData: { Offer: 'SUMMITDEAL' } }) });

            const [call] = getSubscribeCalls();
            expect(call.data).not.toHaveProperty('Offer');
        });

        it('creates the subscription with the plan, cycle, currency, amount and payment token', async () => {
            await run({ checkResult: checkResult() });

            const calls = getSubscribeCalls();
            expect(calls).toHaveLength(1);
            expect(calls[0].method).toBe('post');
            expect(calls[0].data).toEqual(
                expect.objectContaining({
                    Plans: { [PLANS.MAIL]: 1 },
                    Currency: 'EUR',
                    Cycle: CYCLE.YEARLY,
                    Amount: 4788,
                    PaymentToken: 'payment-token',
                })
            );
            expect(calls[0].data).not.toHaveProperty('Codes');
            expect(calls[0].data).not.toHaveProperty('StartTrial');
        });

        it('sends the coupon returned by the check as Codes', async () => {
            await run({ checkResult: checkResult({ Coupon: { Code: 'WELCOME', Description: '' } }) });

            expect(getSubscribeCalls()[0].data.Codes).toEqual(['WELCOME']);
        });

        it('does not create a subscription for free plan IDs', async () => {
            await run({ planIDs: {}, checkResult: checkResult({ AmountDue: 0 }) });

            expect(getSubscribeCalls()).toHaveLength(0);
        });

        it('creates the subscription on a retry when the user does not pay yet', async () => {
            await run({ checkResult: checkResult() }, undefined, true);

            expect(getSubscribeCalls()).toHaveLength(1);
        });

        it('does not charge again on a retry when the previous attempt already subscribed the user', async () => {
            addApiMock('core/v4/users', () => ({ User: { ID: 'user-id', Name: 'user', Subscribed: 1 } }));

            await run({ checkResult: checkResult() }, undefined, true);

            expect(getSubscribeCalls()).toHaveLength(0);
        });
    });

    describe('signupActions (single signup)', () => {
        it('starts a trial when the check result is in trial mode', async () => {
            await runLegacy({ checkResult: checkResult({ SubscriptionMode: SubscriptionMode.Trial }) });

            expect(getSubscribeCalls()[0].data.StartTrial).toBe(true);
        });

        it('redeems the provisioning token in the same request', async () => {
            await runLegacy({ checkResult: checkResult() }, { provisioningToken: 'provisioning' } as any);

            expect(getSubscribeCalls()[0].data.ProvisioningToken).toBe('provisioning');
        });

        it('does not create a subscription for referrals', async () => {
            await runLegacy({ checkResult: checkResult() }, { referralData: { code: 'ref' } } as any);

            expect(getSubscribeCalls()).toHaveLength(0);
        });
    });

    describe('signupCtx', () => {
        it('starts a trial when the subscription data requests it', async () => {
            await runSignupCtx({ checkResult: checkResult(), trial: true });

            expect(getSubscribeCalls()[0].data.StartTrial).toBe(true);
        });

        it('does not create a subscription for referrals', async () => {
            await runSignupCtx({ checkResult: checkResult() }, { code: 'ref' });

            expect(getSubscribeCalls()).toHaveLength(0);
        });
    });
});

describe('handleSetupOrg', () => {
    const setupOrg = (Subscribed: number) =>
        handleSetupOrg({
            api: apiMock,
            user: { ID: 'user-id', Subscribed } as any,
            password: 'password',
            keyPassword: 'key-password',
            orgName: 'org',
        });
    const getCalls = (url: string) => apiMock.mock.calls.filter(([config]) => config.url === url);

    beforeEach(() => {
        addApiMock('core/v4/members', () => ({ Members: [{ ID: 'member-id', Self: 1 }], Total: 1 }));
        addApiMock('core/v4/organizations/name', () => ({}), 'put');
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('sets up the organization right away when the user already pays', async () => {
        await setupOrg(1);

        expect(getCalls('core/v4/users')).toHaveLength(0);
        expect(srpAuth).toHaveBeenCalledTimes(1);
    });

    it('waits for the subscription to be applied before setting up the organization', async () => {
        vi.useFakeTimers();
        let userFetches = 0;
        addApiMock('core/v4/users', () => ({ User: { ID: 'user-id', Subscribed: ++userFetches < 3 ? 0 : 1 } }));

        const promise = setupOrg(0);
        // Checks at 0, 5 and 10 s
        await vi.advanceTimersByTimeAsync(9000);
        expect(getCalls('core/v4/organizations/name')).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(1000);
        await promise;

        expect(userFetches).toBe(3);
        expect(getCalls('core/v4/organizations/name')).toHaveLength(1);
        expect(srpAuth).toHaveBeenCalledTimes(1);
    });

    it('keeps waiting when fetching the user fails', async () => {
        vi.useFakeTimers();
        let userFetches = 0;
        addApiMock('core/v4/users', () => {
            if (++userFetches === 1) {
                throw new Error('Network error');
            }
            return { User: { ID: 'user-id', Subscribed: 1 } };
        });

        const promise = setupOrg(0);
        await vi.advanceTimersByTimeAsync(5000);
        await promise;

        expect(userFetches).toBe(2);
        expect(getCalls('core/v4/organizations/name')).toHaveLength(1);
        expect(srpAuth).toHaveBeenCalledTimes(1);
    });

    it('still tries to set up the organization when the subscription never shows up', async () => {
        vi.useFakeTimers();

        const promise = setupOrg(0);
        // Checks at 0, 5, … 30 s, then gives up after one more interval
        await vi.advanceTimersByTimeAsync(35_000);
        await promise;

        expect(getCalls('core/v4/users')).toHaveLength(7);
        expect(srpAuth).toHaveBeenCalledTimes(1);
    });
});
