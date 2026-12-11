import isDeepEqual from 'lodash/isEqual';
import { c } from 'ttag';

import { canBuyPassLifetime } from '@proton/payments-ui/ui/subscriptions/eligibility';
import { getPaymentMethods, getSubscription } from '@proton/payments/core/api/api';
import type { BillingAddress } from '@proton/payments/core/billing-address/billing-address';
import { getOptimisticCheckResult } from '@proton/payments/core/checkout';
import {
    type ADDON_NAMES,
    COUPON_CODES,
    CYCLE,
    FREE_SUBSCRIPTION,
    type PAYMENT_METHOD_TYPES,
    PLANS,
    PLAN_NAMES,
} from '@proton/payments/core/constants';
import { getDefaultMainCurrency, getPreferredCurrency } from '@proton/payments/core/currencies';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import { VatReverseChargeNotSupportedError, getIsPurchaseRefused } from '@proton/payments/core/errors';
import type {
    Currency,
    CycleMapping,
    FreeSubscription,
    PaymentStatus,
    PaymentsApi,
    PlanIDs,
    SavedPaymentMethod,
} from '@proton/payments/core/interface';
import { getAddonsFromIDs, getPlanFromIDs, hasPlanIDs, switchPlan } from '@proton/payments/core/planIDs';
import { getPrice } from '@proton/payments/core/price-helpers';
import { getIsPlanTransitionForbidden } from '@proton/payments/core/subscription/forbidden-plan-transition';
import { FREE_PLAN, getFreeCheckResult } from '@proton/payments/core/subscription/freePlans';
import {
    canStartSelfServeTrial,
    getAutoCoupon,
    getHas2025OfferCoupon,
    getNormalCycleFromCustomCycle,
    getPlan,
} from '@proton/payments/core/subscription/helpers';
import { getWebSubscriptions } from '@proton/payments/core/subscription/helpers/external-management';
import type { FullPlansMap, Subscription, SubscriptionEstimation } from '@proton/payments/core/subscription/interface';
import {
    type MultiSubscriptionContext,
    createMultiSubscriptionContext,
    noSubscriptionContext,
} from '@proton/payments/core/subscription/multi-subscription-context';
import { getPlansMap, hasCycle } from '@proton/payments/core/subscription/plans-map-wrapper';
import {
    getChangedSubscriptionTerm,
    getGrantedProductFlags,
    getPurchaseOutcome,
    isForbiddenModification,
    isSubscriptionCheckForbidden,
} from '@proton/payments/core/subscription/purchase-eligibility';
import { SelectedPlan } from '@proton/payments/core/subscription/selected-plan';
import { isFreeSubscription, isValidPlanName } from '@proton/payments/core/type-guards';
import { type PaymentsComponent, tracePaymentError } from '@proton/payments/sentry/capture';
import type { ActiveSession, ResumedSessionResult } from '@proton/shared/lib/authentication/persistedSessionHelper';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import type { User } from '@proton/shared/lib/interfaces/User';
import { getOrganization } from '@proton/shared/lib/organization/api';
import {
    getHasPlusPlan,
    getIsB2BAudienceFromPlan,
    getPlanCurrencyFromPlanIDs,
    getPlanFromPlanIDs,
    getPlanNameFromIDs,
    isLifetimePlanSelected,
} from '@proton/shared/lib/payments/plan/helpers';
import type { Plan, PlansMap, StrictPlan, SubscriptionPlan } from '@proton/shared/lib/payments/plan/interface';
import {
    formatUser,
    canPay as getCanPay,
    isAdmin as getIsAdmin,
    hasPaidDrive,
    hasPaidLumo,
    hasPaidMail,
    hasPaidPass,
    hasPaidWallet,
    hasPassLifetime,
} from '@proton/shared/lib/user/helpers';

import { partnerWhitelist } from '../../api/partner';
import { getCheckSubscriptionData, getSubscriptionPrices } from '../signup/helper';
import type { SessionData, SignupCacheResult, SubscriptionData } from '../signup/interfaces';
import type {
    Options,
    PlanCard,
    PlanParameters,
    SignupConfiguration,
    SignupModelV2,
    SignupParameters2,
    Upsell,
} from './interface';
import { UpsellTypes, isRegularPlanCard } from './interface';

const getIsBundleB2BPlan = (plan: PLANS | ADDON_NAMES | undefined) => {
    return [PLANS.BUNDLE_PRO, PLANS.BUNDLE_PRO_2024].some((bundlePlan) => plan === bundlePlan);
};

export const getFreeSubscriptionData = (
    subscriptionData: Omit<SubscriptionData, 'checkResult' | 'planIDs' | 'payment' | 'zipCodeValid'>
): SubscriptionData => {
    return {
        ...subscriptionData,
        checkResult: getFreeCheckResult(
            subscriptionData.currency,
            // "Reset" the cycle because the custom cycles are only valid with a coupon
            getNormalCycleFromCustomCycle(subscriptionData.cycle)
        ),
        planIDs: {},
        payment: undefined,
    };
};

export const getSubscriptionData = async (
    paymentsApi: PaymentsApi,
    options: Options & {
        info?: boolean;
        trial?: boolean;
        subscription?: Subscription;
        multiSubscriptionContext: MultiSubscriptionContext;
    }
): Promise<SubscriptionData> => {
    const checkResultPromise = (async () => {
        const planIDs = options.planIDs ?? {};

        if (
            isSubscriptionCheckForbidden(options.multiSubscriptionContext, {
                planIDs,
                cycle: options.cycle,
            })
        ) {
            return getOptimisticCheckResult({
                plansMap: options.plansMap,
                planIDs,
                cycle: options.cycle,
                currency: options.currency,
            });
        }

        return getSubscriptionPrices({
            paymentsApi,
            planIDs,
            currency: options.currency,
            cycle: options.cycle,
            billingAddress: options.billingAddress,
            coupon: options.coupon,
            offer: options.offer,
            trial: options.trial,
            ValidateBillingAddress: options.ValidateBillingAddress,
            VatId: options.VatId,
            subscription: options.subscription,
            provisioningToken: options.provisioningToken,
            entitlementCatalog: options.entitlementCatalog,
        });
    })();

    const { checkResult, planIDs, vatReverseChargeNotSupported, checkRefused } = await checkResultPromise
        .then((checkResult) => {
            return {
                checkResult,
                planIDs: options.planIDs,
                vatReverseChargeNotSupported: false,
                checkRefused: false,
            };
        })
        .catch((error) => {
            if (!options?.info) {
                const checkResult = getFreeCheckResult(
                    options.currency,
                    // "Reset" the cycle because the custom cycles are only valid with a coupon
                    getNormalCycleFromCustomCycle(options.cycle)
                );

                return {
                    checkResult,
                    planIDs: undefined,
                    vatReverseChargeNotSupported: error instanceof VatReverseChargeNotSupportedError,
                    checkRefused: getIsPurchaseRefused(error),
                };
            }

            // If this is only an "informational" call, like what we would display in a plan/cycle card at signup, we can calculate the price optimistically
            return {
                checkResult: {
                    ...getOptimisticCheckResult(options),
                    Currency: options.currency,
                    PeriodEnd: 0,
                },
                planIDs: options.planIDs,
                // for informational calls, we don't want to trigger VAT reverse charge modal. Let the info calls have
                // the optimistic fallback in case of error.
                vatReverseChargeNotSupported: false,
                checkRefused: false,
            };
        });

    return {
        cycle: checkResult.Cycle,
        currency: checkResult.Currency,
        checkResult,
        planIDs: planIDs || {},
        skipUpsell: options.skipUpsell ?? false,
        billingAddress: options.billingAddress,
        vatReverseChargeNotSupported,
        checkRefused,
    };
};

const hasSelectedPlan = (plan: Plan | undefined, plans: (PLANS | ADDON_NAMES)[]): plan is Plan => {
    return plans.some((planName) => plan?.Name === planName);
};

const getUnlockPlanName = (toApp: APP_NAMES | undefined) => {
    if (toApp === APPS.PROTONPASS) {
        return PLANS.PASS;
    }
    if (toApp === APPS.PROTONMAIL || toApp === APPS.PROTONCALENDAR) {
        return PLANS.MAIL;
    }
    if (toApp === APPS.PROTONDRIVE) {
        return PLANS.DRIVE;
    }
    return PLANS.MAIL;
};

const getSafePlan = (plansMap: PlansMap, planName: PLANS | ADDON_NAMES) => {
    const plan = plansMap[planName];
    if (!plan) {
        throw new Error('Missing plan');
    }
    return plan;
};

const getDefaultUpsellData = ({
    plansMap,
    currentPlan,
    toApp,
}: {
    plansMap: PlansMap;
    currentPlan?: SubscriptionPlan | undefined;
    toApp: APP_NAMES | undefined;
}) => {
    return {
        plan: undefined,
        addons: undefined,
        unlockPlan: plansMap[getUnlockPlanName(toApp)],
        currentPlan,
        mode: UpsellTypes.PLANS,
        subscriptionOptions: {},
    };
};

const getUpsellDataHelper = (
    planIDs: PlanIDs | undefined,
    plansMap: PlansMap,
    defaultUpsellData: ReturnType<typeof getDefaultUpsellData>
) => {
    const plan = planIDs ? getPlanNameFromIDs(planIDs) : undefined;
    const addons = getAddonsFromIDs(planIDs ?? {});

    return {
        ...defaultUpsellData,
        addons: Object.keys(addons).length > 0 ? addons : undefined,
        plan: plan ? plansMap[plan] : undefined,
        mode: UpsellTypes.UPSELL,
    };
};

const isPlusPlanIncludedInUnlimited = (
    multiSubscriptionContext: MultiSubscriptionContext,
    planName: PLANS | ADDON_NAMES | undefined
): boolean => {
    if (!planName || !getHasPlusPlan(planName)) {
        return false;
    }
    const { entitlementCatalog } = multiSubscriptionContext;
    const unlimitedProducts = getGrantedProductFlags(entitlementCatalog, { [PLANS.BUNDLE]: 1 });
    const planProducts = getGrantedProductFlags(entitlementCatalog, { [planName]: 1 });
    return planProducts.length > 0 && planProducts.every((product) => unlimitedProducts.includes(product));
};

const needsPlusToPlusUpsell = (
    multiSubscriptionContext: MultiSubscriptionContext,
    selectedPlanName: PLANS | ADDON_NAMES
): boolean => {
    const outcome = getPurchaseOutcome(multiSubscriptionContext, { [selectedPlanName]: 1 });
    if (outcome.type !== 'replaces') {
        return false;
    }
    const replacedPlanName = getPlan(outcome.subscription)?.Name;
    const changesTheSamePlanNextToOtherSubscriptions =
        replacedPlanName === selectedPlanName && multiSubscriptionContext.subscriptions.length > 1;
    return (
        !changesTheSamePlanNextToOtherSubscriptions &&
        isPlusPlanIncludedInUnlimited(multiSubscriptionContext, replacedPlanName) &&
        isPlusPlanIncludedInUnlimited(multiSubscriptionContext, selectedPlanName)
    );
};

const isRefusedNextToSeveralWebSubscriptions = (
    multiSubscriptionContext: MultiSubscriptionContext,
    planIDs: PlanIDs
): boolean => {
    return (
        getWebSubscriptions(multiSubscriptionContext.subscriptions).length > 1 &&
        getPurchaseOutcome(multiSubscriptionContext, planIDs).type === 'refused'
    );
};

export const isUnavailableNextToSubscriptions = (
    multiSubscriptionContext: MultiSubscriptionContext,
    planIDs: PlanIDs
): boolean =>
    isForbiddenModification(multiSubscriptionContext, planIDs) ||
    isRefusedNextToSeveralWebSubscriptions(multiSubscriptionContext, planIDs);

const getUpsell = ({
    audience,
    currentPlan,
    subscription,
    plansMap,
    options,
    planParameters,
    toApp,
    user,
    multiSubscriptionContext,
}: {
    audience: Audience;
    currentPlan?: SubscriptionPlan | undefined;
    upsellPlanCard?: PlanCard;
    subscription?: Subscription;
    plansMap: PlansMap;
    options: Options;
    planParameters: PlanParameters;
    toApp: APP_NAMES | undefined;
    user: User | undefined;
    multiSubscriptionContext: MultiSubscriptionContext;
}): Upsell => {
    const noUpsell = getDefaultUpsellData({ plansMap, currentPlan, toApp });

    // TODO: WalletEA
    if (toApp === APPS.PROTONWALLET) {
        return noUpsell;
    }

    const getBlackFridayUpsellData = ({
        plan,
        cycle = CYCLE.YEARLY,
        coupon: couponProp,
    }: {
        plan: Plan;
        cycle?: CYCLE;
        coupon?: string;
    }) => {
        const bf25bundlePlans = [PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY] as (PLANS | ADDON_NAMES)[];
        const isBundlePlan = bf25bundlePlans.includes(plan.Name);

        const defaultCoupon = isBundlePlan ? COUPON_CODES.BLACK_FRIDAY_2025_BUNDLE : COUPON_CODES.BLACK_FRIDAY_2025;

        return {
            ...noUpsell,
            plan,
            subscriptionOptions: {
                planIDs: {
                    [plan.Name]: 1,
                },
                cycle,
                coupon: couponProp ?? defaultCoupon,
            },
            mode: UpsellTypes.UPSELL,
        };
    };

    const getUpsellData = (planIDs: PlanIDs = planParameters.planIDs) => {
        return getUpsellDataHelper(planIDs, plansMap, noUpsell);
    };

    if (user && hasPassLifetime(user) && isLifetimePlanSelected(options.planIDs ?? {})) {
        return noUpsell;
    }

    if (currentPlan && planParameters.defined) {
        const lumoPlanBecomesAddonOfChangedSubscription =
            getIsPlanTransitionForbidden({
                plansMap,
                planIDs: planParameters.planIDs,
                multiSubscriptionContext,
            })?.type === 'lumo-plus';
        if (lumoPlanBecomesAddonOfChangedSubscription) {
            return noUpsell;
        }

        if (planParameters.plan.Name === PLANS.VISIONARY) {
            return getUpsellData();
        }

        if (getHas2025OfferCoupon(options.coupon)) {
            if (getHasPlusPlan(currentPlan.Name)) {
                const isValidBundleDuoFamilyFromPlus =
                    options.cycle === CYCLE.YEARLY &&
                    hasSelectedPlan(planParameters.plan, [PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY]);

                if (isValidBundleDuoFamilyFromPlus) {
                    return getBlackFridayUpsellData({ plan: planParameters.plan });
                }
                // Any other selected plan will give yearly bundle
                return getBlackFridayUpsellData({ plan: getSafePlan(plansMap, PLANS.BUNDLE) });
            }

            if (currentPlan.Name === PLANS.BUNDLE) {
                if (options.cycle === CYCLE.YEARLY && hasSelectedPlan(planParameters.plan, [PLANS.DUO, PLANS.FAMILY])) {
                    return getBlackFridayUpsellData({ plan: planParameters.plan });
                }
                return getBlackFridayUpsellData({ plan: getSafePlan(plansMap, PLANS.DUO) });
            }

            if (currentPlan.Name === PLANS.DUO) {
                if (options.cycle === CYCLE.YEARLY && hasSelectedPlan(planParameters.plan, [PLANS.FAMILY])) {
                    return getBlackFridayUpsellData({ plan: planParameters.plan });
                }
                return getBlackFridayUpsellData({ plan: getSafePlan(plansMap, PLANS.FAMILY) });
            }
        } else {
            if (audience === Audience.B2B) {
                if (
                    getIsB2BAudienceFromPlan(planParameters.plan.Name) ||
                    getIsBundleB2BPlan(planParameters.plan.Name)
                ) {
                    return getUpsellData();
                }
                return noUpsell;
            } else {
                if (
                    hasSelectedPlan(planParameters.plan, [PLANS.PASS_LIFETIME]) &&
                    canBuyPassLifetime(user, subscription)
                ) {
                    return getUpsellData();
                }

                if (getHasPlusPlan(currentPlan.Name)) {
                    const selectedPlanName = planParameters.plan.Name;
                    if (
                        hasSelectedPlan(planParameters.plan, [PLANS.PASS_FAMILY, PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY])
                    ) {
                        return getUpsellData();
                    }
                    if (
                        multiSubscriptionContext.lumoMultiSubscriptions &&
                        !needsPlusToPlusUpsell(multiSubscriptionContext, selectedPlanName)
                    ) {
                        return noUpsell;
                    }
                    return getUpsellData({ [PLANS.BUNDLE]: 1 });
                }

                if (currentPlan.Name === PLANS.BUNDLE) {
                    if (hasSelectedPlan(planParameters.plan, [PLANS.DUO, PLANS.FAMILY])) {
                        return getUpsellData();
                    }
                    return getUpsellData({ [PLANS.DUO]: 1 });
                }

                if (currentPlan.Name === PLANS.PASS_FAMILY || currentPlan.Name === PLANS.DUO) {
                    if (hasSelectedPlan(planParameters.plan, [PLANS.DUO, PLANS.FAMILY])) {
                        return getUpsellData();
                    }
                    return getUpsellData({ [PLANS.FAMILY]: 1 });
                }

                if (getIsB2BAudienceFromPlan(currentPlan.Name) && !getIsBundleB2BPlan(planParameters.plan.Name)) {
                    return getUpsellData({ [PLANS.BUNDLE_PRO_2024]: 1 });
                }
            }
        }
    }

    return noUpsell;
};

export const getRelativeUpsellPrice = (
    upsell: Upsell,
    plansMap: PlansMap,
    checkResult: SubscriptionEstimation | undefined,
    subscription: Subscription | FreeSubscription | undefined,
    cycle: CYCLE
) => {
    if (!upsell.currentPlan || !upsell.plan) {
        return 0;
    }

    if (subscription && checkResult && !isFreeSubscription(subscription)) {
        return (
            (checkResult.Amount + (checkResult?.CouponDiscount || 0)) / cycle - subscription.Amount / subscription.Cycle
        );
    }

    const priceCurrentPlan = getPrice({ [upsell.currentPlan.Name]: 1 }, cycle, plansMap);
    const priceUpsell = getPrice({ [upsell.plan.Name]: 1 }, cycle, plansMap);

    return priceUpsell / cycle - priceCurrentPlan / cycle;
};

const hasAccess = ({
    toApp = APPS.PROTONMAIL,
    user,
    audience,
    currentPlan,
}: {
    toApp: APP_NAMES | undefined;
    user: User;
    audience: Audience;
    currentPlan?: SubscriptionPlan;
}) => {
    if (toApp === APPS.PROTONPASS) {
        if (audience === Audience.B2B) {
            return [
                PLANS.PASS_BUSINESS,
                PLANS.VISIONARY,
                PLANS.FAMILY,
                PLANS.BUNDLE_PRO,
                PLANS.BUNDLE_PRO_2024,
                PLANS.BUNDLE_BIZ_2025,
            ].includes(currentPlan?.Name as any);
        }
        return hasPaidPass(user);
    }

    if (toApp && ([APPS.PROTONMAIL, APPS.PROTONCALENDAR] as APP_NAMES[]).includes(toApp)) {
        return hasPaidMail(user);
    }

    if (toApp === APPS.PROTONDRIVE) {
        return hasPaidDrive(user);
    }

    if (toApp === APPS.PROTONWALLET) {
        return hasPaidWallet(user);
    }

    if (toApp === APPS.PROTONLUMO) {
        return hasPaidLumo(user);
    }

    return false;
};

export const getUpdatedPlanIDs = ({
    options,
    plansMap,
    toApp,
    plans,
    organization,
    multiSubscriptionContext,
}: {
    options: {
        planIDs: PlanIDs | undefined;
        cycle: CYCLE;
    };
    multiSubscriptionContext: MultiSubscriptionContext;
    plansMap: PlansMap;
    plans: Plan[];
    toApp: APP_NAMES | undefined;
    organization: Organization | undefined;
}) => {
    if (!organization || !options.planIDs) {
        return;
    }
    const subscription = getChangedSubscriptionTerm(multiSubscriptionContext, options.planIDs);
    if (!subscription) {
        return;
    }
    const currentPlan = getPlan(subscription);
    const planTransitionForbidden = getIsPlanTransitionForbidden({
        plansMap,
        planIDs: options.planIDs,
        multiSubscriptionContext,
    });

    if (planTransitionForbidden?.type === 'lumo-plus') {
        const upsell = getUpsellDataHelper(
            undefined,
            plansMap,
            getDefaultUpsellData({
                plansMap,
                currentPlan,
                toApp,
            })
        );
        return {
            upsell,
            planIDs: planTransitionForbidden.newPlanIDs,
        };
    }

    if (planTransitionForbidden?.type === 'plus-to-plus') {
        const upsell = getUpsellDataHelper(
            { [PLANS.BUNDLE]: 1 },
            plansMap,
            getDefaultUpsellData({
                plansMap,
                currentPlan,
                toApp,
            })
        );
        const planIDs = switchPlan({
            subscription,
            newPlan: PLANS.BUNDLE,
            organization,
            plans,
            multiSubscriptionContext,
        });
        return { upsell, planIDs };
    }

    // not handling visionary-downgrade because V2 signup page already catches it with the AccessModal
};

const handleBf2025LumoAddonEdgeCases = ({
    subscription,
    replacedPlanIDs,
    planIDsSelectedByUser,
    selectedCoupon,
    plansMap,
    currency,
    cycle,
}: {
    subscription: Subscription | FreeSubscription;
    replacedPlanIDs: PlanIDs | undefined;
    planIDsSelectedByUser: PlanIDs | undefined;
    selectedCoupon: string | undefined;
    plansMap: PlansMap;
    currency: Currency;
    cycle: CYCLE;
}) => {
    const currentPlan = SelectedPlan.createFromSubscription(subscription, plansMap);

    {
        const selectedPlanByUser = getPlanNameFromIDs(planIDsSelectedByUser ?? {});

        const userWantsToBuyLumo = currentPlan.getPlanName() !== PLANS.LUMO && selectedPlanByUser === PLANS.LUMO;

        if (userWantsToBuyLumo && getHas2025OfferCoupon(selectedCoupon)) {
            const userStaysOnTheSameCycleAndCurrency = currentPlan.cycle === cycle && currentPlan.currency === currency;
            const hasYearlySubscription = currentPlan.cycle === CYCLE.YEARLY;

            if (userStaysOnTheSameCycleAndCurrency && hasYearlySubscription) {
                return COUPON_CODES.BLACK_FRIDAY_2025_LUMOADDON;
            }

            return COUPON_CODES.BLACK_FRIDAY_2025_LUMOADDON_OMNI;
        }
    }

    {
        const planAfterItWasSwitched = getPlanNameFromIDs(replacedPlanIDs ?? {});

        const userHasLumo = currentPlan.getPlanName() === PLANS.LUMO;
        const userSelectedNonLumo = planAfterItWasSwitched !== PLANS.LUMO;

        const userWantsToBuyNonLumoPlan = userHasLumo && userSelectedNonLumo;
        if (userWantsToBuyNonLumoPlan && getHas2025OfferCoupon(selectedCoupon)) {
            return COUPON_CODES.BLACK_FRIDAY_2025_LUMOADDON_OMNI;
        }
    }

    return selectedCoupon;
};

/**
 * The signup configuration cycles are only the ones offered in the cycle selector. A cycle explicitly requested through
 * the URL (e.g. 6 months for the Cape promotion) is also allowed when the selected plan has pricing for it.
 */
export const getSessionCycle = ({
    signupParameters,
    subscription,
    options,
    availableCycles,
    plansMap,
}: {
    signupParameters: Pick<SignupParameters2, 'cycle'>;
    subscription: Subscription | undefined;
    options: Pick<Options, 'cycle' | 'planIDs'>;
    availableCycles: CYCLE[];
    plansMap: PlansMap;
}): CYCLE => {
    const preferredCycle = signupParameters.cycle || subscription?.Cycle || options.cycle;
    if (availableCycles.includes(preferredCycle)) {
        return preferredCycle;
    }

    const requestedCycle = signupParameters.cycle;
    const plan = getPlanFromIDs(options.planIDs ?? {}, plansMap);
    if (requestedCycle && plan && hasCycle(plan, requestedCycle)) {
        return requestedCycle;
    }

    return Math.max(...availableCycles);
};

type GetEntitlementCatalog = (options: { api: Api }) => Promise<EntitlementCatalog>;

export const loadEntitlementCatalog = async (
    getEntitlementCatalog: GetEntitlementCatalog,
    api: Api,
    component: PaymentsComponent
): Promise<EntitlementCatalog | undefined> => {
    try {
        return await getEntitlementCatalog({ api });
    } catch (error) {
        tracePaymentError(error, { component });
        return undefined;
    }
};

export const getNewAccountOnlyPlanText = (plan: PLANS, plansMap: PlansMap) => {
    const planTitle = plansMap[plan]?.Title ?? PLAN_NAMES[plan];
    return c('Info').t`${planTitle} is only available for new accounts.`;
};

export const getUserInfo = async ({
    api,
    audience,
    paymentsApi,
    user,
    options,
    plansMap,
    plans,
    planParameters,
    signupParameters,
    upsellPlanCard,
    toApp,
    availableCycles,
    lumoMultiSubscriptions,
    getEntitlementCatalog,
    paymentStatus,
    newAccountOnlyPlans,
}: {
    api: Api;
    paymentsApi: PaymentsApi;
    user?: User | undefined;
    options: Options;
    plansMap: PlansMap;
    plans: Plan[];
    audience: Audience;
    upsellPlanCard?: PlanCard;
    planParameters: PlanParameters;
    signupParameters: SignupParameters2;
    toApp: APP_NAMES | undefined;
    availableCycles: CYCLE[];
    lumoMultiSubscriptions: boolean;
    getEntitlementCatalog: GetEntitlementCatalog;
    paymentStatus: PaymentStatus | undefined;
    newAccountOnlyPlans?: PLANS[];
}): Promise<{
    paymentMethods: SavedPaymentMethod[];
    subscription: Subscription | FreeSubscription | undefined;
    subscriptionData: SubscriptionData;
    organization: Organization | undefined;
    multiSubscriptionContext: MultiSubscriptionContext;
    state: SessionData['state'];
    upsell: Upsell;
    defaultPaymentMethod: PAYMENT_METHOD_TYPES | undefined;
}> => {
    if (!user) {
        return {
            paymentMethods: [],
            subscription: undefined,
            subscriptionData: await getSubscriptionData(paymentsApi, {
                ...options,
                multiSubscriptionContext: noSubscriptionContext,
            }),
            organization: undefined,
            multiSubscriptionContext: noSubscriptionContext,
            defaultPaymentMethod: undefined,
            state: {
                payable: true,
                subscribed: false,
                admin: false,
                access: false,
                unavailable: false,
                vatReverseChargeNotSupported: false,
            },
            upsell: getUpsell({
                audience,
                plansMap,
                upsellPlanCard,
                options,
                planParameters,
                toApp,
                user,
                multiSubscriptionContext: noSubscriptionContext,
            }),
        };
    }

    const state = {
        payable: getCanPay(user),
        admin: getIsAdmin(user),
        subscribed: Boolean(user.Subscribed),
        access: false,
        unavailable: false,
        vatReverseChargeNotSupported: false,
    };

    const [paymentMethods, rawSubscription, organization, entitlementCatalog] = await Promise.all([
        state.payable ? getPaymentMethods(api) : [],
        state.payable && state.admin && state.subscribed ? getSubscription(api, user) : FREE_SUBSCRIPTION,
        state.subscribed ? getOrganization({ api }) : undefined,
        lumoMultiSubscriptions
            ? loadEntitlementCatalog(getEntitlementCatalog, api, 'single-signup-v2-user-info')
            : undefined,
    ]);

    const multiSubscriptionContext = createMultiSubscriptionContext({
        lumoMultiSubscriptions,
        subscription: rawSubscription,
        entitlementCatalog,
    });

    const subscription: Subscription | FreeSubscription = rawSubscription.UpcomingSubscription ?? rawSubscription;
    const changedSubscription = getChangedSubscriptionTerm(multiSubscriptionContext, options.planIDs ?? {});

    const currentPlan = (() => {
        const plan = getPlan(changedSubscription);
        if (plan) {
            return plan;
        }
        if (organization && multiSubscriptionContext.subscriptions.length === 0) {
            return plansMap[organization.PlanName];
        }
    })();

    let upsell = getUpsell({
        audience,
        currentPlan,
        subscription: changedSubscription,
        upsellPlanCard,
        plansMap,
        options,
        planParameters,
        toApp,
        user,
        multiSubscriptionContext,
    });

    if (user && hasAccess({ toApp, user, audience, currentPlan })) {
        state.access = true;
    }

    // Disable the access modal and show the upsell flow instead
    if (state.payable && upsell.plan?.Name) {
        state.access = false;
    }

    const cycle = getSessionCycle({
        signupParameters,
        subscription: changedSubscription,
        options,
        availableCycles,
        plansMap,
    });

    let optionsWithSubscriptionDefaults = {
        ...options,
        subscription: changedSubscription,
        cycle,
        currency: options.currency,
        coupon: options.coupon || changedSubscription?.CouponCode || undefined,
    };

    if (upsell.plan) {
        optionsWithSubscriptionDefaults = {
            ...optionsWithSubscriptionDefaults,
            ...upsell.subscriptionOptions,
            planIDs: switchPlan({
                subscription: changedSubscription,
                newPlanIDs: {
                    [upsell.plan.Name]: 1,
                    ...upsell.addons,
                },
                organization,
                plans,
                multiSubscriptionContext,
            }),
        };
    }

    optionsWithSubscriptionDefaults.coupon = handleBf2025LumoAddonEdgeCases({
        subscription: rawSubscription,
        replacedPlanIDs: optionsWithSubscriptionDefaults.planIDs ?? {},
        planIDsSelectedByUser: options.planIDs,
        selectedCoupon: optionsWithSubscriptionDefaults.coupon,
        plansMap,
        currency: optionsWithSubscriptionDefaults.currency,
        cycle: optionsWithSubscriptionDefaults.cycle,
    });

    const replacePlanIfChangeIsForbidden = getUpdatedPlanIDs({
        organization,
        plans,
        toApp,
        options: optionsWithSubscriptionDefaults,
        plansMap,
        multiSubscriptionContext,
    });
    if (replacePlanIfChangeIsForbidden?.upsell) {
        upsell = replacePlanIfChangeIsForbidden.upsell;
    }
    if (replacePlanIfChangeIsForbidden?.planIDs) {
        optionsWithSubscriptionDefaults.planIDs = replacePlanIfChangeIsForbidden.planIDs;
    }

    const currency = getPreferredCurrency({
        paramCurrency: optionsWithSubscriptionDefaults.currency,
        paramPlanName: getPlanNameFromIDs(optionsWithSubscriptionDefaults.planIDs ?? {}),
        paymentStatus,
        plans,
        user: formatUser(user),
        multiSubscriptionContext,
    });
    if (currency !== optionsWithSubscriptionDefaults.currency) {
        optionsWithSubscriptionDefaults.currency = currency;
        optionsWithSubscriptionDefaults.plansMap = getPlansMap(plans, currency, false);
    }

    const finalPlanIDs = optionsWithSubscriptionDefaults.planIDs ?? {};
    if (state.payable && isUnavailableNextToSubscriptions(multiSubscriptionContext, finalPlanIDs)) {
        state.access = false;
        state.unavailable = true;
    }

    if (newAccountOnlyPlans?.some((plan) => finalPlanIDs[plan])) {
        state.access = false;
        state.unavailable = true;
    }

    const subscriptionData = await (() => {
        if (!state.payable || state.access) {
            return getFreeSubscriptionData(optionsWithSubscriptionDefaults);
        }

        return getSubscriptionData(paymentsApi, { ...optionsWithSubscriptionDefaults, multiSubscriptionContext });
    })();

    if (subscriptionData.vatReverseChargeNotSupported) {
        state.vatReverseChargeNotSupported = true;
    }

    if (subscriptionData.checkRefused) {
        state.unavailable = true;
    }

    return {
        paymentMethods,
        defaultPaymentMethod: undefined,
        subscription,
        subscriptionData,
        organization,
        multiSubscriptionContext,
        state,
        upsell,
    };
};

export const getSessionDataFromSignup = (cache: SignupCacheResult): SessionData => {
    const setupData = cache.setupData;
    if (!setupData) {
        throw new Error('Missing setup data');
    }
    return {
        resumedSessionResult: setupData.session,
        flow: 'signup',
        subscription: undefined,
        organization: undefined,
        multiSubscriptionContext: noSubscriptionContext,
        paymentMethods: [],
        defaultPaymentMethod: undefined,
        state: {
            payable: true,
            admin: false,
            subscribed: false,
            access: false,
            unavailable: false,
            vatReverseChargeNotSupported: false,
        },
    };
};

export type SubscriptionDataCycleMapping = Partial<{ [key in PLANS]: CycleMapping<SubscriptionData> }>;
const getPlanCardSubscriptionDataMapping = ({
    result,
    plansMap,
}: {
    result: SubscriptionData[];
    plansMap: PlansMap;
}): SubscriptionDataCycleMapping => {
    return result.reduce<SubscriptionDataCycleMapping>((acc, subscriptionData) => {
        const plan = !hasPlanIDs(subscriptionData.planIDs)
            ? FREE_PLAN
            : getPlanFromPlanIDs(plansMap, subscriptionData.planIDs);
        if (!plan) {
            return acc;
        }
        let cycleMapping = acc[plan.Name as unknown as keyof typeof acc];
        if (!cycleMapping) {
            cycleMapping = {};
            acc[plan.Name as unknown as keyof typeof acc] = cycleMapping;
        }
        cycleMapping[subscriptionData.cycle] = subscriptionData;
        return acc;
    }, {});
};

export const getOtherUserSessions = (sessions: ActiveSession[], userID: string | undefined) =>
    sessions.filter(({ remote }) => remote.UserID !== userID);

export const getOptimisticPlanCardSubscriptionData = ({
    planIDs,
    plansMap,
    cycle,
    billingAddress,
    currency,
}: {
    cycle: CYCLE;
    planIDs: PlanIDs;
    plansMap: PlansMap;
    billingAddress: BillingAddress;
    currency: Currency;
}): SubscriptionData => {
    return {
        planIDs,
        currency,
        cycle,
        checkResult: {
            ...getOptimisticCheckResult({ planIDs, plansMap, cycle, currency }),
            Currency: currency,
            PeriodEnd: 0,
        },
        billingAddress,
    };
};

const getPlansExistForCycle = (planIDs: PlanIDs, plansMap: PlansMap, cycle: CYCLE) =>
    (Object.keys(planIDs) as (PLANS | ADDON_NAMES)[]).every(
        (planName) => plansMap[planName]?.Pricing?.[cycle] !== undefined
    );

interface PlanCardCheckOptions {
    planIDs: PlanIDs;
    cycle: CYCLE;
    currency: Currency;
    plansMap: PlansMap;
    paymentsApi: PaymentsApi;
    offer?: string;
    billingAddress: BillingAddress;
}

const getPricedPlanCardSubscriptionData = async ({
    coupon,
    ...options
}: PlanCardCheckOptions & { coupon: string | undefined }): Promise<SubscriptionData> => {
    // If there's no coupon we can optimistically calculate the price.
    // In addition, if the selected plan doesn't exist, then we don't do the live check call.
    if (!coupon || !getPlansExistForCycle(options.planIDs, options.plansMap, options.cycle)) {
        return getOptimisticPlanCardSubscriptionData(options);
    }

    return getSubscriptionData(options.paymentsApi, {
        ...options,
        coupon,
        info: true,
        VatId: undefined,
        multiSubscriptionContext: noSubscriptionContext,
    });
};

const getPlanCardTrialSubscriptionData = async ({
    coupon,
    ...options
}: PlanCardCheckOptions & { coupon: string | undefined }): Promise<SubscriptionData | undefined> => {
    const trialCheckResult = await options.paymentsApi
        .checkSubscription(
            getCheckSubscriptionData({
                planIDs: options.planIDs,
                currency: options.currency,
                cycle: options.cycle,
                billingAddress: options.billingAddress,
                coupon,
                offer: options.offer,
                trial: true,
                VatId: undefined,
            })
        )
        .catch(() => undefined);
    if (!trialCheckResult) {
        return undefined;
    }

    const optimisticSubscriptionData = getOptimisticPlanCardSubscriptionData(options);
    return {
        ...optimisticSubscriptionData,
        checkResult: { ...trialCheckResult, Amount: optimisticSubscriptionData.checkResult.Amount },
    };
};

const getPlanCardCycleSubscriptionData = async ({
    coupon: maybeCoupon,
    trial,
    ...options
}: PlanCardCheckOptions & { coupon?: string | null; trial?: boolean }): Promise<SubscriptionData> => {
    const coupon =
        maybeCoupon === null
            ? undefined
            : getAutoCoupon({
                  coupon: maybeCoupon,
                  planIDs: options.planIDs,
                  cycle: options.cycle,
                  currency: options.currency,
              });

    if (trial && getPlansExistForCycle(options.planIDs, options.plansMap, options.cycle)) {
        const trialSubscriptionData = await getPlanCardTrialSubscriptionData({ ...options, coupon });
        if (trialSubscriptionData) {
            return trialSubscriptionData;
        }
    }

    return getPricedPlanCardSubscriptionData({ ...options, coupon });
};

const getPlanCardSubscriptionData = async ({
    planCards,
    plansMap,
    paymentsApi,
    coupon: maybeCoupon,
    offer,
    cycles,
    billingAddress,
}: {
    cycles: CYCLE[];
    planCards: { planIDs: PlanIDs; trial: boolean }[];
    plansMap: PlansMap;
    paymentsApi: PaymentsApi;
    coupon?: string | null;
    offer?: string;
    billingAddress: BillingAddress;
}): Promise<SubscriptionDataCycleMapping> => {
    const result = await Promise.all(
        planCards.flatMap(({ planIDs, trial }) =>
            cycles.map((cycle) =>
                getPlanCardCycleSubscriptionData({
                    planIDs,
                    cycle,
                    currency: getPlanCurrencyFromPlanIDs(plansMap, planIDs) ?? getDefaultMainCurrency(billingAddress),
                    plansMap,
                    paymentsApi,
                    offer,
                    billingAddress,
                    coupon: maybeCoupon,
                    trial,
                })
            )
        )
    );

    return getPlanCardSubscriptionDataMapping({ result, plansMap });
};

export const getSubscriptionMapping = ({
    subscriptionDataCycleMapping,
    planName,
    planIDs: newPlanIDs,
}: {
    subscriptionDataCycleMapping: SubscriptionDataCycleMapping;
    planName: PLANS | ADDON_NAMES;
    planIDs: PlanIDs;
}) => {
    // ugh
    let subscriptionMapping = subscriptionDataCycleMapping?.[planName as unknown as PLANS];
    if (!subscriptionMapping) {
        return undefined;
    }
    const firstKey = Object.keys(subscriptionMapping)[0] as unknown as keyof typeof subscriptionMapping;
    const planIDs = subscriptionMapping[firstKey]?.planIDs;
    if (!isDeepEqual(planIDs, newPlanIDs)) {
        subscriptionMapping = undefined;
    }
    return subscriptionMapping;
};

interface GetAccessiblePlansParams {
    planCards: SignupConfiguration['planCards'];
    audience: Audience;
    plans: Plan[];
    paramPlanName?: string;
}

export const getAccessiblePlans = ({
    planCards,
    audience,
    plans,
    paramPlanName,
}: GetAccessiblePlansParams): StrictPlan[] => {
    if (audience !== Audience.B2C && audience !== Audience.B2B) {
        return [];
    }

    const accessiblePlanNames = planCards[audience].map(({ plan }) => plan);
    if (paramPlanName && isValidPlanName(paramPlanName)) {
        accessiblePlanNames.push(paramPlanName);
    }

    return plans.filter(({ Name }) => accessiblePlanNames.includes(Name as PLANS)) as StrictPlan[];
};

export const getCurrencyForNewAudience = ({
    currency,
    newAudience,
    planCards,
    model,
}: {
    currency: Currency;
    newAudience: { value: Audience; defaultPlan: PLANS };
    planCards: SignupConfiguration['planCards'];
    model: Pick<SignupModelV2, 'plans' | 'paymentStatus' | 'subscriptionDataCycleMapping'> & {
        session:
            | (Pick<SessionData, 'multiSubscriptionContext'> & {
                  resumedSessionResult: Pick<ResumedSessionResult, 'User'>;
              })
            | undefined;
    };
}): Currency | undefined => {
    const newAudiencePlans = getAccessiblePlans({
        planCards,
        audience: newAudience.value,
        plans: model.plans,
        paramPlanName: newAudience.defaultPlan,
    });
    const newAudienceHasPlansInCurrency = newAudiencePlans.some(
        (plan) => !!model.subscriptionDataCycleMapping[plan.Name]
    );
    if (newAudienceHasPlansInCurrency) {
        return undefined;
    }

    return getPreferredCurrency({
        paramCurrency: currency,
        paramPlanName: newAudience.defaultPlan,
        plans: newAudiencePlans,
        paymentStatus: model.paymentStatus,
        user: model.session ? formatUser(model.session.resumedSessionResult.User) : undefined,
        multiSubscriptionContext: model.session?.multiSubscriptionContext ?? noSubscriptionContext,
    });
};

export const getSubscriptionDataCycleMapping = async ({
    paymentsApi,
    plansMap,
    coupon,
    offer,
    signupConfiguration,
    billingAddress,
    trial,
    entitlementCatalog,
}: {
    paymentsApi: PaymentsApi;
    plansMap: FullPlansMap;
    coupon: string | undefined | null;
    offer?: string;
    signupConfiguration: SignupConfiguration;
    billingAddress: BillingAddress;
    trial?: boolean;
    entitlementCatalog: EntitlementCatalog | undefined;
}) => {
    const [b2c, b2b] = await Promise.all(
        ([Audience.B2C, Audience.B2B] as const).map((audienceToFetch) => {
            const planCards = signupConfiguration.planCards[audienceToFetch]
                .filter(isRegularPlanCard)
                .map(({ plan, addons }) => ({
                    planIDs: { [plan]: 1 },
                    trial:
                        audienceToFetch === Audience.B2B &&
                        Boolean(trial) &&
                        canStartSelfServeTrial(entitlementCatalog, { [plan]: 1, ...addons }),
                }));
            return getPlanCardSubscriptionData({
                planCards,
                plansMap,
                cycles: signupConfiguration.cycles,
                paymentsApi,
                coupon,
                offer,
                billingAddress,
            });
        })
    );
    return { ...b2b, ...b2c };
};

export const getTemporarySignupParameters = async ({
    session,
    signupParameters,
    api,
}: {
    session: ResumedSessionResult | undefined;
    signupParameters: SignupParameters2;
    api: Api;
}) => {
    if (session && signupParameters.invite?.type === 'porkbun') {
        const { CouponName } = await api<{ CouponName: string }>(
            partnerWhitelist({ Token: signupParameters.invite.data.porkbunToken })
        ).catch(() => ({ CouponName: COUPON_CODES.PORKBUN })); // this catch will need rework if we add a new partner later

        return {
            ...signupParameters,
            preSelectedPlan: undefined,
            coupon: CouponName,
        };
    }
    return signupParameters;
};
