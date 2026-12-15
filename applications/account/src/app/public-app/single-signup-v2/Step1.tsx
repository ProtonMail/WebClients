import type { ComponentProps, Dispatch, MutableRefObject, SetStateAction } from 'react';
import { Fragment, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Link, useHistory } from 'react-router-dom';

import isDeepEqual from 'lodash/isEqual';
import { c } from 'ttag';

import { useConfig } from '@proton/app-context/useConfig';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Href } from '@proton/atoms/Href/Href';
import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import { Vr } from '@proton/atoms/Vr/Vr';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import CurrencySelector from '@proton/components/containers/payments/CurrencySelector';
import CycleSelector from '@proton/components/containers/payments/CycleSelector';
import { forceAddonsMinMaxConstraints } from '@proton/components/containers/payments/planCustomizer/helpers';
import { getShortBillingText } from '@proton/components/containers/payments/subscription/helpers/getTotalBillingText';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import { useHandler } from '@proton/hooks/useHandler';
import useLoading from '@proton/hooks/useLoading';
import metrics from '@proton/metrics/metricsInstance';
import { usePaymentsApi } from '@proton/payments-hooks/react-extensions/usePaymentsApi';
import { useCouponConfig } from '@proton/payments-ui/ui/coupon-config/useCouponConfig';
import { createCheckoutView } from '@proton/payments-ui/ui/headless-checkout/checkout-view';
import type { BillingAddress } from '@proton/payments/core/billing-address/billing-address';
import { getCheckoutUi, getOptimisticCheckResult, getOptimisticCheckout } from '@proton/payments/core/checkout';
import { COUPON_CODES, CYCLE, PLANS } from '@proton/payments/core/constants';
import { getAvailableCurrencies, isRegionalCurrency } from '@proton/payments/core/currencies';
import { VatReverseChargeNotSupportedError } from '@proton/payments/core/errors';
import type { AvailablePaymentMethod, Currency, Cycle, PlanIDs } from '@proton/payments/core/interface';
import { switchPlan } from '@proton/payments/core/planIDs';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import type { FullPlansMap, SubscriptionEstimation } from '@proton/payments/core/subscription/interface';
import { noSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import {
    getChangedSubscriptionTerm,
    isSubscriptionCheckForbidden,
} from '@proton/payments/core/subscription/purchase-eligibility';
import type { PaymentTelemetryContext } from '@proton/payments/telemetry/helpers';
import type {
    EstimationChangeAction,
    EstimationChangePayload,
} from '@proton/payments/telemetry/shared-checkout-telemetry';
import { checkoutTelemetry } from '@proton/payments/telemetry/telemetry';
// eslint-disable-next-line proton/restricted-imports
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import { TelemetryAccountSignupEvents } from '@proton/shared/lib/api/telemetry';
import type { ActiveSession } from '@proton/shared/lib/authentication/persistedSessionHelper';
import { APPS, BRAND_NAME, DRIVE_APP_NAME, PASS_APP_NAME } from '@proton/shared/lib/constants';
import { getPrivacyPolicyURL } from '@proton/shared/lib/helpers/url';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import { getPlanFromPlanIDs, getPlanNameFromIDs } from '@proton/shared/lib/payments/plan/helpers';
import { Renew, SubscriptionMode } from '@proton/shared/lib/payments/subscription/constants';
import { isFree } from '@proton/shared/lib/user/helpers';
import simpleLoginLogo from '@proton/styles/assets/img/illustrations/simplelogin-logo.svg';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';
import noop from '@proton/utils/noop';

import { ACCOUNT_PATHS } from '../../accountPaths';
import { getLocaleTermsURL } from '../helper';
import SignupSupportDropdown from '../signup/SignupSupportDropdown';
import { getIsSignupTrial, getSubscriptionPrices } from '../signup/helper';
import type { SignupCacheResult, SubscriptionData } from '../signup/interfaces';
import { SignupType } from '../signup/interfaces';
import { AccountFormDataContextProvider } from '../signupCtx/context/accountData/AccountFormDataContext';
import { getStartUsingAppNameText } from '../signupCtx/helpers/getStartUsingAppNameText';
import type { AccountStepDetailsRef } from './AccountStepDetails';
import AccountStepDetails from './AccountStepDetails';
import type { AccountStepPaymentRef } from './AccountStepPayment';
import AccountStepPayment from './AccountStepPayment';
import AccountStepPaymentSummary from './AccountStepPaymentSummary';
import AccountSwitcherItem from './AccountSwitcherItem';
import AudienceTabs from './Audience';
import Box from './Box';
import BoxContent from './BoxContent';
import BoxHeader from './BoxHeader';
import FeatureItem from './FeatureItem';
import Guarantee from './Guarantee';
import Layout from './Layout';
import { PlanCardSelector } from './PlanCardSelector';
import { ProvisioningDetails } from './ProvisioningDetails';
import RightSummary from './RightSummary';
import { useSignupV2Theme } from './SignupV2ThemeProvider';
import { Step1OfferBanner } from './components/Step1OfferBanner';
import {
    getAccessiblePlans,
    getCurrencyForNewAudience,
    getFreeSubscriptionData,
    getNewAccountOnlyPlanText,
    getSubscriptionMapping,
    getUpdatedPlanIDs,
} from './helper';
import {
    type Measure,
    type OnOpenLogin,
    type OnOpenSwitch,
    type OnTriggerModals,
    type OptimisticOptions,
    type SignupConfiguration,
    SignupMode,
    type SignupModelV2,
    type SignupParameters2,
    UpsellTypes,
} from './interface';
import DriveTrial2024UpsellModal from './modals/DriveTrial2024UpsellModal';
import MailTrial2024UpsellModal from './modals/MailTrial2024UpsellModal';
import PassTrial2024UpsellModal from './modals/PassTrial2024UpsellModal';
import { type CheckTrialPriceParams, type CheckTrialPriceResult, checkTrialPrice } from './modals/Trial2024UpsellModal';
import PassLifetimeSpecialOffer from './pass/LifetimeOfferMessage';
import PassLifetimeFeaturedSection from './pass/PassLifetimeFeaturedSection';
import { PaymentlessTrialSummarySkeleton, SignupOrganizationSize, getIsPaymentlessTrial } from './paymentlessTrial';
import {
    trackSignupAccountDetailsCompleted,
    trackSignupAccountDetailsFailed,
    trackSignupBillingPeriodChanged,
    trackSignupPaymentLoaded,
    trackSignupPaymentMethodSelected,
    trackSignupPlanSelected,
} from './telemetry/signupFunnelEvents';

export interface Step1Rref {
    scrollIntoPayment: () => void;
}

type HandleOptimisticOptions = {
    noTelemetry?: boolean;
};

const Step1 = ({
    signupConfiguration: {
        logo,
        features,
        title,
        productAppName: appName,
        product: app,
        benefits,
        signupTypes,
        cycles,
        planCards,
        audience,
        audiences,
        defaults,
        newAccountOnlyPlans,
    },
    initialSessionsLength,
    signInPath,
    signupParameters,
    onComplete,
    model,
    setModel,
    api: normalApi,
    onOpenLogin,
    onOpenSwitch,
    onTriggerModals,
    className,
    onSignOut,
    step1Ref,
    activeSessions,
    measure,
    mode,
    onChangeCurrency,
    signupTrial,
    telemetryContext,
}: {
    initialSessionsLength: boolean;
    signInPath: string;
    signupConfiguration: SignupConfiguration;
    signupParameters: SignupParameters2;
    isLargeViewport: boolean;
    measure: Measure;
    onComplete: (
        data:
            | {
                  accountData: SignupCacheResult['accountData'];
                  subscriptionData: SignupCacheResult['subscriptionData'];
                  type: 'signup' | 'signup-token';
              }
            | {
                  subscriptionData: SignupCacheResult['subscriptionData'];
                  type: 'existing';
              }
    ) => void;
    onSignOut: () => Promise<void>;
    model: SignupModelV2;
    setModel: Dispatch<SetStateAction<SignupModelV2>>;
    mode: SignupMode;
    api: Api;
    onTriggerModals: OnTriggerModals;
    onOpenLogin: OnOpenLogin;
    onOpenSwitch: OnOpenSwitch;
    className?: string;
    step1Ref: MutableRefObject<Step1Rref | undefined>;
    activeSessions?: ActiveSession[];
    onChangeCurrency: (newCurrency: Currency) => Promise<FullPlansMap>;
    // true iff trial detected through signupParameters (thus the signup prefix)
    // We do not use signupParameters.trial because trials only applies to the B2B audience
    signupTrial: boolean;
    telemetryContext: PaymentTelemetryContext;
}) => {
    const { APP_NAME } = useConfig();

    const mailTrialOfferEnabled = useFlag('MailTrialOffer');
    const driveTrialOfferEnabled = useFlag('DriveTrialOffer');
    const passTrialOfferEnabled = useFlag('PassTrialOffer');
    const passLifetimeEnabled = useFlag('PassSimpleLoginLifetimeOffer');
    const scribeToLumo = useFlag(MailFeatureFlag.ScribeToLumo);

    const silentApi = getSilentApi(normalApi);
    const { getPaymentsApi } = usePaymentsApi();
    const handleError = useErrorHandler();
    const { createNotification } = useNotifications();

    const [upsellMailTrialModal, setUpsellMailTrialModal, renderUpsellMailTrialModal] = useModalState();
    const [checkTrialResult, setCheckTrialResult] = useState<CheckTrialPriceResult | undefined>();
    const [checkingTrial, withCheckingTrial] = useLoading();

    // this state should be true by default. Then two cases are possible:
    // - <AccountStepDetails> (or any other component that uses setIsFormValid callback) is rendered and then it sets
    //       the state to false when needed.
    // - <AccountStepDetails> is not rendedered and then this state remains true. This allows pages that don't have the
    // username/password form to have the "valid" form state. No form means it's always valid. In particular, it solves
    // PayPal signups for the Porkbun page.
    const [isFormValid, setIsFormValid] = useState(true);

    const [upsellDriveTrialModal, setUpsellDriveTrialModal, renderUpsellDriveTrialModal] = useModalState();
    const [upsellPassTrialModal, setUpsellPassTrialModal, renderUpsellPassTrialModal] = useModalState();
    const [loadingSignup, withLoadingSignup] = useLoading();
    const [loadingSignout, withLoadingSignout] = useLoading();
    const [loadingPaymentDetails, setLoadingPaymentDetails] = useState(false);
    const accountDetailsRef = useRef<AccountStepDetailsRef>(undefined);
    const accountStepPaymentRef = useRef<AccountStepPaymentRef>(undefined);
    const signupV2Theme = useSignupV2Theme();
    const [changingCurrency, withChangingCurrency] = useLoading();

    const { viewportWidth } = useActiveBreakpoint();

    useEffect(() => {
        metrics.core_single_signup_pageLoad_total.increment({});
    }, []);

    const history = useHistory();

    const couponConfig = useCouponConfig({
        checkResult: model.subscriptionData.checkResult,
        planIDs: model.subscriptionData.planIDs,
        plansMap: model.plansMap,
    });

    const subscriptionCheckOptions = {
        planIDs: model.subscriptionData.planIDs,
        cycle: model.subscriptionData.cycle,
        currency: model.subscriptionData.currency,
        coupon: model.subscriptionData.checkResult.Coupon?.Code || undefined,
        billingAddress: model.subscriptionData.billingAddress,
        checkResult: model.subscriptionData.checkResult,
        trial: model.subscriptionData.checkResult.SubscriptionMode === SubscriptionMode.Trial || undefined,
        vatNumber: model.subscriptionData.vatNumber,
    };
    const options: OptimisticOptions = {
        ...subscriptionCheckOptions,
        ...model.optimistic,
    };
    const selectionTrial = getIsSignupTrial({
        signupTrial,
        planIDs: options.planIDs,
        isProvisioned: Boolean(model.provisionedDeal),
        entitlementCatalog: model.entitlementCatalog,
    });

    const [selectedB2CCurrency, setSelectedB2CCurrency] = useState<Currency>();

    const selectedPlan = getPlanFromPlanIDs(model.plansMap, options.planIDs) || FREE_PLAN;

    const availableCurrencies = getAvailableCurrencies({
        paymentStatus: model.paymentStatus,
        plans: getAccessiblePlans({ planCards, audience, plans: model.plans }),
        user: model.session?.resumedSessionResult.User,
        multiSubscriptionContext: model.session?.multiSubscriptionContext ?? noSubscriptionContext,
        paramCurrency: signupParameters.currency,
        selectedPlanName: selectedPlan.Name,
    });

    const latestRef = useRef<any>(undefined);
    const check = async (values: {
        currency: Currency;
        planIDs: PlanIDs;
        cycle: Cycle;
        billingAddress: BillingAddress;
        coupon?: string;
        trial?: boolean;
        vatNumber?: string;
    }): Promise<SubscriptionEstimation> => {
        if (
            isSubscriptionCheckForbidden(model.session?.multiSubscriptionContext ?? noSubscriptionContext, {
                planIDs: values.planIDs,
                cycle: values.cycle,
            })
        ) {
            return getOptimisticCheckResult({
                plansMap: model.plansMap,
                planIDs: values.planIDs,
                cycle: values.cycle,
                currency: values.currency,
            });
        }

        return getSubscriptionPrices({
            paymentsApi: getPaymentsApi(silentApi),
            planIDs: values.planIDs,
            currency: values.currency,
            cycle: values.cycle,
            billingAddress: values.billingAddress,
            coupon: values.coupon,
            offer: signupParameters.offer,
            trial: values.trial,
            ValidateBillingAddress: true,
            VatId: values.vatNumber,
            previousEstimation: model.subscriptionData.checkResult,
            subscription:
                model.session && getChangedSubscriptionTerm(model.session.multiSubscriptionContext, values.planIDs),
            provisioningToken: model.provisionedDeal?.token,
            entitlementCatalog: model.entitlementCatalog,
        });
    };

    const handleOptimisticCheck = async (optimistic: Parameters<typeof check>[0], latest: any) => {
        try {
            const checkResult = await check(optimistic);
            if (latestRef.current === latest) {
                setModel((old) => ({
                    ...old,
                    subscriptionData: {
                        ...old.subscriptionData,
                        currency: optimistic.currency,
                        cycle: optimistic.cycle,
                        planIDs: optimistic.planIDs,
                        checkResult,
                        billingAddress: optimistic.billingAddress,
                        trial: optimistic.trial,
                        vatNumber: optimistic.vatNumber,
                    },
                    optimistic: {},
                }));
            }
        } catch (e) {
            if (e instanceof VatReverseChargeNotSupportedError && model.session) {
                onTriggerModals({
                    session: {
                        ...model.session,
                        state: {
                            ...model.session.state,
                            vatReverseChargeNotSupported: true,
                        },
                    },
                    upsell: model.upsell,
                    subscriptionData: model.subscriptionData,
                });
            }

            if (latestRef.current === latest) {
                handleError(e);
                // Reset any optimistic state on failures
                setModel((old) => ({
                    ...old,
                    optimistic: {},
                }));
                return;
            }
        } finally {
            if (latestRef.current === latest) {
                setLoadingPaymentDetails(false);
            }
        }
    };

    const selectedMethodRef = useRef<AvailablePaymentMethod>(undefined);
    const reportEstimationChange = (action: EstimationChangeAction, overrides: Partial<EstimationChangePayload>) => {
        const nonEmptyOverrides = Object.fromEntries(
            Object.entries(overrides).filter(([_, value]) => value !== undefined)
        );
        checkoutTelemetry.reportSubscriptionEstimationChange({
            action,
            context: telemetryContext,
            userCurrency: model.session?.resumedSessionResult.User?.Currency,
            subscription: model.session?.subscription,
            selectedPlanIDs: options.planIDs,
            selectedCurrency: options.currency,
            selectedCycle: options.cycle,
            selectedCoupon: options.checkResult.Coupon?.Code,
            selectedOffer: options.checkResult.OfferName,
            paymentMethodType: selectedMethodRef.current?.type,
            paymentMethodValue: selectedMethodRef.current?.value,
            build: APP_NAME,
            product: app,
            isTrial: selectionTrial,
            ...nonEmptyOverrides,
        });
    };

    const debouncedCheck = useHandler(
        (optimistic: Parameters<typeof check>[0], latest: any) => {
            handleOptimisticCheck(optimistic, latest).catch(noop);
        },
        { debounce: 400 }
    );

    const reportTelemetry = (checkOptions: Partial<OptimisticOptions>) => {
        const sharedPayload = {
            selectedCurrency: checkOptions.currency,
            selectedCycle: checkOptions.cycle,
            selectedCoupon: checkOptions.coupon,
            selectedPlanIDs: checkOptions.planIDs,
        };

        if (checkOptions.planIDs && !isDeepEqual(options.planIDs, checkOptions.planIDs)) {
            const currentlySelectedPlanName = getPlanNameFromIDs(options.planIDs);
            const newlySelectedPlanName = getPlanNameFromIDs(checkOptions.planIDs);
            const action = currentlySelectedPlanName === newlySelectedPlanName ? 'addon_changed' : 'plan_changed';
            reportEstimationChange(action, sharedPayload);

            // Do not report other telemetry if plan changed. For example, user can change both plan and currency when
            // changing audience. If they selected a B2C plan with regional currency then we will change plan and
            // currency (to USD/CHF/EUR) when user changes audience to B2B.
            return;
        }

        if (checkOptions.currency && checkOptions.currency !== options.currency) {
            reportEstimationChange('currency_changed', sharedPayload);
        }

        if (checkOptions.cycle && checkOptions.cycle !== options.cycle) {
            reportEstimationChange('cycle_changed', sharedPayload);
        }

        if (checkOptions.coupon && checkOptions.coupon !== options.coupon) {
            reportEstimationChange('coupon_changed', sharedPayload);
        }
    };

    const handleOptimistic = (
        checkOptions: Partial<OptimisticOptions>,
        { noTelemetry }: HandleOptimisticOptions = {}
    ) => {
        if (model.session?.state.payable === false) {
            return;
        }

        if (!noTelemetry) {
            reportTelemetry(checkOptions);
        }

        const mergedCheckOptions = {
            ...model.optimistic,
            ...checkOptions,
        };
        const completeCheckOptions = {
            ...subscriptionCheckOptions,
            coupon: subscriptionCheckOptions.coupon || signupParameters.coupon,
            trial: subscriptionCheckOptions.trial || signupTrial,
            ...mergedCheckOptions,
        };

        completeCheckOptions.planIDs =
            forceAddonsMinMaxConstraints({
                selectedPlanIDs: completeCheckOptions.planIDs,
                plansMap: model.plansMap,
                currency: completeCheckOptions.currency,
                subscription: model.session?.subscription,
            }) ?? completeCheckOptions.planIDs;

        const plan = getPlanFromPlanIDs(model.plansMap, completeCheckOptions.planIDs);
        const cycle = completeCheckOptions.cycle;
        const planCycleMapping = plan ? model.subscriptionDataCycleMapping[plan?.Name] : undefined;
        const lastRememberedCoupon =
            cycle !== undefined ? planCycleMapping?.[cycle]?.checkResult?.Coupon?.Code : undefined;
        if (!completeCheckOptions.coupon && lastRememberedCoupon) {
            completeCheckOptions.coupon = lastRememberedCoupon;
        }

        const optimisticCheckResult = getOptimisticCheckResult({
            plansMap: model.plansMap,
            planIDs: completeCheckOptions.planIDs,
            cycle: completeCheckOptions.cycle,
            currency: completeCheckOptions.currency,
        });
        if (subscriptionCheckOptions.trial) {
            optimisticCheckResult.SubscriptionMode = SubscriptionMode.Trial;
        }

        setModel((old) => {
            const result = {
                ...old,
                optimistic: {
                    ...mergedCheckOptions,
                    planIDs: completeCheckOptions.planIDs,
                    checkResult: optimisticCheckResult,
                },
            };

            if (checkOptions.currency && old.subscriptionData.currency !== checkOptions.currency) {
                const plansMap = getPlansMap(model.plans, checkOptions.currency, false);
                result.plansMap = plansMap;
            }

            return result;
        });
        const latest = {};
        latestRef.current = latest;
        setLoadingPaymentDetails(true);
        debouncedCheck(completeCheckOptions, latest);
    };

    const handleChangeCurrency = async (
        currency: Currency,
        handleOptimisticOptions: HandleOptimisticOptions = {}
    ): Promise<Currency> => {
        if (model.loadingDependencies) {
            return options.currency;
        }
        void measure({ event: TelemetryAccountSignupEvents.currencySelect, dimensions: { currency } });

        const newPlansMap = await onChangeCurrency(currency);
        const hasCurrentPlanInNewCurrency = !!newPlansMap[selectedPlan.Name];

        if (!hasCurrentPlanInNewCurrency) {
            handleOptimistic({ currency, planIDs: {} }, handleOptimisticOptions);
        } else {
            handleOptimistic({ currency }, handleOptimisticOptions);
        }

        return currency;
    };

    const handleChangeCycle = (cycle: Cycle) => {
        if (model.loadingDependencies) {
            return;
        }
        void measure({ event: TelemetryAccountSignupEvents.cycleSelect, dimensions: { cycle: `${cycle}` } });
        trackSignupBillingPeriodChanged(cycle);
        return handleOptimistic({ cycle });
    };

    const handleChangePlan = (planIDs: PlanIDs, planName: PLANS, currencyOverride?: Currency, audience?: Audience) => {
        if (model.loadingDependencies) {
            return;
        }

        const newAccountOnlyPlan = model.session && newAccountOnlyPlans?.find((plan) => planIDs[plan]);
        if (newAccountOnlyPlan) {
            createNotification({ type: 'error', text: getNewAccountOnlyPlanText(newAccountOnlyPlan, model.plansMap) });
            return;
        }
        void measure({ event: TelemetryAccountSignupEvents.planSelect, dimensions: { plan: planName } });
        trackSignupPlanSelected(planName);

        const currency = currencyOverride ?? getPlanFromPlanIDs(model.plansMap, planIDs)?.Currency;
        const checkOptions: Partial<OptimisticOptions> = {
            planIDs,
        };

        if (currency) {
            checkOptions.currency = currency;
        }

        if (model.session?.subscription && model.session.organization && model.plansMap[planName]) {
            const changedSubscription = getChangedSubscriptionTerm(model.session.multiSubscriptionContext, planIDs);
            const switchedPlanIds = switchPlan({
                subscription: changedSubscription,
                newPlan: planName,
                organization: model.session.organization,
                plans: model.plans,
                multiSubscriptionContext: model.session.multiSubscriptionContext,
            });

            checkOptions.planIDs = switchedPlanIds;

            const result = getUpdatedPlanIDs({
                organization: model.session.organization,
                plans: model.plans,
                toApp: app,
                options: { cycle: options.cycle, planIDs: checkOptions.planIDs },
                plansMap: model.plansMap,
                multiSubscriptionContext: model.session.multiSubscriptionContext,
            });
            if (result?.upsell) {
                checkOptions.planIDs = result.planIDs;
                setModel((old) => ({ ...old, upsell: result.upsell }));
                onTriggerModals({
                    session: model.session,
                    upsell: result.upsell,
                    subscriptionData: model.subscriptionData,
                });
            }
        }

        // TODO(plavarin): hack until we have a proper way to optimistically determine whether
        // a plan supports trials. Currently, only B2B plans support trials.
        // When we switch from B2C to B2B, the argument trial will be false, so we use signupParameters.trial instead
        // (or the audience's own trial default, e.g. the Pass B2B auto-trial)
        const audienceTrial = audiences?.find(({ value }) => value === audience)?.trial;
        if ((signupParameters.trial || audienceTrial) && audience === Audience.B2B) {
            checkOptions.trial = true;
        } else if (audience === Audience.B2C) {
            // Only B2B plans support trials, so don't carry a B2B trial over to the B2C plan
            checkOptions.trial = false;
        }

        return handleOptimistic(checkOptions);
    };

    // The audience tabs select the new audience's plan before navigating, but browser back/forward only changes the
    // URL and would keep the previous audience's plan (e.g. a B2B trial on the B2C page)
    const handledAudienceRef = useRef(audience);
    useEffect(() => {
        if (handledAudienceRef.current === audience || model.loadingDependencies) {
            return;
        }
        handledAudienceRef.current = audience;

        const selectedPlanName = getPlanNameFromIDs(model.subscriptionData.planIDs);
        if (model.planParameters?.defined || planCards[audience].some(({ plan }) => plan === selectedPlanName)) {
            return;
        }
        const audienceDefaults = audiences?.find(({ value }) => value === audience);
        if (audienceDefaults) {
            const { defaultPlan, defaultAddons } = audienceDefaults;
            void handleChangePlan({ [defaultPlan]: 1, ...defaultAddons }, defaultPlan, undefined, audience);
        }
    }, [audience, model.loadingDependencies]);

    useImperativeHandle(step1Ref, () => ({
        scrollIntoPayment: () => accountStepPaymentRef.current?.scrollIntoView(),
    }));

    const disableInitialFormSubmit = model.loadingDependencies;

    // The Bitcoin flow created the account before failing to set it up, its details can't change anymore
    const hasReservedUser = model.cache?.type === 'signup' && !!model.cache.userData;

    const handleCompletion = async (subscriptionData: SubscriptionData, type?: 'signup-token') => {
        if (disableInitialFormSubmit) {
            return;
        }

        if (model.session?.resumedSessionResult.User) {
            return onComplete({ subscriptionData, type: 'existing' });
        }

        const accountData = await accountDetailsRef.current?.data();
        if (!accountData) {
            throw new Error('Invalid data');
        }
        return onComplete({ subscriptionData, accountData, type: type || 'signup' });
    };

    const cycleOptions = cycles.map((cycle) => ({
        text: getShortBillingText(cycle, options.planIDs),
        value: cycle,
    }));

    // true iff trial detected through check result (thus the check prefix)
    const checkTrial = options.checkResult.SubscriptionMode === SubscriptionMode.Trial;
    const isTrialCheckout = !model.loadingDependencies && checkTrial;

    const cta = (() => {
        if (mode === SignupMode.MailReferral && selectedPlan.Name !== PLANS.FREE) {
            return c('Action in trial plan').t`Try free for 30 days`;
        }

        if (checkTrial) {
            if (signupParameters.isPassB2BAutoTrial) {
                return c('Action').t`Get started`;
            }
            return c('Action').t`Try for free`;
        }

        return getStartUsingAppNameText(appName);
    })();

    const isPaymentlessTrial = getIsPaymentlessTrial({
        cardless: signupParameters.cardless,
        isTrial: model.loadingDependencies ? selectionTrial : checkTrial,
        audience,
        planName: model.loadingDependencies ? (signupParameters.preSelectedPlan ?? defaults.plan) : selectedPlan.Name,
    });

    const isLoadingPaymentlessTrial = isPaymentlessTrial && model.loadingDependencies;

    const isPassBasicSelected = selectedPlan.Name === PLANS.PASS_BASIC;

    // Pass Basic has no payment step, so its seats are picked here like the paymentless trial's
    const showOrganizationSize = isPaymentlessTrial || isPassBasicSelected;

    const isRecheckingOrganizationSize = showOrganizationSize && loadingPaymentDetails;

    const hasSelectedFree = selectedPlan.Name === PLANS.FREE || isPassBasicSelected || mode === SignupMode.MailReferral;

    const provisioning = model.provisionedDeal?.details;
    // Bank transfer deals are invoiced on the agreed terms, so there is no card to capture. The plan is still
    // subscribed to, without a payment, since that subscription call is what redeems the provisioning link.
    const isProvisionedBankTransfer = Boolean(model.provisionedDeal?.isBankTransfer);

    const showPaymentStep = !hasSelectedFree && !isPaymentlessTrial && !isProvisionedBankTransfer;

    // A provisioned deal is read-only, but still shows its details and the price summary in the checkout box.
    const showCheckoutStep = showPaymentStep || Boolean(provisioning);

    // Once each time the payment form appears: it is hidden while the free plan is selected
    const paymentShownRef = useRef(false);
    useEffect(() => {
        if (model.loadingDependencies) {
            return;
        }
        if (!showPaymentStep) {
            paymentShownRef.current = false;
        } else if (!paymentShownRef.current) {
            paymentShownRef.current = true;
            trackSignupPaymentLoaded();
        }
    }, [showPaymentStep, model.loadingDependencies]);

    // Keeps the plan for a paymentless trial and a provisioned bank transfer deal. The free fallback empties
    // `planIDs`, which skips the subscription call.
    const getNoPaymentSubscriptionData = () =>
        isPaymentlessTrial || isProvisionedBankTransfer || isPassBasicSelected
            ? {
                  ...model.subscriptionData,
                  payment: undefined,
                  // Only the Pass B2B auto-trial override (bare visit or plan=passbasic2026) forces autoRenew off.
                  ...(signupParameters.isPassB2BAutoTrial ? { autoRenew: Renew.Disabled } : {}),
              }
            : getFreeSubscriptionData(model.subscriptionData);

    const termsAndConditionsLink = (
        <Href className="color-norm" key="terms" href={getLocaleTermsURL(app)}>
            {
                // translator: Full sentence "By continuing, you agree to our terms and conditions and privacy policy."
                c('new_plans: signup').t`terms and conditions`
            }
        </Href>
    );

    const privacyPolicyLink = (
        <Href className="color-norm" key="privacy" href={getPrivacyPolicyURL(app)}>
            {
                // translator: Full sentence "By continuing, you agree to our terms and conditions and privacy policy."
                c('Link').t`privacy policy`
            }
        </Href>
    );

    const terms = (
        <div className="mt-4 text-sm text-center">
            {
                // translator: Full sentence "By continuing, you agree to our terms and conditions and privacy policy."
                c('pass_signup_2023: Info')
                    .jt`By continuing, you agree to our ${termsAndConditionsLink} and ${privacyPolicyLink}.`
            }
        </div>
    );

    const isDarkBg = signupV2Theme.dark;

    let step = 1;

    const hidePlanSelectorCoupons = new Set([COUPON_CODES.MAILPLUSINTRO]);
    let hasPlanSelector =
        !model.planParameters?.defined &&
        !signupParameters.isPassB2BAutoTrial &&
        ([SignupMode.Default, SignupMode.MailReferral].includes(mode) ||
            (mode === SignupMode.Invite && app === APPS.PROTONWALLET)) &&
        !hidePlanSelectorCoupons.has(model.subscriptionData.checkResult.Coupon?.Code as any) &&
        !hidePlanSelectorCoupons.has(model.optimistic.coupon as any) &&
        model.upsell.mode !== UpsellTypes.UPSELL &&
        // Don't want to show an incomplete plan selector when the user has access to have a nicer UI
        !model.session?.state.access;

    // Porkbun payment should always show the plan selector
    const hasUser = Boolean(model.session?.resumedSessionResult.UID);
    const isPorkbunPayment = hasUser && signupParameters.invite?.type === 'porkbun';
    hasPlanSelector = hasPlanSelector || isPorkbunPayment;
    const hasUserSelector = !isPorkbunPayment;

    const checkoutView = createCheckoutView(
        {
            planIDs: options.planIDs,
            plansMap: model.plansMap,
            checkResult: options.checkResult,
            isTrial: checkTrial,
            couponConfig,
            app,
            subscription:
                model.session && getChangedSubscriptionTerm(model.session.multiSubscriptionContext, options.planIDs),
            scribeToLumo,
        },
        {
            addons: () => [],
            billingCycle: () => null,
            members: () => [],
            planAmount: () => null,
            discount: () => null,
            planAmountWithDiscount: () => null,
            proration: () => null,
            unusedCredit: () => null,
            credit: () => null,
            gift: () => null,
            taxExclusive: () => null,
            nextBilling: () => null,
            amountDue: () => null,
            taxInclusive: () => null,
            renewalNotice: ({ content }) =>
                !checkTrial ? (
                    <div className="w-full mt-4 text-sm color-norm text-center">
                        <span className="pr-1">*</span>
                        {content}
                    </div>
                ) : null,
            coupon: () => null,
            vatReverseCharge: () => null,
        }
    );

    const showRenewalNotice = checkoutView.getItem('renewalNotice').visible && !checkTrial && showPaymentStep;

    // The negotiated deal, read-only, as the "Plan details" and "Billing details" steps next to the price summary.
    const renderProvisioningDetails = (detailsStep: number) =>
        provisioning && (
            <ProvisioningDetails
                provisioning={provisioning}
                planIDs={options.planIDs}
                plansMap={model.plansMap}
                cycle={options.cycle}
                currency={options.currency}
                step={detailsStep}
            />
        );
    /**
     * If there is a regional currency then B2C plans can have plans in this currency while B2B plans do not.
     * In that case, we need to automatically select the fallback currency for B2B plans.
     */
    const handleCurrencyChangeOnAudienceChange = async (newAudience: {
        value: Audience;
        defaultPlan: PLANS;
    }): Promise<Currency | undefined> => {
        if (audience === newAudience.value) {
            return;
        }

        // this currency change isn't initiated by the user, so we don't want to send an event for this
        const noTelemetryOptions: HandleOptimisticOptions = {
            noTelemetry: true,
        };

        // optionally switch B2C currency back to regional when the audience changes
        {
            const oldAudience = audience;
            // if user previously selected regional currency for B2C audience, then use it
            // if the previously selected currency isn't regional then preserve the current currency choice in B2B tab
            if (selectedB2CCurrency && isRegionalCurrency(selectedB2CCurrency) && newAudience.value === Audience.B2C) {
                return handleChangeCurrency(selectedB2CCurrency, noTelemetryOptions);
            }

            // save the user choice for future use
            if (oldAudience === Audience.B2C) {
                setSelectedB2CCurrency(options.currency);
            }
        }

        const newAvailableCurrency = getCurrencyForNewAudience({
            currency: options.currency,
            newAudience,
            planCards,
            model,
        });
        if (!newAvailableCurrency) {
            return;
        }

        return handleChangeCurrency(newAvailableCurrency, noTelemetryOptions);
    };

    const headerCenterElement = (() => {
        if (mode === SignupMode.PassSimpleLogin) {
            return (
                <>
                    <Vr
                        className="min-h-custom mr-6 lg:mr-8 opacity-50 hidden md:flex"
                        style={{ '--min-h-custom': '2rem' }}
                    />
                    <img className="mb-0.5" src={simpleLoginLogo} alt="SimpleLogin" />
                </>
            );
        }
        // Hide audience tabs
        if (isPorkbunPayment) {
            return;
        }
        if (
            hasPlanSelector &&
            ![ACCOUNT_PATHS.BUSINESS_SIGNUP, ACCOUNT_PATHS.BUSINESS_SIGNUP_GENERIC].some(
                (pathname) => location.pathname === pathname
            )
        ) {
            return (
                <AudienceTabs
                    audience={audience}
                    audiences={audiences}
                    onChangeAudience={async (newAudience) => {
                        const newCurrency = await handleCurrencyChangeOnAudienceChange(newAudience);
                        handleChangePlan(
                            { [newAudience.defaultPlan]: 1, ...newAudience.defaultAddons },
                            newAudience.defaultPlan,
                            newCurrency,
                            newAudience.value
                        );
                        history.push(newAudience.locationDescriptor);
                    }}
                />
            );
        }
        return undefined;
    })();

    const boxWidth = { '--max-w-custom': planCards[audience].length === 4 && hasPlanSelector ? '74rem' : '57rem' };

    const currencySelector =
        // Paid users can't change the currency. Only new and free existing users can change it.
        (!model.session?.resumedSessionResult.User || isFree(model.session.resumedSessionResult.User)) &&
        !couponConfig?.disableCurrencySelector &&
        // A provisioned deal is priced in the negotiated currency.
        !provisioning ? (
            <CurrencySelector
                currencies={availableCurrencies}
                mode="select-two"
                className="h-full ml-auto px-3 color-primary relative interactive-pseudo interactive--no-background"
                currency={options.currency}
                loading={changingCurrency}
                onSelect={(newCurrency) => {
                    void withChangingCurrency(handleChangeCurrency(newCurrency));
                }}
                unstyled
            />
        ) : null;

    const fetchTrialPrice = async (planName: CheckTrialPriceParams['planName']) => {
        const run = async () => {
            const checkTrialResult = await checkTrialPrice({
                paymentsApi: getPaymentsApi(silentApi),
                plansMap: model.plansMap,
                currency: options.currency,
                planName,
            });

            return checkTrialResult;
        };

        const resultPromise = run();
        withCheckingTrial(resultPromise).catch(noop);
        const result = await resultPromise;

        setCheckTrialResult(result);
    };

    const upsellModalCommonProps = {
        checkTrialResult: checkTrialResult as CheckTrialPriceResult,
        onConfirm: async (data: { planIDs: PlanIDs; cycle: Cycle; coupon: string }) => handleOptimistic(data),
        onContinue: async () => {
            void withLoadingSignup(handleCompletion(getFreeSubscriptionData(model.subscriptionData))).catch(noop);
        },
    };

    const planSelectorHeaderMiddleText = useMemo(() => {
        if (!isPorkbunPayment) {
            return undefined;
        }

        const isFreePlan = selectedPlan.Name === PLANS.FREE;
        const planIDs = isFreePlan ? {} : { [selectedPlan.Name]: 1 };

        let discountPercent = getOptimisticCheckout({
            planIDs,
            plansMap: model.plansMap,
            cycle: options.cycle,
            currency: options.currency,
        }).discountPercent;

        const cycleMapping = getSubscriptionMapping({
            subscriptionDataCycleMapping: model.subscriptionDataCycleMapping,
            planIDs,
            planName: selectedPlan.Name,
        })?.[options.cycle];

        if (cycleMapping) {
            const checkout = getCheckoutUi({
                planIDs,
                plansMap: model.plansMap,
                checkResult: cycleMapping.checkResult,
            });
            discountPercent = checkout.discountPercent;
        }

        if (discountPercent > 0) {
            return (
                <span className="color-success">
                    {c('pass_signup_2023: Header').t`Including ${discountPercent}% Porkbun discount`}
                </span>
            );
        }

        return undefined;
    }, [isPorkbunPayment, selectedPlan.Name, model.plansMap, model.subscriptionDataCycleMapping, options.cycle]);

    return (
        <Layout
            headerCenterElement={
                <div className="mx-auto md:ml-4 lg:ml-8 md:mr-auto order-3 md:order-initial w-full md:w-auto flex justify-center md:justify-start">
                    {headerCenterElement}
                </div>
            }
            logo={logo}
            hasDecoration
            bottomRight={<SignupSupportDropdown isDarkBg={isDarkBg} />}
            className={className}
            footerWidth={boxWidth}
        >
            {renderUpsellMailTrialModal && (
                <MailTrial2024UpsellModal {...upsellMailTrialModal} {...upsellModalCommonProps} />
            )}
            {renderUpsellDriveTrialModal && (
                <DriveTrial2024UpsellModal {...upsellDriveTrialModal} {...upsellModalCommonProps} />
            )}
            {renderUpsellPassTrialModal && (
                <PassTrial2024UpsellModal {...upsellPassTrialModal} {...upsellModalCommonProps} />
            )}
            <div className="flex items-center flex-column">
                {title}
                {hasPlanSelector && (
                    <div className="flex flex-nowrap mb-4 gap-1 md:gap-8 text-sm md:text-rg">
                        {features.map(({ id, left, text }, i, arr) => {
                            return (
                                <Fragment key={id}>
                                    <FeatureItem left={left} text={text} />
                                    {i !== arr.length - 1 && (
                                        <Vr className="min-h-custom" style={{ '--min-h-custom': '2.25rem' }} />
                                    )}
                                </Fragment>
                            );
                        })}
                    </div>
                )}

                {!isLoadingPaymentlessTrial && (
                    <Step1OfferBanner
                        isPorkbunPayment={isPorkbunPayment}
                        model={model}
                        signupParameters={signupParameters}
                        selectedPlan={selectedPlan}
                        mode={mode}
                        planIDs={subscriptionCheckOptions.planIDs}
                        checkResult={subscriptionCheckOptions.checkResult}
                        options={options}
                        app={app}
                        hasPlanSelector={hasPlanSelector}
                        audience={audience}
                        isSignupTrial={isTrialCheckout}
                    />
                )}

                {hasPlanSelector && (
                    <>
                        <Box className="mt-8" style={boxWidth}>
                            <BoxHeader
                                step={step++}
                                title={c('pass_signup_2023: Header').t`Select your plan`}
                                middle={planSelectorHeaderMiddleText}
                                right={
                                    <>
                                        {mode !== SignupMode.MailReferral && (
                                            <CycleSelector
                                                mode="buttons"
                                                cycle={options.cycle}
                                                options={cycleOptions}
                                                onSelect={(cycle) => handleChangeCycle(cycle as Cycle)}
                                                size="small"
                                                color="norm"
                                                separators={false}
                                                shape="ghost"
                                                className="p-1"
                                                pill
                                            />
                                        )}
                                    </>
                                }
                            />
                            <BoxContent>
                                <PlanCardSelector
                                    subscriptionDataCycleMapping={model.subscriptionDataCycleMapping}
                                    audience={audience}
                                    plansMap={model.plansMap}
                                    selectedPlanName={selectedPlan.Name}
                                    cycle={options.cycle}
                                    currency={options.currency}
                                    dark={signupV2Theme.dark}
                                    planCards={planCards[audience]}
                                    onSelect={handleChangePlan}
                                    onSelectedClick={() => {
                                        if (!viewportWidth['<=medium']) {
                                            accountDetailsRef.current?.scrollInto('email');
                                        }
                                    }}
                                    loading={model.loadingDependencies}
                                />
                                <div className="flex justify-center lg:justify-end">
                                    <div className="inline-block mt-3 mb-2">{currencySelector}</div>
                                </div>
                                <div className={clsx(!showPaymentStep && 'visibility-hidden', 'flex justify-center')}>
                                    {!isTrialCheckout && <Guarantee />}
                                </div>
                            </BoxContent>
                        </Box>
                    </>
                )}
                {passLifetimeEnabled &&
                    !model.loadingDependencies &&
                    app === APPS.PROTONPASS &&
                    audience === Audience.B2C &&
                    signupParameters.preSelectedPlan !== PLANS.PASS_LIFETIME &&
                    (hasPlanSelector || signupParameters.preSelectedPlan === PLANS.FREE) && (
                        <PassLifetimeSpecialOffer
                            price={model.plansMap[PLANS.PASS_LIFETIME]?.Pricing?.[CYCLE.YEARLY] ?? null}
                            currency={options.currency}
                            email={signupParameters.email}
                        />
                    )}
                {hasUserSelector && (
                    <Box className="mt-12" style={boxWidth}>
                        {(() => {
                            const user = model?.session?.resumedSessionResult.User;
                            const hasUserStepOptimistic = model.loadingDependencies && initialSessionsLength;
                            const hasUserStep = (user && !loadingSignout) || hasUserStepOptimistic;

                            const hasBenefits = !hasUserStep;

                            const step2Summary = (() => {
                                if (isLoadingPaymentlessTrial) {
                                    return <PaymentlessTrialSummarySkeleton />;
                                }

                                // The Pass B2B auto-trial (welcome gift) flow still signs up for the Pass
                                // Professional trial, but should keep reading like a Pass Basic signup.
                                if (isPaymentlessTrial && !signupParameters.isPassB2BAutoTrial) {
                                    return (
                                        <AccountStepPaymentSummary
                                            model={model}
                                            options={options}
                                            selectedPlan={selectedPlan}
                                            loadingPaymentDetails={loadingPaymentDetails || loadingSignout}
                                            showRenewalNotice={showRenewalNotice}
                                            app={app}
                                            couponConfig={couponConfig}
                                            isPaymentlessTrial
                                        />
                                    );
                                }

                                // A provisioned deal is already sold, so it skips the benefits. The empty column keeps the
                                // account fields as wide as the sections below, without the card's height pushing them down.
                                if (provisioning) {
                                    return <div className="hidden md:block md:w-4/10 lg:w-1/3" aria-hidden="true" />;
                                }

                                return (
                                    <RightSummary
                                        variant={isDarkBg ? 'gradientBorder' : 'gradient'}
                                        className={clsx(
                                            'p-6 md:flex rounded-xl',
                                            !hasBenefits && 'visibility-hidden',
                                            // By default this section is hidden for small screens.
                                            // However we want to make an exception for the Pass Lifetime.
                                            selectedPlan.Name !== PLANS.PASS_LIFETIME && 'hidden'
                                        )}
                                    >
                                        {hasBenefits ? benefits : null}
                                    </RightSummary>
                                );
                            })();

                            const createANewAccount = (
                                <InlineLinkButton
                                    key="create-a-new-account"
                                    onClick={() => {
                                        withLoadingSignout(onSignOut()).catch(noop);
                                    }}
                                >
                                    {c('pass_signup_2023: Action').t`create a new account`}
                                </InlineLinkButton>
                            );

                            const willShowStep2 = showCheckoutStep;
                            const willHaveSingleStep = step === 1 && !willShowStep2;
                            const accountStep = willHaveSingleStep ? undefined : step++;

                            if (hasUserStepOptimistic && signupParameters.invite?.type === 'porkbun') {
                                return <SkeletonLoader width="100%" height="18rem" index={1} />;
                            }

                            if (hasUserStep) {
                                return (
                                    <>
                                        <BoxHeader
                                            step={accountStep}
                                            title={c('pass_signup_2023: Header')
                                                .t`Continue with your ${BRAND_NAME} account`}
                                        />
                                        <BoxContent>
                                            <div className="flex justify-space-between gap-10 lg:gap-20">
                                                <div className="flex-1 w-0">
                                                    {(() => {
                                                        if (hasUserStepOptimistic) {
                                                            return (
                                                                <SkeletonLoader width="100%" height="4.5em" index={1} />
                                                            );
                                                        }
                                                        if (user) {
                                                            return (
                                                                <AccountSwitcherItem
                                                                    data-testid="account-switcher-item"
                                                                    user={user}
                                                                    right={
                                                                        (activeSessions?.length || 0) > 1 ? (
                                                                            <Button
                                                                                color="norm"
                                                                                onClick={onOpenSwitch}
                                                                                shape="ghost"
                                                                            >
                                                                                {c('Action').t`Switch account`}
                                                                            </Button>
                                                                        ) : undefined
                                                                    }
                                                                />
                                                            );
                                                        }
                                                    })()}
                                                    {!showPaymentStep && (
                                                        <Button
                                                            color="norm"
                                                            pill
                                                            size="large"
                                                            className="mt-6 block mx-auto"
                                                            onClick={async () => {
                                                                await handleCompletion(getNoPaymentSubscriptionData());
                                                            }}
                                                            data-testid="signup-submit"
                                                        >
                                                            {cta}
                                                        </Button>
                                                    )}
                                                    <div
                                                        className={clsx(
                                                            'text-center',
                                                            showPaymentStep ? 'mt-6' : 'mt-4',
                                                            hasUserStepOptimistic && 'visibility-hidden'
                                                        )}
                                                    >
                                                        {
                                                            // translator: Full sentence "Or create a new account"
                                                            c('pass_signup_2023: Action').jt`Or ${createANewAccount}`
                                                        }
                                                    </div>
                                                </div>
                                                {step2Summary}
                                            </div>
                                        </BoxContent>
                                    </>
                                );
                            }

                            const showSignIn =
                                signupParameters.signIn &&
                                (signupParameters.mode !== SignupMode.Invite ||
                                    signupParameters.invite?.type === 'drive' ||
                                    signupParameters.invite?.type === 'porkbun') &&
                                signupParameters.mode !== SignupMode.MailReferral &&
                                signupParameters.mode !== SignupMode.PassSimpleLogin &&
                                !isTrialCheckout;

                            const inviteProps = (() => {
                                const contextProps: Partial<
                                    Pick<
                                        ComponentProps<typeof AccountFormDataContextProvider>,
                                        'availableSignupTypes' | 'defaultEmail'
                                    >
                                > = {};

                                const stepProps: Partial<
                                    Pick<ComponentProps<typeof AccountStepDetails>, 'emailReadOnly'>
                                > = {};

                                if (signupParameters.email) {
                                    contextProps.defaultEmail = signupParameters.email;
                                }

                                const invitation = signupParameters.invite;
                                if (
                                    invitation &&
                                    (invitation.type === 'wallet' ||
                                        invitation.type === 'pass' ||
                                        invitation.type === 'drive' ||
                                        invitation.type === 'porkbun')
                                ) {
                                    contextProps.defaultEmail = invitation.data.invitee;
                                    contextProps.availableSignupTypes = new Set([SignupType.External]);
                                    stepProps.emailReadOnly = invitation.data.invitee !== '';
                                }

                                if (isPaymentlessTrial) {
                                    contextProps.availableSignupTypes = new Set([SignupType.External]);
                                }

                                // A provisioned deal signs up with the admin email the agent negotiated. It is usually on
                                // the prospect's own domain, so it is locked.
                                const provisionedEmail = provisioning?.AdminEmail;
                                if (provisionedEmail) {
                                    contextProps.defaultEmail = provisionedEmail;
                                    contextProps.availableSignupTypes = new Set([SignupType.External]);
                                    stepProps.emailReadOnly = true;
                                }

                                return {
                                    contextProps,
                                    stepProps,
                                };
                            })();

                            return (
                                <>
                                    <BoxHeader
                                        {...(() => {
                                            if (
                                                signupParameters.invite?.type === 'wallet' ||
                                                signupParameters.invite?.type === 'pass'
                                            ) {
                                                return {
                                                    title: c('pass_signup_2023: Title').t`Create a ${appName} account`,
                                                };
                                            }

                                            if (signupParameters.invite?.type === 'drive') {
                                                return {
                                                    title: c('drive_signup_2023: Title')
                                                        .t`Create a free ${DRIVE_APP_NAME} account to securely access the file`,
                                                };
                                            }

                                            if (signupParameters.preSelectedPlan === PLANS.FREE) {
                                                return {
                                                    title: c('pass_signup_2023: Title')
                                                        .t`Create your ${BRAND_NAME} account`,
                                                };
                                            }

                                            return {
                                                title: c('pass_signup_2023: Title')
                                                    .t`Create your ${BRAND_NAME} account`,
                                                step: accountStep,
                                            };
                                        })()}
                                    />
                                    <BoxContent>
                                        <div className="flex md:flex-nowrap items-start justify-space-between gap-10 lg:gap-20">
                                            <div className="flex-1 w-0 relative">
                                                <AccountFormDataContextProvider
                                                    availableSignupTypes={new Set(signupTypes)}
                                                    {...inviteProps.contextProps}
                                                    domains={model.domains}
                                                    domainsLoaded={!model.loadingDependencies}
                                                    onValidationFailed={trackSignupAccountDetailsFailed}
                                                    onValidationSucceeded={trackSignupAccountDetailsCompleted}
                                                >
                                                    <AccountStepDetails
                                                        {...inviteProps.stepProps}
                                                        {...(signupParameters.mode === SignupMode.PassSimpleLogin
                                                            ? {
                                                                  emailDescription: c('Info')
                                                                      .t`By creating a ${PASS_APP_NAME} account with your SimpleLogin email, you can manage your aliases directly from ${PASS_APP_NAME}.`,
                                                              }
                                                            : {})}
                                                        passwordFields={true}
                                                        accountStepDetailsRef={accountDetailsRef}
                                                        disableChange={loadingSignup || hasReservedUser}
                                                        onSubmit={
                                                            !showPaymentStep
                                                                ? async () => {
                                                                      if (
                                                                          selectedPlan.Name === PLANS.FREE &&
                                                                          !signupParameters.noPromo
                                                                      ) {
                                                                          if (
                                                                              app === APPS.PROTONMAIL &&
                                                                              mailTrialOfferEnabled
                                                                          ) {
                                                                              try {
                                                                                  await fetchTrialPrice(PLANS.MAIL);

                                                                                  setUpsellMailTrialModal(true);

                                                                                  return;
                                                                              } catch {}
                                                                          }
                                                                          if (
                                                                              app === APPS.PROTONDRIVE &&
                                                                              driveTrialOfferEnabled
                                                                          ) {
                                                                              try {
                                                                                  await fetchTrialPrice(PLANS.DRIVE);

                                                                                  setUpsellDriveTrialModal(true);

                                                                                  return;
                                                                              } catch {}
                                                                          }
                                                                          if (
                                                                              app === APPS.PROTONPASS &&
                                                                              passTrialOfferEnabled
                                                                          ) {
                                                                              try {
                                                                                  await fetchTrialPrice(PLANS.PASS);

                                                                                  setUpsellPassTrialModal(true);

                                                                                  return;
                                                                              } catch {}
                                                                          }
                                                                      }

                                                                      let subscriptionData =
                                                                          getNoPaymentSubscriptionData();
                                                                      if (
                                                                          mode === SignupMode.MailReferral &&
                                                                          selectedPlan.Name !== PLANS.FREE
                                                                      ) {
                                                                          subscriptionData = {
                                                                              ...subscriptionData,
                                                                              cycle: CYCLE.MONTHLY,
                                                                              planIDs: options.planIDs,
                                                                          };
                                                                      }
                                                                      withLoadingSignup(
                                                                          handleCompletion(subscriptionData)
                                                                      ).catch(noop);
                                                                  }
                                                                : accountStepPaymentRef.current?.process
                                                        }
                                                        onFormValidChange={setIsFormValid}
                                                        footer={(details) => {
                                                            return (
                                                                <>
                                                                    {showOrganizationSize &&
                                                                        !model.loadingDependencies && (
                                                                            <SignupOrganizationSize
                                                                                model={model}
                                                                                options={options}
                                                                                onChangePlanIDs={(planIDs) =>
                                                                                    handleOptimistic({ planIDs })
                                                                                }
                                                                                telemetryContext={telemetryContext}
                                                                                isTrialMode={isPaymentlessTrial}
                                                                                hideTrialUsersCaption={
                                                                                    signupParameters.isPassB2BAutoTrial
                                                                                }
                                                                            />
                                                                        )}
                                                                    {!showPaymentStep && (
                                                                        <div className="mb-4">
                                                                            <Button
                                                                                {...(() => {
                                                                                    if (
                                                                                        loadingSignup ||
                                                                                        checkingTrial ||
                                                                                        isRecheckingOrganizationSize
                                                                                    ) {
                                                                                        return { loading: true };
                                                                                    }
                                                                                    if (disableInitialFormSubmit) {
                                                                                        return {
                                                                                            disabled: true,
                                                                                            noDisabledStyles: true,
                                                                                        };
                                                                                    }
                                                                                })()}
                                                                                type="submit"
                                                                                size="large"
                                                                                color="norm"
                                                                                className="block mx-auto"
                                                                                fullWidth={isPaymentlessTrial}
                                                                                pill
                                                                                data-testid="signup-submit"
                                                                            >
                                                                                {cta}
                                                                            </Button>
                                                                        </div>
                                                                    )}
                                                                    {(showSignIn || details.emailAlreadyUsed) && (
                                                                        <div className="text-center">
                                                                            <span>
                                                                                {(() => {
                                                                                    if (
                                                                                        signupParameters.signIn ===
                                                                                            'redirect' &&
                                                                                        // we don't redirect users if a coupon is present to avoid loosing the offer
                                                                                        !signupParameters.coupon
                                                                                    ) {
                                                                                        const searchParams =
                                                                                            new URLSearchParams();
                                                                                        searchParams.set(
                                                                                            'email',
                                                                                            details.email
                                                                                        );
                                                                                        const signIn = (
                                                                                            <Link
                                                                                                key="signin"
                                                                                                className="link link-focus text-nowrap"
                                                                                                to={`${signInPath}?${searchParams.toString()}`}
                                                                                            >
                                                                                                {c('Link').t`Sign in`}
                                                                                            </Link>
                                                                                        );
                                                                                        // translator: Full sentence "Already have an account? Sign in"
                                                                                        return c('Go to sign in')
                                                                                            .jt`Already have an account? ${signIn}`;
                                                                                    }

                                                                                    const signIn = (
                                                                                        <InlineLinkButton
                                                                                            key="signin"
                                                                                            className="link link-focus text-nowrap"
                                                                                            onClick={() => {
                                                                                                if (
                                                                                                    disableInitialFormSubmit
                                                                                                ) {
                                                                                                    return;
                                                                                                }
                                                                                                onOpenLogin({
                                                                                                    email: details.email.trim(),
                                                                                                    location: 'step2',
                                                                                                });
                                                                                            }}
                                                                                        >
                                                                                            {c('Link').t`Sign in`}
                                                                                        </InlineLinkButton>
                                                                                    );

                                                                                    const switchAccount = (
                                                                                        <InlineLinkButton
                                                                                            key="switch"
                                                                                            className="link link-focus text-nowrap"
                                                                                            onClick={() => {
                                                                                                if (
                                                                                                    disableInitialFormSubmit
                                                                                                ) {
                                                                                                    return;
                                                                                                }
                                                                                                onOpenSwitch();
                                                                                            }}
                                                                                        >
                                                                                            {c('Link')
                                                                                                .t`switch account`}
                                                                                        </InlineLinkButton>
                                                                                    );
                                                                                    return (activeSessions?.length ||
                                                                                        0) >= 1
                                                                                        ? // translator: Full sentence "Already have an account? Sign in or switch account"
                                                                                          c('Go to sign in')
                                                                                              .jt`Already have an account? ${signIn} or ${switchAccount}`
                                                                                        : // translator: Full sentence "Already have an account? Sign in"
                                                                                          c('Go to sign in')
                                                                                              .jt`Already have an account? ${signIn}`;
                                                                                })()}
                                                                            </span>
                                                                        </div>
                                                                    )}
                                                                    {!showPaymentStep && terms}
                                                                    {selectedPlan.Name === PLANS.PASS_LIFETIME && (
                                                                        <PassLifetimeFeaturedSection className="mt-8" />
                                                                    )}
                                                                </>
                                                            );
                                                        }}
                                                    />
                                                </AccountFormDataContextProvider>
                                            </div>
                                            {step2Summary}
                                        </div>
                                    </BoxContent>
                                </>
                            );
                        })()}
                    </Box>
                )}
                {showCheckoutStep && (
                    // A provisioned deal continues the account form with its plan details, as close as its own sections.
                    <Box className={provisioning ? undefined : 'mt-12'} style={boxWidth}>
                        {
                            // A provisioned deal numbers its own steps: plan details, billing details, then checkout.
                            !provisioning && (
                                <BoxHeader
                                    step={step++}
                                    title={
                                        isTrialCheckout
                                            ? c('b2b_trials_2025: Header').t`Payment details`
                                            : c('pass_signup_2023: Header').t`Checkout`
                                    }
                                    right={!hasPlanSelector ? currencySelector : null}
                                />
                            )
                        }
                        <BoxContent>
                            {isTrialCheckout && (
                                <div className="mb-4 text-sm color-weak">
                                    {c('b2b_trials_2025_Info').t`During the trial period, you can have up to 10 users.`}
                                </div>
                            )}
                            {isProvisionedBankTransfer ? (
                                <div className="flex flex-column md:flex-row items-stretch md:items-start justify-space-between gap-10 lg:gap-20">
                                    <div className="shrink-0 md:flex-1 order-1 md:order-0">
                                        {renderProvisioningDetails(step)}
                                    </div>
                                    <AccountStepPaymentSummary
                                        model={model}
                                        options={options}
                                        selectedPlan={selectedPlan}
                                        loadingPaymentDetails={loadingPaymentDetails}
                                        showRenewalNotice={showRenewalNotice}
                                        app={app}
                                        couponConfig={couponConfig}
                                    />
                                </div>
                            ) : (
                                <AccountStepPayment
                                    selectedPlan={selectedPlan}
                                    cta={cta}
                                    terms={terms}
                                    key={model.session?.resumedSessionResult.UID || 'free'}
                                    defaultMethod={model.session?.defaultPaymentMethod}
                                    accountStepPaymentRef={accountStepPaymentRef}
                                    api={normalApi}
                                    model={model}
                                    handleOptimistic={handleOptimistic}
                                    options={options}
                                    loadingSignup={loadingSignup}
                                    loadingPaymentDetails={loadingPaymentDetails || loadingSignout}
                                    isDarkBg={isDarkBg}
                                    signupParameters={signupParameters}
                                    showRenewalNotice={showRenewalNotice}
                                    app={app}
                                    onPay={async (payment, type) => {
                                        if (payment === 'signup-token') {
                                            await handleCompletion(model.subscriptionData, 'signup-token');
                                            return;
                                        }
                                        await handleCompletion({
                                            ...model.subscriptionData,
                                            payment,
                                            type,
                                        });
                                    }}
                                    onValidate={async () => {
                                        return accountDetailsRef.current?.validate() ?? true;
                                    }}
                                    isFormValid={isFormValid}
                                    withLoadingSignup={withLoadingSignup}
                                    onBillingAddressChange={(
                                        billingAddress: BillingAddress,
                                        vatNumber: string | undefined
                                    ) => {
                                        handleOptimistic({ billingAddress, vatNumber });
                                    }}
                                    onVatNumberChange={(vatNumber) => {
                                        setModel((model) => ({
                                            ...model,
                                            subscriptionData: { ...model.subscriptionData, vatNumber },
                                        }));
                                        handleOptimistic({ vatNumber });
                                    }}
                                    paymentsApi={getPaymentsApi(normalApi)}
                                    telemetryContext={telemetryContext}
                                    onMethodChanged={(method) => {
                                        // The first method is the default one, not a choice of the user
                                        if (
                                            selectedMethodRef.current &&
                                            selectedMethodRef.current.type !== method.type
                                        ) {
                                            trackSignupPaymentMethodSelected(method.type);
                                        }
                                        selectedMethodRef.current = method;
                                    }}
                                    couponConfig={couponConfig}
                                    renewalNotice={checkoutView.render('renewalNotice')}
                                >
                                    {provisioning && (
                                        <>
                                            {renderProvisioningDetails(step)}
                                            <div className="mt-12 mb-8">
                                                <BoxHeader
                                                    step={step + 2}
                                                    title={c('pass_signup_2023: Header').t`Checkout`}
                                                />
                                            </div>
                                        </>
                                    )}
                                </AccountStepPayment>
                            )}
                        </BoxContent>
                    </Box>
                )}
            </div>
        </Layout>
    );
};

export default Step1;
