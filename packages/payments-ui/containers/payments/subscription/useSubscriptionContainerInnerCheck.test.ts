import { act, renderHook } from '@testing-library/react';
import type { Mock } from 'vitest';

import { getAllowedCycles } from '@proton/components/containers/payments/subscription/helpers/getAllowedCycles';
import { getStoreWrapper } from '@proton/components/testing/renderWithProviders';
import { ProrationMode } from '@proton/payments/core/api/api';
import { DEFAULT_TAX_BILLING_ADDRESS } from '@proton/payments/core/billing-address/billing-address';
import { ADDON_NAMES, CYCLE, FREE_SUBSCRIPTION, PAYMENT_METHOD_TYPES, PLANS } from '@proton/payments/core/constants';
import { VatReverseChargeNotSupportedError } from '@proton/payments/core/errors';
import { getIsPlanTransitionForbidden } from '@proton/payments/core/subscription/forbidden-plan-transition';
import { GUARD_ERROR_CODES } from '@proton/payments/core/subscription/guard';
import type { SubscriptionEstimation } from '@proton/payments/core/subscription/interface';
import { isSubscriptionCheckForbiddenWithReason } from '@proton/payments/core/subscription/purchase-eligibility';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
    buildMultiSubscriptionContextFromSubscription,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { SubscriptionMode, SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import type { Model } from './SubscriptionContainer';
import {
    type UseSubscriptionContainerInnerCheckProps,
    useSubscriptionContainerInnerCheck,
} from './useSubscriptionContainerInnerCheck';

const componentsHookRenderer = <T>(hook: () => T) => renderHook(hook, { wrapper: getStoreWrapper().Wrapper });

const mockCreateNotification = vi.fn();
vi.mock('@proton/app-context/useNotifications', () => ({
    __esModule: true,
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));

vi.mock('@proton/payments/core/subscription/forbidden-plan-transition', async () => ({
    ...(await vi.importActual<any>('@proton/payments/core/subscription/forbidden-plan-transition')),
    getIsPlanTransitionForbidden: vi.fn(),
}));

vi.mock('@proton/payments/core/subscription/purchase-eligibility', async () => ({
    ...(await vi.importActual<any>('@proton/payments/core/subscription/purchase-eligibility')),
    isSubscriptionCheckForbiddenWithReason: vi.fn(),
}));

vi.mock('@proton/components/containers/payments/subscription/helpers/getAllowedCycles', () => ({
    getAllowedCycles: vi.fn(),
}));

vi.mock('./helpers/subscriptionTelemetry', () => ({
    reportPlanIDsIfChangedTelemetry: vi.fn(),
}));

function buildModel(overrides: Partial<Model> = {}): Model {
    return {
        step: SUBSCRIPTION_STEPS.CHECKOUT,
        planIDs: { [PLANS.MAIL]: 1 },
        currency: 'EUR',
        cycle: CYCLE.MONTHLY,
        initialCheckComplete: false,
        taxBillingAddress: DEFAULT_TAX_BILLING_ADDRESS,
        paymentForbiddenReason: { forbidden: false },
        ...overrides,
    };
}

function buildCheckResult(overrides: Partial<SubscriptionEstimation> = {}): SubscriptionEstimation {
    return {
        Amount: 499,
        AmountDue: 499,
        Currency: 'EUR',
        Cycle: CYCLE.MONTHLY,
        PeriodEnd: 0,
        Coupon: null,
        Gift: 0,
        SubscriptionMode: SubscriptionMode.Regular,
        BaseRenewAmount: null,
        RenewCycle: null,
        requestData: { Plans: { [PLANS.MAIL]: 1 }, Currency: 'EUR', Cycle: CYCLE.MONTHLY },
        ...overrides,
    } as SubscriptionEstimation;
}

function buildDeps(
    overrides: Partial<UseSubscriptionContainerInnerCheckProps> = {}
): UseSubscriptionContainerInnerCheckProps {
    const subscription = overrides.subscription ?? buildSubscription();
    return {
        model: buildModel(),
        checkResult: buildCheckResult(),
        subscription,
        paymentsApi: {
            checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
        } as any,
        paymentFacadeSelectedMethodType: undefined,
        skipPlanTransitionChecks: true,
        multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(subscription),
        refs: {
            plansMapRef: { current: {} as any },
            giftCodeRef: { current: null },
        },
        setters: {
            setCheckResult: vi.fn(),
            setModel: vi.fn(),
            setVatReverseChargeErrorModal: vi.fn(),
            fitCurrencyToSelection: vi.fn((_planIDs, currency) => currency),
        },
        callbacks: {
            runAdditionalEstimations: vi.fn().mockResolvedValue(undefined),
            shouldPassIsTrial: vi.fn().mockReturnValue(false),
            onPlusToPlusTransition: vi.fn(),
            onVisionaryDowngradeWarning: vi.fn().mockResolvedValue(undefined),
            onVisionaryDowngradeHide: vi.fn(),
            onCheck: vi.fn(),
        },
        telemetry: {
            user: {} as any,
            APP_NAME: 'proton-mail' as any,
            app: 'generic' as any,
            paymentFacade: {} as any,
            context: {} as any,
        },
        ...overrides,
    };
}

describe('useSubscriptionCheck', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(isSubscriptionCheckForbiddenWithReason).mockReturnValue({ forbidden: false });
        vi.mocked(getIsPlanTransitionForbidden).mockReturnValue(null);
        vi.mocked(getAllowedCycles).mockReturnValue([CYCLE.MONTHLY, CYCLE.YEARLY]);
        mockCreateNotification.mockClear();
    });

    describe('free plan (no planIDs)', () => {
        it('sets free check result and updates model without calling API', async () => {
            const deps = buildDeps({ model: buildModel({ planIDs: {} }) });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel({ planIDs: {} }));

            expect(deps.paymentsApi.checkSubscription).not.toHaveBeenCalled();
            expect(deps.setters.setCheckResult).toHaveBeenCalledWith(expect.objectContaining({ AmountDue: 0 }));
            expect(deps.setters.setModel).toHaveBeenCalled();
        });
    });

    describe('PLAN_SELECTION step', () => {
        it('sets optimistic check result without calling API', async () => {
            const model = buildModel({ step: SUBSCRIPTION_STEPS.PLAN_SELECTION });
            const deps = buildDeps({ model });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(model);

            expect(deps.paymentsApi.checkSubscription).not.toHaveBeenCalled();
            expect(deps.setters.setCheckResult).toHaveBeenCalled();
            expect(deps.setters.setModel).toHaveBeenCalled();
        });
    });

    describe('subscription guard validation', () => {
        it('does not send ValidateGuards while browsing on plan selection', async () => {
            const model = buildModel({ step: SUBSCRIPTION_STEPS.PLAN_SELECTION, planIDs: { [PLANS.VPN2024]: 1 } });
            const deps = buildDeps({
                model,
                subscription: buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' }),
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(model);

            expect(deps.paymentsApi.checkSubscription).not.toHaveBeenCalled();
        });

        it('sends ValidateGuards when a paid subscriber changes selection at checkout', async () => {
            const deps = buildDeps({
                subscription: buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' }),
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel({ planIDs: { [PLANS.DRIVE]: 1 }, cycle: CYCLE.YEARLY }));

            expect(deps.paymentsApi.checkSubscription).toHaveBeenCalledWith(
                expect.objectContaining({ ValidateGuards: true }),
                expect.any(Object)
            );
        });

        it('sends ValidateGuards when a paid subscriber changes addon quantity on the same base plan', async () => {
            const planIDsBefore = { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 2 };
            const planIDsAfter = { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 3 };
            const deps = buildDeps({
                subscription: buildSubscription({
                    planIDs: planIDsBefore,
                    cycle: CYCLE.YEARLY,
                    currency: 'EUR',
                }),
                model: buildModel({
                    planIDs: planIDsBefore,
                    cycle: CYCLE.YEARLY,
                    currency: 'EUR',
                    initialCheckComplete: true,
                }),
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(
                buildModel({
                    planIDs: planIDsAfter,
                    cycle: CYCLE.YEARLY,
                    currency: 'EUR',
                    initialCheckComplete: true,
                })
            );

            expect(deps.paymentsApi.checkSubscription).toHaveBeenCalledWith(
                expect.objectContaining({ ValidateGuards: true }),
                expect.any(Object)
            );
        });

        it('sends ValidateGuards: false for free subscribers', async () => {
            const deps = buildDeps({
                subscription: FREE_SUBSCRIPTION,
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel({ planIDs: { [PLANS.MAIL]: 1 } }));

            const payload = (deps.paymentsApi.checkSubscription as Mock).mock.calls[0][0];
            expect(payload.ValidateGuards).toBe(false);
        });

        it('sends ValidateGuards: false when the paid selection is unchanged', async () => {
            const subscription = buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.MONTHLY, currency: 'EUR' });
            const deps = buildDeps({
                subscription,
                model: buildModel({
                    planIDs: { [PLANS.MAIL]: 1 },
                    cycle: CYCLE.MONTHLY,
                    currency: 'EUR',
                    initialCheckComplete: true,
                }),
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(
                buildModel({
                    planIDs: { [PLANS.MAIL]: 1 },
                    cycle: CYCLE.MONTHLY,
                    currency: 'EUR',
                    initialCheckComplete: true,
                })
            );

            const payload = (deps.paymentsApi.checkSubscription as Mock).mock.calls[0][0];
            expect(payload.ValidateGuards).toBe(false);
        });

        it('sends ValidateGuards: false for passive checkout updates after the initial modification check', async () => {
            const deps = buildDeps({
                subscription: buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' }),
                model: buildModel({
                    planIDs: { [PLANS.DRIVE]: 1 },
                    cycle: CYCLE.YEARLY,
                    initialCheckComplete: true,
                }),
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(
                buildModel({
                    planIDs: { [PLANS.DRIVE]: 1 },
                    cycle: CYCLE.YEARLY,
                    initialCheckComplete: true,
                })
            );

            const payload = (deps.paymentsApi.checkSubscription as Mock).mock.calls[0][0];
            expect(payload.ValidateGuards).toBe(false);
        });

        it('returns guard refusals from the check response without stripping pricing', async () => {
            const apiResult = buildCheckResult({
                GuardResult: [{ Code: GUARD_ERROR_CODES.TOO_LITTLE_SPACE, Message: 'raw' }],
                AmountDue: 499,
            });
            const deps = buildDeps({
                subscription: buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' }),
                paymentsApi: { checkSubscription: vi.fn().mockResolvedValue(apiResult) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel({ planIDs: { [PLANS.DRIVE]: 1 }, cycle: CYCLE.YEARLY }));

            expect(deps.setters.setCheckResult).toHaveBeenCalledWith(
                expect.objectContaining({
                    GuardResult: [{ Code: GUARD_ERROR_CODES.TOO_LITTLE_SPACE, Message: 'raw' }],
                    AmountDue: 499,
                })
            );
        });

        it('clears stale guard refusals when re-validating a changed selection', async () => {
            const guardErrors = [{ Code: GUARD_ERROR_CODES.TOO_LITTLE_SPACE, Message: 'raw' }];
            const deps = buildDeps({
                subscription: buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' }),
                model: buildModel({
                    planIDs: { [PLANS.DRIVE]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency: 'EUR',
                    initialCheckComplete: true,
                }),
                checkResult: buildCheckResult({ GuardResult: guardErrors }),
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult({ GuardResult: [] })),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(
                buildModel({ planIDs: { [PLANS.VPN2024]: 1 }, cycle: CYCLE.YEARLY, initialCheckComplete: true })
            );

            expect(deps.setters.setCheckResult).toHaveBeenNthCalledWith(
                1,
                expect.objectContaining({ GuardResult: [] })
            );
        });

        it('keeps the guard verdict on a passive re-check for the same selection', async () => {
            const guardErrors = [{ Code: GUARD_ERROR_CODES.TOO_LITTLE_SPACE, Message: 'raw' }];
            const refusedResult = buildCheckResult({
                GuardResult: guardErrors,
                requestData: { Plans: { [PLANS.DRIVE]: 1 }, Currency: 'EUR', Cycle: CYCLE.YEARLY },
            });
            const passiveResult = buildCheckResult({
                GuardResult: [],
                Currency: 'USD',
                requestData: { Plans: { [PLANS.DRIVE]: 1 }, Currency: 'USD', Cycle: CYCLE.YEARLY },
            });
            const subscription = buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' });
            const modelAfterRefusal = buildModel({
                planIDs: { [PLANS.DRIVE]: 1 },
                cycle: CYCLE.YEARLY,
                currency: 'EUR',
                initialCheckComplete: true,
            });
            const deps = buildDeps({
                subscription,
                model: modelAfterRefusal,
                checkResult: refusedResult,
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(passiveResult),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(
                buildModel({
                    planIDs: { [PLANS.DRIVE]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency: 'USD',
                    initialCheckComplete: true,
                })
            );

            expect(deps.paymentsApi.checkSubscription).toHaveBeenCalledWith(
                expect.objectContaining({ ValidateGuards: false }),
                expect.any(Object)
            );
            expect(deps.setters.setCheckResult).toHaveBeenCalledWith(
                expect.objectContaining({
                    GuardResult: guardErrors,
                    Currency: 'USD',
                })
            );
        });

        it('clears a stale guard verdict when reverting to the current subscription', async () => {
            const guardErrors = [{ Code: GUARD_ERROR_CODES.TOO_LITTLE_SPACE, Message: 'raw' }];
            const refusedResult = buildCheckResult({
                GuardResult: guardErrors,
                requestData: { Plans: { [PLANS.DRIVE]: 1 }, Currency: 'EUR', Cycle: CYCLE.YEARLY },
            });
            const clearedResult = buildCheckResult({
                GuardResult: [],
                requestData: { Plans: { [PLANS.MAIL]: 1 }, Currency: 'EUR', Cycle: CYCLE.YEARLY },
            });
            const subscription = buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' });

            const depsAfterRefusal = buildDeps({
                subscription,
                model: buildModel({
                    planIDs: { [PLANS.DRIVE]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency: 'EUR',
                    initialCheckComplete: true,
                }),
                checkResult: refusedResult,
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(clearedResult),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(depsAfterRefusal));

            await result.current.check(
                buildModel({
                    planIDs: { [PLANS.MAIL]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency: 'EUR',
                    initialCheckComplete: true,
                })
            );

            expect(depsAfterRefusal.paymentsApi.checkSubscription).toHaveBeenCalledWith(
                expect.objectContaining({ ValidateGuards: false }),
                expect.any(Object)
            );
            expect(depsAfterRefusal.setters.setCheckResult).toHaveBeenCalledWith(
                expect.objectContaining({
                    GuardResult: [],
                })
            );
        });
    });

    describe('forbidden plan', () => {
        it('sets optimistic result with AmountDue 0 and paymentForbiddenReason without calling API', async () => {
            vi.mocked(isSubscriptionCheckForbiddenWithReason).mockReturnValueOnce({
                forbidden: true,
                reason: 'already-subscribed',
            });

            const deps = buildDeps();
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(deps.paymentsApi.checkSubscription).not.toHaveBeenCalled();
            expect(deps.setters.setCheckResult).toHaveBeenCalledWith(expect.objectContaining({ AmountDue: 0 }));
            expect(deps.setters.setModel).toHaveBeenCalledWith(
                expect.objectContaining({ paymentForbiddenReason: { forbidden: true, reason: 'already-subscribed' } })
            );
        });
    });

    describe('when an unpaid upcoming subscription renews the current plan and cycle', () => {
        const currentCoupon = 'BF25PROMO';
        const newCoupon = 'RETAIN30';
        const planIDs = { [PLANS.VPN2024]: 1 };
        const subscription = buildSubscription(
            { planIDs, cycle: CYCLE.YEARLY, currency: 'EUR' },
            {
                CouponCode: currentCoupon,
                UpcomingSubscription: buildSubscription(
                    { planIDs, cycle: CYCLE.YEARLY, currency: 'EUR' },
                    { IsPrepaid: false, CouponCode: null }
                ),
            }
        );
        const buildRenewalDeps = (checkSubscription = vi.fn()) =>
            buildDeps({
                subscription,
                multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(subscription),
                paymentsApi: { checkSubscription } as any,
            });
        const buildRenewalModel = (overrides: Partial<Model> = {}) =>
            buildModel({ planIDs, cycle: CYCLE.YEARLY, coupon: currentCoupon, ...overrides });

        beforeEach(async () => {
            const { isSubscriptionCheckForbiddenWithReason: actualIsSubscriptionCheckForbiddenWithReason } =
                await vi.importActual<{
                    isSubscriptionCheckForbiddenWithReason: typeof isSubscriptionCheckForbiddenWithReason;
                }>('@proton/payments/core/subscription/purchase-eligibility');
            vi.mocked(isSubscriptionCheckForbiddenWithReason).mockImplementation(
                actualIsSubscriptionCheckForbiddenWithReason
            );
        });

        it('does not call checkSubscription and reports already-subscribed without a new coupon', async () => {
            const deps = buildRenewalDeps();
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildRenewalModel());

            expect(deps.paymentsApi.checkSubscription).not.toHaveBeenCalled();
            expect(deps.setters.setModel).toHaveBeenCalledWith(
                expect.objectContaining({ paymentForbiddenReason: { forbidden: true, reason: 'already-subscribed' } })
            );
        });

        it('sends the new coupon to checkSubscription and lets the user pay the discounted renewal', async () => {
            const discountedRenewal = buildCheckResult({
                Amount: 8388,
                AmountDue: 5872,
                CouponDiscount: -2516,
                Cycle: CYCLE.YEARLY,
                Coupon: { Code: newCoupon, Description: 'Retention', MaximumRedemptionsPerUser: null },
                SubscriptionMode: SubscriptionMode.ScheduledChargedImmediately,
            });
            const deps = buildRenewalDeps(vi.fn().mockResolvedValue(discountedRenewal));
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildRenewalModel({ gift: newCoupon }), true);

            expect(deps.paymentsApi.checkSubscription).toHaveBeenCalledWith(
                expect.objectContaining({
                    Plans: planIDs,
                    Cycle: CYCLE.YEARLY,
                    Currency: 'EUR',
                    Codes: [newCoupon, currentCoupon],
                }),
                expect.anything()
            );
            expect(deps.setters.setCheckResult).toHaveBeenCalledWith(discountedRenewal);
            expect(deps.setters.setModel).toHaveBeenCalledWith(
                expect.objectContaining({ coupon: newCoupon, paymentForbiddenReason: { forbidden: false } })
            );
            expect(mockCreateNotification).not.toHaveBeenCalled();
        });
    });

    describe('happy path', () => {
        it('calls checkSubscription and updates state on success', async () => {
            const apiResult = buildCheckResult({
                Coupon: { Code: 'PROMO10', Description: 'Promo', MaximumRedemptionsPerUser: null },
                AmountDue: 400,
            });
            const deps = buildDeps({
                paymentsApi: { checkSubscription: vi.fn().mockResolvedValue(apiResult) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(deps.setters.setCheckResult).toHaveBeenCalledWith(apiResult);
            expect(deps.setters.setModel).toHaveBeenCalled();
            expect(deps.callbacks.onCheck).toHaveBeenCalledWith(
                expect.objectContaining({ type: 'success', result: apiResult })
            );
        });

        it('remembers the last valid coupon code for subsequent checks', async () => {
            const firstResult = buildCheckResult({
                Coupon: { Code: 'SAVE20', Description: '', MaximumRedemptionsPerUser: null },
            });
            const secondResult = buildCheckResult({ Coupon: null });
            const checkSubscription = vi.fn().mockResolvedValueOnce(firstResult).mockResolvedValueOnce(secondResult);
            const deps = buildDeps({
                paymentsApi: { checkSubscription } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel()); // seeds the internal ref with SAVE20
            await result.current.check(buildModel());

            const calledModel = (deps.setters.setModel as Mock).mock.calls[1][0] as Model;
            expect(calledModel.coupon).toBe('SAVE20');
        });

        it('preserves gift on model when Gift > 0', async () => {
            const apiResult = buildCheckResult({ Gift: 100, Coupon: null });
            const deps = buildDeps({
                paymentsApi: { checkSubscription: vi.fn().mockResolvedValue(apiResult) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel({ gift: 'GIFTCODE' }));

            const calledModel = (deps.setters.setModel as Mock).mock.calls[0][0] as Model;
            expect(calledModel.gift).toBe('GIFTCODE');
        });

        it('removes gift from model when Gift is 0', async () => {
            const apiResult = buildCheckResult({ Gift: 0, Coupon: null });
            const deps = buildDeps({
                paymentsApi: { checkSubscription: vi.fn().mockResolvedValue(apiResult) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel({ gift: 'GIFTCODE' }));

            const calledModel = (deps.setters.setModel as Mock).mock.calls[0][0] as Model;
            expect(calledModel.gift).toBeUndefined();
        });

        describe('coupon cascade', () => {
            it('uses returned Code when present', async () => {
                const apiResult = buildCheckResult({
                    Coupon: { Code: 'FROMAPI', Description: '', MaximumRedemptionsPerUser: null },
                });
                const deps = buildDeps({
                    paymentsApi: { checkSubscription: vi.fn().mockResolvedValue(apiResult) } as any,
                });
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                await result.current.check(buildModel());

                const calledModel = (deps.setters.setModel as Mock).mock.calls[0][0] as Model;
                expect(calledModel.coupon).toBe('FROMAPI');
            });

            it('falls back to the subscription coupon when Code is empty', async () => {
                const apiResult = buildCheckResult({ Coupon: null });
                const deps = buildDeps({
                    paymentsApi: { checkSubscription: vi.fn().mockResolvedValue(apiResult) } as any,
                    subscription: buildSubscription(undefined, { CouponCode: 'SUB_COUPON' }),
                });
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                await result.current.check(buildModel());

                const calledModel = (deps.setters.setModel as Mock).mock.calls[0][0] as Model;
                expect(calledModel.coupon).toBe('SUB_COUPON');
            });

            it('falls back to latestValidCouponCode when Code and the subscription coupon are both empty', async () => {
                const firstResult = buildCheckResult({
                    Coupon: { Code: 'PREV_VALID', Description: '', MaximumRedemptionsPerUser: null },
                });
                const secondResult = buildCheckResult({ Coupon: null });
                const checkSubscription = vi
                    .fn()
                    .mockResolvedValueOnce(firstResult)
                    .mockResolvedValueOnce(secondResult);
                const deps = buildDeps({
                    paymentsApi: { checkSubscription } as any,
                });
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                await result.current.check(buildModel()); // seeds ref with PREV_VALID
                await result.current.check(buildModel());

                const calledModel = (deps.setters.setModel as Mock).mock.calls[1][0] as Model;
                expect(calledModel.coupon).toBe('PREV_VALID');
            });
        });
    });

    describe('PAY-1822 coupon deduplication', () => {
        it('sends only the subscription coupon in Codes when gift matches it', async () => {
            const deps = buildDeps({
                subscription: buildSubscription(undefined, { CouponCode: 'ACTIVE_COUPON' }),
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel({ gift: 'ACTIVE_COUPON' }));

            const payload = (deps.paymentsApi.checkSubscription as Mock).mock.calls[0][0];
            // Only the subscription coupon code — no gift code alongside it
            expect(payload.Codes).toEqual(['ACTIVE_COUPON']);
        });

        it('sends both gift and auto-coupon when gift differs from the subscription coupon', async () => {
            const deps = buildDeps({
                subscription: buildSubscription(undefined, { CouponCode: 'SUB_COUPON' }),
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel({ gift: 'DIFFERENT_CODE' }));

            const payload = (deps.paymentsApi.checkSubscription as Mock).mock.calls[0][0];
            expect(payload.Codes).toContain('DIFFERENT_CODE');
        });
    });

    describe('offer', () => {
        const checkAndGetPayload = async (model: Partial<Model>) => {
            const deps = buildDeps({
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel(model));

            return (deps.paymentsApi.checkSubscription as Mock).mock.calls[0][0];
        };

        it('sends the offer and the codes together, the backend decides which applies', async () => {
            const payload = await checkAndGetPayload({ offer: 'SPRING', coupon: 'COUPON', gift: 'GIFT' });

            expect(payload.Offer).toBe('SPRING');
            expect(payload.Codes).toEqual(['GIFT', 'COUPON']);
        });

        it('keeps the coupon-only payload without an offer', async () => {
            const payload = await checkAndGetPayload({ coupon: 'COUPON' });

            expect(payload).not.toHaveProperty('Offer');
            expect(payload.Codes).toEqual(['COUPON']);
        });
    });

    describe('ProrationMode', () => {
        it.each([PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT, PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL])(
            'sets ProrationMode.Exact when selectedMethod is %s',
            async (selectedMethod) => {
                const deps = buildDeps({
                    paymentsApi: {
                        checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                    } as any,
                });
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                await result.current.check(buildModel(), false, selectedMethod);

                const payload = (deps.paymentsApi.checkSubscription as Mock).mock.calls[0][0];
                expect(payload.ProrationMode).toBe(ProrationMode.Exact);
            }
        );

        it('sets ProrationMode.Exact when only paymentFacadeSelectedMethodType is SEPA', async () => {
            const deps = buildDeps({
                paymentFacadeSelectedMethodType: PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT,
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel(), false, undefined);

            const payload = (deps.paymentsApi.checkSubscription as Mock).mock.calls[0][0];
            expect(payload.ProrationMode).toBe(ProrationMode.Exact);
        });

        it('does not set ProrationMode for a non-direct-debit method', async () => {
            const deps = buildDeps({
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel(), false, PAYMENT_METHOD_TYPES.CHARGEBEE_CARD);

            const payload = (deps.paymentsApi.checkSubscription as Mock).mock.calls[0][0];
            expect(payload.ProrationMode).toBeUndefined();
        });
    });

    describe('invalid gift code', () => {
        it('shows error notification, focuses gift input, and returns previous checkResult without updating state', async () => {
            const focusMock = vi.fn();
            const previousCheckResult = buildCheckResult({ AmountDue: 999 });
            const deps = buildDeps({
                checkResult: previousCheckResult,
                refs: {
                    plansMapRef: { current: {} as any },
                    giftCodeRef: { current: { focus: focusMock } },
                },
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult({ Gift: 0, Coupon: null })),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            const returnVal = await result.current.check(buildModel({ gift: 'WRONGCODE' }), true);

            expect(mockCreateNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
            expect(focusMock).toHaveBeenCalledTimes(1);
            expect(deps.setters.setCheckResult).not.toHaveBeenCalled();
            expect(deps.setters.setModel).not.toHaveBeenCalled();
            expect(returnVal).toBe(previousCheckResult);
        });

        it('skips gift code validation when wantToApplyNewGiftCode is false', async () => {
            const deps = buildDeps({
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult({ Gift: 0, Coupon: null })),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            // wantToApplyNewGiftCode = false → no notification, state is updated normally
            await result.current.check(buildModel({ gift: 'WRONGCODE' }), false);

            expect(mockCreateNotification).not.toHaveBeenCalled();
            expect(deps.setters.setCheckResult).toHaveBeenCalled();
        });
    });

    describe('abort controller', () => {
        it('aborts the previous in-flight request when called again', async () => {
            const abortSpy = vi.fn();
            const OriginalAbortController = AbortController;
            (global as any).AbortController = class {
                abort = abortSpy;
                signal = new OriginalAbortController().signal;
            };

            try {
                const deps = buildDeps({
                    paymentsApi: {
                        checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                    } as any,
                });
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                await result.current.check(buildModel());
                await result.current.check(buildModel());

                expect(abortSpy).toHaveBeenCalledTimes(1);
            } finally {
                (global as any).AbortController = OriginalAbortController;
            }
        });

        it('only commits the latest selection when an older guarded response settles last', async () => {
            const latestResultGuard = 'latest selection guard';
            let rejectOlderCheck: (reason: unknown) => void = () => {};

            const checkSubscription = vi
                .fn()
                .mockImplementationOnce(
                    (_payload, { signal }: { signal: AbortSignal }) =>
                        new Promise((_resolve, reject) => {
                            rejectOlderCheck = reject;
                            signal.addEventListener('abort', () =>
                                reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
                            );
                        })
                )
                .mockResolvedValueOnce(buildCheckResult({ GuardResult: latestResultGuard as any }));

            const deps = buildDeps({
                subscription: buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' }),
                paymentsApi: { checkSubscription } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            const olderCheck = result.current.check(buildModel({ planIDs: { [PLANS.DRIVE]: 1 }, cycle: CYCLE.YEARLY }));
            const latestCheck = result.current.check(
                buildModel({ planIDs: { [PLANS.VPN2024]: 1 }, cycle: CYCLE.YEARLY })
            );

            await latestCheck;
            rejectOlderCheck(Object.assign(new Error('older response arrives late'), { name: 'AbortError' }));
            await olderCheck;

            expect(deps.setters.setCheckResult).toHaveBeenCalledTimes(1);
            expect(deps.setters.setCheckResult).toHaveBeenCalledWith(
                expect.objectContaining({ GuardResult: latestResultGuard })
            );
            expect(deps.setters.setModel).toHaveBeenCalledTimes(1);
            expect(deps.setters.setModel).toHaveBeenCalledWith(
                expect.objectContaining({ planIDs: { [PLANS.VPN2024]: 1 } })
            );
        });
    });

    describe('normalizeModel', () => {
        const withoutPlanTransitionChecks = (overrides: Partial<UseSubscriptionContainerInnerCheckProps> = {}) =>
            buildDeps({ skipPlanTransitionChecks: false, ...overrides });

        it('calls onPlusToPlusTransition with the plan from plansMap on plus-to-plus transition', async () => {
            const unlockPlan = { ID: 'plan123', Name: 'mail2022' } as any;
            vi.mocked(getIsPlanTransitionForbidden).mockReturnValueOnce({
                type: 'plus-to-plus',
                newPlanName: 'mail2022',
            } as any);

            const deps = withoutPlanTransitionChecks({
                refs: {
                    plansMapRef: { current: { mail2022: unlockPlan } as any },
                    giftCodeRef: { current: null },
                },
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(deps.callbacks.onPlusToPlusTransition).toHaveBeenCalledWith(unlockPlan);
        });

        it('updates planIDs to newPlanIDs on lumo-plus transition', async () => {
            const newPlanIDs = { lumo: 1 };
            vi.mocked(getIsPlanTransitionForbidden).mockReturnValueOnce({
                type: 'lumo-plus',
                newPlanIDs,
            } as any);

            const deps = withoutPlanTransitionChecks();
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            const calledModel = (deps.setters.setModel as Mock).mock.calls[0][0] as Model;
            expect(calledModel.planIDs).toMatchObject(newPlanIDs);
        });

        it('calls onVisionaryDowngradeHide for non-visionary transitions', async () => {
            vi.mocked(getIsPlanTransitionForbidden).mockReturnValueOnce(null);

            const deps = withoutPlanTransitionChecks();
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(deps.callbacks.onVisionaryDowngradeHide).toHaveBeenCalled();
        });

        it('proceeds normally when visionary downgrade is confirmed', async () => {
            vi.mocked(getIsPlanTransitionForbidden).mockReturnValueOnce({ type: 'visionary-downgrade' } as any);

            const deps = withoutPlanTransitionChecks();
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(deps.callbacks.onVisionaryDowngradeWarning).toHaveBeenCalled();
            expect(deps.paymentsApi.checkSubscription).toHaveBeenCalled();
        });

        it('returns undefined and skips state updates when visionary downgrade is cancelled', async () => {
            vi.mocked(getIsPlanTransitionForbidden).mockReturnValueOnce({ type: 'visionary-downgrade' } as any);

            const deps = withoutPlanTransitionChecks({
                subscription: buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.MONTHLY, currency: 'EUR' }),
                model: buildModel({
                    planIDs: { [PLANS.MAIL]: 1 },
                    cycle: CYCLE.MONTHLY,
                    currency: 'EUR',
                    initialCheckComplete: true,
                }),
                callbacks: {
                    runAdditionalEstimations: vi.fn().mockResolvedValue(undefined),
                    shouldPassIsTrial: vi.fn().mockReturnValue(false),
                    onPlusToPlusTransition: vi.fn(),
                    onVisionaryDowngradeWarning: vi.fn().mockRejectedValue(new Error('cancelled')),
                    onVisionaryDowngradeHide: vi.fn(),
                },
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            const returnVal = await result.current.check(
                buildModel({
                    planIDs: { [PLANS.MAIL]: 1 },
                    cycle: CYCLE.MONTHLY,
                    currency: 'EUR',
                    initialCheckComplete: true,
                })
            );

            expect(returnVal).toBeUndefined();
            expect(deps.paymentsApi.checkSubscription).not.toHaveBeenCalled();
            expect(deps.setters.setCheckResult).not.toHaveBeenCalled();
            expect(deps.setters.setModel).not.toHaveBeenCalled();
        });

        it('keeps the guard verdict when visionary downgrade is cancelled', async () => {
            const guardErrors = [{ Code: GUARD_ERROR_CODES.TOO_LITTLE_SPACE, Message: 'raw' }];
            vi.mocked(getIsPlanTransitionForbidden).mockReturnValueOnce({ type: 'visionary-downgrade' } as any);

            const deps = withoutPlanTransitionChecks({
                subscription: buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' }),
                model: buildModel({
                    planIDs: { [PLANS.DRIVE]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency: 'EUR',
                    initialCheckComplete: true,
                }),
                checkResult: buildCheckResult({ GuardResult: guardErrors }),
                callbacks: {
                    runAdditionalEstimations: vi.fn().mockResolvedValue(undefined),
                    shouldPassIsTrial: vi.fn().mockReturnValue(false),
                    onPlusToPlusTransition: vi.fn(),
                    onVisionaryDowngradeWarning: vi.fn().mockRejectedValue(new Error('cancelled')),
                    onVisionaryDowngradeHide: vi.fn(),
                },
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(
                buildModel({ planIDs: { [PLANS.VPN2024]: 1 }, cycle: CYCLE.YEARLY, initialCheckComplete: true })
            );

            expect(deps.paymentsApi.checkSubscription).not.toHaveBeenCalled();
            expect(deps.setters.setModel).not.toHaveBeenCalled();
            expect(deps.setters.setCheckResult).not.toHaveBeenCalled();
        });

        it('sends ValidateGuards: false after plus-to-plus reverts to the current subscription', async () => {
            vi.mocked(getIsPlanTransitionForbidden).mockReturnValueOnce({
                type: 'plus-to-plus',
                newPlanName: 'mail2022',
            } as any);

            const subscription = buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' });
            const deps = withoutPlanTransitionChecks({
                subscription,
                model: buildModel({
                    planIDs: { [PLANS.MAIL]: 1 },
                    cycle: CYCLE.YEARLY,
                    currency: 'EUR',
                    initialCheckComplete: true,
                }),
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(
                buildModel({ planIDs: { [PLANS.DRIVE]: 1 }, cycle: CYCLE.YEARLY, initialCheckComplete: true })
            );

            expect(deps.paymentsApi.checkSubscription).toHaveBeenCalledWith(
                expect.objectContaining({ ValidateGuards: false, Plans: { [PLANS.MAIL]: 1 } }),
                expect.any(Object)
            );
        });

        it('skips getIsPlanTransitionForbidden when skipPlanTransitionChecks is true', async () => {
            const deps = buildDeps({ skipPlanTransitionChecks: true });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(getIsPlanTransitionForbidden).not.toHaveBeenCalled();
        });
    });

    describe('lastCheckFailed', () => {
        it('is false before any check', () => {
            const deps = buildDeps();
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            expect(result.current.lastCheckFailed).toBe(false);
        });

        it('becomes true when the check fails', async () => {
            const deps = buildDeps({
                paymentsApi: {
                    checkSubscription: vi.fn().mockRejectedValue({ status: 422, data: { Code: 2000 } }),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await act(async () => {
                await result.current.check(buildModel());
            });

            expect(result.current.lastCheckFailed).toBe(true);
        });

        it('becomes false again when a later check succeeds', async () => {
            const checkSubscription = vi
                .fn()
                .mockRejectedValueOnce({ status: 422, data: { Code: 2000 } })
                .mockResolvedValueOnce(buildCheckResult());
            const deps = buildDeps({ paymentsApi: { checkSubscription } as any });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await act(async () => {
                await result.current.check(buildModel());
            });
            expect(result.current.lastCheckFailed).toBe(true);

            await act(async () => {
                await result.current.check(buildModel());
            });
            expect(result.current.lastCheckFailed).toBe(false);
        });

        it('stays false when the check is aborted', async () => {
            const abortError = Object.assign(new Error('aborted'), { name: 'AbortError' });
            const deps = buildDeps({
                paymentsApi: { checkSubscription: vi.fn().mockRejectedValue(abortError) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await act(async () => {
                await result.current.check(buildModel());
            });

            expect(result.current.lastCheckFailed).toBe(false);
        });

        it('becomes false when the selection is the free plan', async () => {
            const deps = buildDeps({
                paymentsApi: {
                    checkSubscription: vi.fn().mockRejectedValue({ status: 422, data: { Code: 2000 } }),
                } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await act(async () => {
                await result.current.check(buildModel());
            });
            await act(async () => {
                await result.current.check(buildModel({ planIDs: {} }));
            });

            expect(result.current.lastCheckFailed).toBe(false);
        });
    });

    describe('error handling', () => {
        it('returns undefined silently on AbortError without touching state', async () => {
            const abortError = new Error('aborted');
            abortError.name = 'AbortError';
            const deps = buildDeps({
                paymentsApi: { checkSubscription: vi.fn().mockRejectedValue(abortError) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(deps.setters.setCheckResult).not.toHaveBeenCalled();
            expect(deps.setters.setModel).not.toHaveBeenCalled();
            expect(deps.callbacks.onCheck).not.toHaveBeenCalled();
        });

        it('calls setModel with NETWORK_ERROR step on OfflineError', async () => {
            const offlineError = new Error('offline');
            offlineError.name = 'OfflineError';
            const deps = buildDeps({
                paymentsApi: { checkSubscription: vi.fn().mockRejectedValue(offlineError) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(deps.setters.setModel).toHaveBeenCalledWith(
                expect.objectContaining({ step: SUBSCRIPTION_STEPS.NETWORK_ERROR })
            );
        });

        it('opens VAT modal and does not call onCheck on VatReverseChargeNotSupportedError', async () => {
            const vatError = new VatReverseChargeNotSupportedError();
            const deps = buildDeps({
                paymentsApi: { checkSubscription: vi.fn().mockRejectedValue(vatError) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(deps.setters.setVatReverseChargeErrorModal).toHaveBeenCalledWith(true);
            expect(deps.callbacks.onCheck).not.toHaveBeenCalled();
        });

        it('calls onCheck with type error for unknown errors', async () => {
            const unknownError = new Error('something went wrong');
            const deps = buildDeps({
                paymentsApi: { checkSubscription: vi.fn().mockRejectedValue(unknownError) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(deps.callbacks.onCheck).toHaveBeenCalledWith(
                expect.objectContaining({ type: 'error', error: unknownError })
            );
        });

        it('notifies about an API error that has no dedicated UI', async () => {
            const forbiddenError = {
                status: 403,
                data: { Code: 2011, Error: 'You do not have permission to modify your subscription' },
            };
            const deps = buildDeps({
                paymentsApi: { checkSubscription: vi.fn().mockRejectedValue(forbiddenError) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(mockCreateNotification).toHaveBeenCalledWith({
                text: 'You do not have permission to modify your subscription',
                type: 'error',
            });
        });

        describe('refused first check', () => {
            const refusal = {
                status: 422,
                data: { Code: 2000, Error: 'Unable to combine the new plan with the existing subscriptions.' },
            };
            const buildRefusedDeps = (model: Model, onInitialCheckRefused?: (message: string) => void) => {
                const deps = buildDeps({
                    model,
                    paymentsApi: { checkSubscription: vi.fn().mockRejectedValue(refusal) } as any,
                });
                deps.callbacks.onInitialCheckRefused = onInitialCheckRefused;
                return deps;
            };

            it('hands the backend message to onInitialCheckRefused instead of notifying', async () => {
                const onInitialCheckRefused = vi.fn();
                const deps = buildRefusedDeps(buildModel(), onInitialCheckRefused);
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                await result.current.check(buildModel());

                expect(onInitialCheckRefused).toHaveBeenCalledWith(
                    'Unable to combine the new plan with the existing subscriptions.'
                );
                expect(mockCreateNotification).not.toHaveBeenCalled();
            });

            it('notifies when no parent handles the refusal', async () => {
                const deps = buildRefusedDeps(buildModel());
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                await result.current.check(buildModel());

                expect(mockCreateNotification).toHaveBeenCalledWith({
                    text: 'Unable to combine the new plan with the existing subscriptions.',
                    type: 'error',
                });
            });

            it('notifies about a refusal after the first check', async () => {
                const onInitialCheckRefused = vi.fn();
                const deps = buildRefusedDeps(buildModel({ initialCheckComplete: true }), onInitialCheckRefused);
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                await result.current.check(buildModel({ initialCheckComplete: true }));

                expect(onInitialCheckRefused).not.toHaveBeenCalled();
                expect(mockCreateNotification).toHaveBeenCalledWith({
                    text: 'Unable to combine the new plan with the existing subscriptions.',
                    type: 'error',
                });
            });

            it('notifies about a first check that failed for another reason', async () => {
                const onInitialCheckRefused = vi.fn();
                const deps = buildDeps({
                    paymentsApi: {
                        checkSubscription: vi
                            .fn()
                            .mockRejectedValue({ status: 403, data: { Code: 2011, Error: 'Not allowed' } }),
                    } as any,
                });
                deps.callbacks.onInitialCheckRefused = onInitialCheckRefused;
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                await result.current.check(buildModel());

                expect(onInitialCheckRefused).not.toHaveBeenCalled();
                expect(mockCreateNotification).toHaveBeenCalledWith({ text: 'Not allowed', type: 'error' });
            });

            const rejectWhenAborted = (_data: unknown, { signal }: { signal: AbortSignal }) =>
                new Promise((_, reject) => {
                    signal.addEventListener('abort', () =>
                        reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
                    );
                });

            const buildDepsWithChecks = (checkSubscription: Mock) => {
                const onInitialCheckRefused = vi.fn();
                const deps = buildDeps({ paymentsApi: { checkSubscription } as any });
                deps.callbacks.onInitialCheckRefused = onInitialCheckRefused;
                return { deps, onInitialCheckRefused };
            };

            it('notifies about a refused cycle change made after the first check failed', async () => {
                const { deps, onInitialCheckRefused } = buildDepsWithChecks(
                    vi
                        .fn()
                        .mockRejectedValueOnce({ status: 500, data: { Code: 2000, Error: 'Internal error' } })
                        .mockRejectedValueOnce(refusal)
                );
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                await result.current.check(buildModel());
                await result.current.check(buildModel({ cycle: CYCLE.YEARLY }));

                expect(onInitialCheckRefused).not.toHaveBeenCalled();
                expect(mockCreateNotification).toHaveBeenLastCalledWith({
                    text: 'Unable to combine the new plan with the existing subscriptions.',
                    type: 'error',
                });
            });

            it('notifies about a refused cycle change that aborted the first check', async () => {
                const { deps, onInitialCheckRefused } = buildDepsWithChecks(
                    vi.fn().mockImplementationOnce(rejectWhenAborted).mockRejectedValueOnce(refusal)
                );
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                const firstCheck = result.current.check(buildModel());
                await result.current.check(buildModel({ cycle: CYCLE.YEARLY }));
                await firstCheck;

                expect(onInitialCheckRefused).not.toHaveBeenCalled();
                expect(mockCreateNotification).toHaveBeenCalledWith({
                    text: 'Unable to combine the new plan with the existing subscriptions.',
                    type: 'error',
                });
            });

            it('hands over a refusal of the opening selection when its first check was aborted by a repeat', async () => {
                const { deps, onInitialCheckRefused } = buildDepsWithChecks(
                    vi.fn().mockImplementationOnce(rejectWhenAborted).mockRejectedValueOnce(refusal)
                );
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                const firstCheck = result.current.check(buildModel());
                await result.current.check(buildModel());
                await firstCheck;

                expect(onInitialCheckRefused).toHaveBeenCalledWith(
                    'Unable to combine the new plan with the existing subscriptions.'
                );
                expect(mockCreateNotification).not.toHaveBeenCalled();
            });

            it('hands over a refusal of the opening selection retried after a failed check', async () => {
                const { deps, onInitialCheckRefused } = buildDepsWithChecks(
                    vi
                        .fn()
                        .mockRejectedValueOnce({ status: 500, data: { Code: 2000, Error: 'Internal error' } })
                        .mockRejectedValueOnce(refusal)
                );
                const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

                await result.current.check(buildModel());
                await result.current.check(buildModel());

                expect(onInitialCheckRefused).toHaveBeenCalledWith(
                    'Unable to combine the new plan with the existing subscriptions.'
                );
            });
        });

        it('does not notify about connection issues, which the NETWORK_ERROR step covers', async () => {
            const offlineError = new Error('offline');
            offlineError.name = 'OfflineError';
            const deps = buildDeps({
                paymentsApi: { checkSubscription: vi.fn().mockRejectedValue(offlineError) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(mockCreateNotification).not.toHaveBeenCalled();
        });

        it('does not notify about errors without a message', async () => {
            const deps = buildDeps({
                paymentsApi: { checkSubscription: vi.fn().mockRejectedValue(new Error('boom')) } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(mockCreateNotification).not.toHaveBeenCalled();
        });

        it('still commits state even if runAdditionalChecks throws', async () => {
            const deps = buildDeps({
                paymentsApi: {
                    checkSubscription: vi.fn().mockResolvedValue(buildCheckResult()),
                } as any,
                callbacks: {
                    runAdditionalEstimations: vi.fn().mockRejectedValue(new Error('additional check failed')),
                    shouldPassIsTrial: vi.fn().mockReturnValue(false),
                    onPlusToPlusTransition: vi.fn(),
                    onVisionaryDowngradeWarning: vi.fn().mockResolvedValue(undefined),
                    onVisionaryDowngradeHide: vi.fn(),
                },
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel());

            expect(deps.setters.setCheckResult).toHaveBeenCalled();
            expect(deps.setters.setModel).toHaveBeenCalled();
        });
    });

    describe('with web Mail Plus yearly and web Lumo Plus monthly', () => {
        const webMailPlus = buildSubscription(
            { planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'EUR' },
            { CouponCode: 'MAILPLUS' }
        );
        const webLumoPlus = buildLumoSubscription(PLANS.LUMO, {
            ID: 'lumo-plus',
            Cycle: CYCLE.MONTHLY,
            CouponCode: 'LUMOPLUS',
        });
        const buildTwoSubscriptionDeps = (overrides: Partial<UseSubscriptionContainerInnerCheckProps> = {}) =>
            buildDeps({
                subscription: { ...webMailPlus, SecondarySubscriptions: [webLumoPlus] },
                multiSubscriptionContext: buildMultiSubscriptionContext([webMailPlus, webLumoPlus]),
                ...overrides,
            });
        const lumoUltraYearly = buildModel({ planIDs: { [PLANS.LUMO_ULTRA]: 1 }, cycle: CYCLE.YEARLY });

        it('falls back to the coupon of the subscription the selection changes', async () => {
            const deps = buildTwoSubscriptionDeps();
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(lumoUltraYearly);

            const calledModel = (deps.setters.setModel as Mock).mock.calls[0][0] as Model;
            expect(calledModel.coupon).toBe('LUMOPLUS');
        });

        it('checks the transition against the changed subscription and resets plus-to-plus to its plan', async () => {
            vi.mocked(getIsPlanTransitionForbidden).mockReturnValueOnce({
                type: 'plus-to-plus',
                newPlanName: PLANS.LUMO_ULTRA,
            } as any);
            const deps = buildTwoSubscriptionDeps({ skipPlanTransitionChecks: false });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(lumoUltraYearly);

            expect(getIsPlanTransitionForbidden).toHaveBeenCalledWith({
                plansMap: expect.anything(),
                planIDs: { [PLANS.LUMO_ULTRA]: 1 },
                multiSubscriptionContext: deps.multiSubscriptionContext,
            });
            const calledModel = (deps.setters.setModel as Mock).mock.calls[0][0] as Model;
            expect(calledModel.planIDs).toEqual({ [PLANS.LUMO]: 1 });
        });

        it('prefers the cycle of the changed subscription after a forced plan replacement', async () => {
            vi.mocked(getIsPlanTransitionForbidden).mockReturnValueOnce({
                type: 'lumo-plus',
                newPlanIDs: { [PLANS.LUMO_ULTRA]: 1 },
            } as any);
            const deps = buildTwoSubscriptionDeps({ skipPlanTransitionChecks: false });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(lumoUltraYearly);

            const calledModel = (deps.setters.setModel as Mock).mock.calls[0][0] as Model;
            expect(calledModel.cycle).toBe(CYCLE.MONTHLY);
        });

        it('treats a new subscription next to Mail Plus like a purchase without a subscription', async () => {
            const deps = buildDeps({
                subscription: webMailPlus,
                multiSubscriptionContext: buildMultiSubscriptionContext([webMailPlus]),
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel({ planIDs: { [PLANS.LUMO]: 1 }, cycle: CYCLE.MONTHLY }));

            expect(deps.paymentsApi.checkSubscription).toHaveBeenCalledWith(
                expect.objectContaining({ Codes: [], ValidateGuards: false }),
                expect.any(Object)
            );
            const calledModel = (deps.setters.setModel as Mock).mock.calls[0][0] as Model;
            expect(calledModel.coupon).toBe('');
        });

        it('starts a web purchase next to a lone App Store Lumo Plus subscription without its coupon or guards, with the flag off', async () => {
            const appStoreLumoPlus = buildLumoSubscription(PLANS.LUMO, {
                External: SubscriptionPlatform.iOS,
                CouponCode: 'APPSTORELUMO',
            });
            const deps = buildDeps({
                subscription: appStoreLumoPlus,
                multiSubscriptionContext: buildMultiSubscriptionContext([appStoreLumoPlus], false),
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(buildModel({ planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.YEARLY }));

            expect(deps.paymentsApi.checkSubscription).toHaveBeenCalledWith(
                expect.objectContaining({ Plans: { [PLANS.MAIL]: 1 }, Codes: [], ValidateGuards: false }),
                expect.any(Object)
            );
        });

        it('does not carry the applied coupon of Mail Plus over to a new Lumo Plus subscription', async () => {
            const checkSubscription = vi
                .fn()
                .mockResolvedValueOnce(
                    buildCheckResult({
                        Coupon: { Code: 'MAILPLUS', Description: '', MaximumRedemptionsPerUser: null },
                    })
                )
                .mockResolvedValueOnce(buildCheckResult({ Coupon: null }));
            const deps = buildDeps({
                subscription: webMailPlus,
                multiSubscriptionContext: buildMultiSubscriptionContext([webMailPlus]),
                paymentsApi: { checkSubscription } as any,
            });
            const { result } = componentsHookRenderer(() => useSubscriptionContainerInnerCheck(deps));

            await result.current.check(
                buildModel({
                    planIDs: { [PLANS.MAIL]: 1 },
                    cycle: CYCLE.YEARLY,
                    coupon: 'MAILPLUS',
                    couponCarriedFromSubscriptionID: webMailPlus.ID,
                })
            );
            const mailPlusModel = (deps.setters.setModel as Mock).mock.calls[0][0] as Model;
            await result.current.check({ ...mailPlusModel, planIDs: { [PLANS.LUMO]: 1 }, cycle: CYCLE.MONTHLY });

            expect(checkSubscription.mock.calls.map(([payload]) => payload.Codes)).toEqual([['MAILPLUS'], []]);
            const lumoPlusModel = (deps.setters.setModel as Mock).mock.calls[1][0] as Model;
            expect(lumoPlusModel.coupon).toBe('');
        });
    });
});
