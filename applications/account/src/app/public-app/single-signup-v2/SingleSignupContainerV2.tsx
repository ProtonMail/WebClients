import { useCallback, useEffect, useRef, useState } from 'react';
import { useHistory } from 'react-router-dom';

import { c } from 'ttag';

import { useGetEntitlementCatalog } from '@proton/account/entitlementCatalog/hooks';
import { useGetPaymentStatus } from '@proton/account/paymentStatus/hooks';
import { useGetPlans } from '@proton/account/plans/hooks';
import { generateDeferredMnemonicData } from '@proton/account/recovery/recoveryKit/generateDeferredMnemonicData';
import { usePrefetchGenerateRecoveryKit } from '@proton/account/recovery/recoveryKit/usePrefetchGenerateRecoveryKit';
import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import StandardLoadErrorPage from '@proton/components/containers/app/StandardLoadErrorPage';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import metrics from '@proton/metrics/metricsInstance';
import observeApiError from '@proton/metrics/observeApiError';
import { usePaymentsApi } from '@proton/payments-hooks/react-extensions/usePaymentsApi';
import { VatReverseChargeErrorModal } from '@proton/payments-ui/ui/billing-address/containers/VatReverseChargeErrorModal';
import { useGetIsOffersEnabled } from '@proton/payments-ui/ui/subscriptions/useSubscriptionSearchParams';
import { loadInitialBillingAddress } from '@proton/payments/core/billing-address/load-initial-billing-address';
import { DEFAULT_CYCLE, PAYMENT_METHOD_TYPES, PLANS } from '@proton/payments/core/constants';
import { getPreferredCurrency } from '@proton/payments/core/currencies';
import type { Currency } from '@proton/payments/core/interface';
import { hasPlanIDs } from '@proton/payments/core/planIDs';
import { getSimplePriceString } from '@proton/payments/core/price-format';
import { getHas2025OfferCoupon, getPlanIDs } from '@proton/payments/core/subscription/helpers';
import type { FullPlansMap } from '@proton/payments/core/subscription/interface';
import { noSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import { checkoutTelemetry } from '@proton/payments/telemetry/telemetry';
import { checkReferrer } from '@proton/shared/lib/api/core/referrals';
import { queryAvailableDomains } from '@proton/shared/lib/api/domains';
// eslint-disable-next-line proton/restricted-imports
import { getSilentApi, getUIDApi } from '@proton/shared/lib/api/helpers/customConfig';
import { TelemetryAccountSignupEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { getUser } from '@proton/shared/lib/api/user';
import { getAppHref } from '@proton/shared/lib/apps/helper';
import type { ProductParam } from '@proton/shared/lib/apps/product';
import { normalizeProduct } from '@proton/shared/lib/apps/product';
import { getIsPassApp } from '@proton/shared/lib/authentication/apps';
import { InvalidPersistentSessionError } from '@proton/shared/lib/authentication/error';
import type { ActiveSession, GetActiveSessionsResult } from '@proton/shared/lib/authentication/persistedSessionHelper';
import { resumeSession } from '@proton/shared/lib/authentication/persistedSessionHelper';
import { appendReturnUrlParams } from '@proton/shared/lib/authentication/returnUrl';
import { sendExtensionMessage } from '@proton/shared/lib/browser/extension';
import type { APP_NAMES, CLIENT_TYPES } from '@proton/shared/lib/constants';
import { APPS, BRAND_NAME } from '@proton/shared/lib/constants';
import { isElectronApp } from '@proton/shared/lib/helpers/desktop';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';
import { wait } from '@proton/shared/lib/helpers/promise';
import { captureMessage } from '@proton/shared/lib/helpers/sentry';
import { getPathFromLocation, stringifySearchParams } from '@proton/shared/lib/helpers/url';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import type { User } from '@proton/shared/lib/interfaces/User';
import { getDecryptedUserKeysHelper } from '@proton/shared/lib/keys/getDecryptedUserKeys';
import { getIsB2BAudienceFromPlan } from '@proton/shared/lib/payments/plan/helpers';
import { formatUser } from '@proton/shared/lib/user/helpers';
import { useFlag } from '@proton/unleash/useFlag';
import isTruthy from '@proton/utils/isTruthy';
import noop from '@proton/utils/noop';

import mailReferPage from '../../../pages/refer-a-friend';
import { ACCOUNT_PATHS } from '../../accountPaths';
import type { AuthSession, OnLoginCallback } from '../authSession';
import type { Paths } from '../helper';
import { useGetAccountKTActivation } from '../hooks/useGetAccountKTActivation';
import useLocationWithoutLocale from '../hooks/useLocationWithoutLocale';
import type { MetaTags } from '../hooks/useMetaTags';
import { useMetaTags } from '../hooks/useMetaTags';
import { cachedPlans, cachedPlansMap } from '../signup/defaultPlans';
import { getIsSignupTrial, getOptimisticDomains, isPorkbunSignup, isReferralSignup } from '../signup/helper';
import type {
    InviteData,
    SessionData,
    SignupActionDoneResponse,
    SignupCacheResult,
    SignupInviteParameters,
    SubscriptionData,
    UserCacheResult,
} from '../signup/interfaces';
import { SignupHumanVerification } from '../signup/interfaces';
import {
    InvalidProvisioningLinkError,
    getProvisionedDeal,
    getProvisionedPlanParameters,
    getProvisionedSignupParameters,
    resolveProvisioning,
} from '../signup/orgProvisioning';
import { getPlanIDsFromParamsWithForcedAddons } from '../signup/searchParams';
import { SubscriptionSetupError, handleDone, handleSetupUser, handleSubscribeUser } from '../signup/signupActions';
import { handleCreateUser } from '../signup/signupActions/handleCreateUser';
import {
    sendSignupAccountCreationTelemetry,
    sendSignupLoadTelemetry,
    sendSignupSubscriptionTelemetryEvent,
} from '../signup/signupTelemetry';
import ExpiredError from '../standalone/ExpiredError';
import { PublicAppContext } from '../state-machine/PublicAppContext';
import { selectSignInPath } from '../state-machine/publicAppStateMachine';
import Layout from './Layout';
import LoginModal from './LoginModal';
import { SignupV2ThemeProvider, getSignupV2Theme } from './SignupV2ThemeProvider';
import type { Step1Rref } from './Step1';
import Step1 from './Step1';
import Step2 from './Step2';
import SwitchModal from './SwitchModal';
import { defaultSignupModel } from './constants';
import { getSessionsData } from './getSessionsData';
import {
    getAccessiblePlans,
    getFreeSubscriptionData,
    getNewAccountOnlyPlanText,
    getOptimisticPlanCardSubscriptionData,
    getOtherUserSessions,
    getRelativeUpsellPrice,
    getSessionDataFromSignup,
    getSubscriptionDataCycleMapping,
    getTemporarySignupParameters,
    getUserInfo,
    loadEntitlementCatalog,
} from './helper';
import type { OnTriggerModals, SignupConfiguration, SignupModelV2, SignupParameters2 } from './interface';
import { SignupMode, Steps, isRegularPlanCard } from './interface';
import type { TelemetryMeasurementData } from './measure';
import { getPaymentMethodsAvailable, getPlanNameFromSession, getSignupTelemetryData } from './measure';
import AccessModal from './modals/AccessModal';
import PlanUnavailableModal from './modals/PlanUnavailableModal';
import SubUserModal from './modals/SubUserModal';
import UnlockModal from './modals/UnlockModal';
import UpsellModal from './modals/UpsellModal';
import VisionaryUpsellModal from './modals/VisionaryUpsellModal';
import { getOfferedSignupConfiguration } from './offeredSignupConfiguration';
import { useGetPassB2BAutoTrialEnabled } from './pass/useGetPassB2BAutoTrialEnabled';
import { getSignupConfiguration } from './signupConfiguration';
import { getSignupParameters } from './signupParameters';
import {
    SIGNUP_STEPS,
    getAccountCreationFailureReason,
    startSignupTracking,
    setSignupAccountRequestPending,
    stopSignupTracking,
    trackSignupAccountCreated,
    trackSignupFailed,
    trackSignupHumanVerificationCompleted,
    trackSignupPlanSelectionLoaded,
} from './telemetry/signupFunnelEvents';
import { useGetSignupConfigurationFlags } from './useGetSignupConfigurationFlags';

const getPorkbunPaymentUrl = ({ data }: { data: Extract<SignupInviteParameters, { type: 'porkbun' }>['data'] }) => {
    return getAppHref(
        `${ACCOUNT_PATHS.PORKBUN_SIGNUP}${stringifySearchParams(
            {
                email: data.invitee,
                token: data.porkbunToken,
            },
            '?'
        )}`,
        APPS.PROTONACCOUNT
    );
};

const getPorkbunClaimUrl = ({
    data,
    localID,
}: {
    data: Extract<SignupInviteParameters, { type: 'porkbun' }>['data'];
    localID: number;
}) => {
    return getAppHref(
        `/partner/porkbun/claim${stringifySearchParams(
            {
                email: data.invitee,
                token: data.porkbunToken,
            },
            '?'
        )}`,
        APPS.PROTONACCOUNT,
        localID
    );
};

interface Props {
    initialSearchParams?: URLSearchParams;
    onLogin: OnLoginCallback;
    productParam: ProductParam;
    toApp?: APP_NAMES;
    toAppName?: string;
    onBack?: () => void;
    clientType: CLIENT_TYPES;
    activeSessions?: ActiveSession[];
    onGetActiveSessions?: () => Promise<GetActiveSessionsResult>;
    fork: boolean;
    metaTags: MetaTags;
    paths: Paths;
    onPreSubmit?: () => Promise<void>;
    onStartAuth: () => Promise<void>;
    /** For the sign-in modal: subscribes to the unauthenticated session's expiry; returns the unsubscribe. */
    onSessionExpired: (listener: () => void) => () => void;
    initialSessionsLength: boolean;
    /** The signup only hands a session to another app: the API ends the browser's session 30 minutes later. */
    ephemeral?: boolean;
}

const SingleSignupContainerV2 = ({
    initialSearchParams,
    paths,
    metaTags,
    fork,
    toApp,
    activeSessions,
    onGetActiveSessions,
    onLogin,
    productParam,
    clientType,
    onPreSubmit,
    onStartAuth,
    onSessionExpired,
    initialSessionsLength,
    ephemeral = false,
}: Props) => {
    const getKtActivation = useGetAccountKTActivation();
    const { APP_NAME } = useConfig();
    const visionarySignupEnabled = useFlag('VisionarySignup');
    const isNewB2BPlanEnabled = useFlag('NewProtonBusinessBundlePlans');
    const lumoMultiSubscriptions = useFlag('LumoMultiSubscriptions');
    const getIsPassB2BAutoTrialEnabled = useGetPassB2BAutoTrialEnabled(toApp);
    const getSignupConfigurationFlags = useGetSignupConfigurationFlags();
    const getEntitlementCatalog = useGetEntitlementCatalog();
    const signInPath = PublicAppContext.useSelector(selectSignInPath);
    const isLumoPlans2026Enabled = useFlag('LumoPlans2026');

    const history = useHistory();
    const location = useLocationWithoutLocale<{ invite?: InviteData }>();
    const getIsOffersEnabled = useGetIsOffersEnabled();
    const audience = (() => {
        if (
            [
                ACCOUNT_PATHS.PASS_SIGNUP_B2B,
                ACCOUNT_PATHS.MAIL_SIGNUP_B2B,
                ACCOUNT_PATHS.DRIVE_SIGNUP_B2B,
                ACCOUNT_PATHS.CALENDAR_SIGNUP_B2B,
                ACCOUNT_PATHS.LUMO_SIGNUP_B2B,
                ACCOUNT_PATHS.MEET_SIGNUP_B2B,
                ACCOUNT_PATHS.BUSINESS_SIGNUP,
                ACCOUNT_PATHS.BUSINESS_SIGNUP_GENERIC,
            ].includes(location.pathname as any)
        ) {
            return Audience.B2B;
        }
        return Audience.B2C;
    })();
    const isMailRefer = isReferralSignup(location);
    const isPorkbun = isPorkbunSignup(location);
    useMetaTags(isMailRefer ? mailReferPage() : metaTags);

    const step1Ref = useRef<Step1Rref | undefined>(undefined);

    // Override the app to always be mail in trial or refer-a-friend signup
    if (isMailRefer) {
        toApp = APPS.PROTONMAIL;
    }

    let partner: 'porkbun' | undefined;
    if (isPorkbun) {
        toApp = APPS.PROTONMAIL;
        partner = 'porkbun';
    }

    const unauthApi = useApi();
    const { getPaymentsApi } = usePaymentsApi();
    const getPlans = useGetPlans();
    const getPaymentStatus = useGetPaymentStatus();
    const [error, setError] = useState<any>();
    const [setupError, setSetupError] = useState<string>();
    const handleError = useErrorHandler();
    const [tmpLoginEmail, setTmpLoginEmail] = useState('');
    const [switchModalProps, setSwitchModal, renderSwitchModal] = useModalState();
    const [loginModalProps, setLoginModal, renderLoginModal] = useModalState();
    const { viewportWidth } = useActiveBreakpoint();

    const [unlockModalProps, setUnlockModal, renderUnlockModal] = useModalState();
    const [upsellModalProps, setUpsellModal, renderUpsellModal] = useModalState();
    const [visionaryModalProps, setVisionaryModal, renderVisionaryModal] = useModalState();
    const [subUserModalProps, setSubUserModal, renderSubUserModal] = useModalState();
    const [accessModalProps, setHasAccessModal, renderAccessModal] = useModalState();
    const [planUnavailableModalProps, setHasPlanUnavailableModal, renderPlanUnavailableModal] = useModalState();
    const [vatReverseChargeErrorModalProps, setHasVatReverseChargeErrorModal, renderVatReverseChargeErrorModal] =
        useModalState();
    // As read from the URL. Use `signupParameters` (with the signup configuration's overrides applied) elsewhere
    const [urlSignupParameters, setUrlSignupParameters] = useState((): SignupParameters2 => {
        return getSignupParameters({
            toApp,
            location,
            visionarySignupEnabled,
            initialSearchParams,
            partner,
        });
    });

    const theme = getSignupV2Theme(toApp, audience, viewportWidth, urlSignupParameters, initialSearchParams);

    const [model, setModel] = useState<SignupModelV2>(() => {
        // Add free plan
        const plans = cachedPlans;
        const plansMap = cachedPlansMap;
        const currency = 'CHF';
        const cycle = urlSignupParameters.cycle || DEFAULT_CYCLE;

        const signupConfiguration = getSignupConfiguration({
            toApp,
            audience,
            signupParameters: urlSignupParameters,
            viewportWidth,
            theme,
            model: defaultSignupModel,
            isNewB2BPlanEnabled,
            isLumoPlans2026Enabled,
        });

        const planParameters = getPlanIDsFromParamsWithForcedAddons({
            plans,
            currency,
            signupParameters: { ...urlSignupParameters, ...signupConfiguration.signupParametersOverrides },
            defaults: signupConfiguration.defaults,
            plansMap,
        });
        const planIDs = planParameters.planIDs;

        const billingAddress = {
            CountryCode: '',
            State: '',
        };

        const subscriptionData = getOptimisticPlanCardSubscriptionData({
            currency,
            cycle,
            planIDs,
            plansMap,
            billingAddress,
        });

        return {
            ...defaultSignupModel,
            domains: getOptimisticDomains(),
            plans,
            plansMap,
            planParameters,
            subscriptionData,
        };
    });
    const setModelDiff = useCallback((diff: Partial<SignupModelV2>) => {
        return setModel((model) => ({
            ...model,
            ...diff,
        }));
    }, []);

    const UID = model.session?.resumedSessionResult.UID;
    const normalApi = UID ? getUIDApi(UID, unauthApi) : unauthApi;
    const silentApi = getSilentApi(normalApi);

    const signupConfiguration = getOfferedSignupConfiguration(
        getSignupConfiguration({
            toApp,
            audience,
            signupParameters: urlSignupParameters,
            viewportWidth,
            theme,
            model,
            isNewB2BPlanEnabled,
            isLumoPlans2026Enabled,
        }),
        model.session?.multiSubscriptionContext
    );
    const signupParameters = { ...urlSignupParameters, ...signupConfiguration.signupParametersOverrides };

    // true iff trial detected through signupParameters (thus the signup prefix)
    const signupTrial = !!signupParameters.trial;
    const {
        planCards,
        product,
        shortProductAppName,
        productAppName,
        preload,
        onboarding,
        setupImg,
        generateMnemonic,
        CustomStep,
    } = signupConfiguration;
    const visionaryPlan = model.plansMap[PLANS.VISIONARY];

    useEffect(() => {
        const run = async () => {
            // In the main container so that it's ready, but can potentially be moved to custom step
            const app = APPS.PROTONPASSBROWSEREXTENSION;

            const result = await sendExtensionMessage(
                { type: 'pass-installed' },
                { app: APPS.PROTONPASSBROWSEREXTENSION, maxTimeout: 1_000 }
            );

            setModelDiff({ extension: { app, installed: result?.type === 'success' } });
        };

        run().catch(noop);
    }, []);

    usePrefetchGenerateRecoveryKit();

    // Set while rendering, not in an effect: the effects of the children run first and emit events too.
    // `toApp` is the product of the page: the Calendar signup uses the Mail configuration, so `product` is not it.
    startSignupTracking(toApp);
    useEffect(() => {
        // The cleanup stops the tracking: StrictMode then runs this effect again, which starts it back
        startSignupTracking(toApp);
        return stopSignupTracking;
    }, [toApp]);

    const isSignedIn = !!model.session;
    useEffect(() => {
        if (model.step === Steps.Account && !isSignedIn) {
            trackSignupPlanSelectionLoaded();
        }
    }, [model.step, isSignedIn]);

    const measure = (data: TelemetryMeasurementData) => {
        const values = 'values' in data ? data.values : {};
        const flow = (() => {
            if (toApp === APPS.PROTONDRIVE || toApp === APPS.PROTONDOCS) {
                if (audience === Audience.B2B) {
                    return 'drive_signup_b2b';
                }
                return 'drive_signup';
            }
            if (toApp === APPS.PROTONCALENDAR) {
                if (audience === Audience.B2B) {
                    return 'calendar_signup_b2b';
                }
                return 'calendar_signup';
            }
            if (toApp === APPS.PROTONMAIL) {
                if (audience === Audience.B2B) {
                    return 'mail_signup_b2b';
                }
                return 'mail_signup';
            }
            if (toApp === APPS.PROTONWALLET) {
                return 'wallet_signup';
            }
            if (getIsPassApp(toApp)) {
                if (audience === Audience.B2B) {
                    return 'pass_signup_b2b';
                }
                return 'pass_signup';
            }
            if (productParam === 'business') {
                return 'business_signup';
            }
            if (toApp === APPS.PROTONLUMO) {
                if (audience === Audience.B2B) {
                    return 'lumo_signup_b2b';
                }
                return 'lumo_signup';
            }
            return 'generic_signup';
        })();
        return sendTelemetryReport({
            api: unauthApi,
            measurementGroup: TelemetryMeasurementGroups.accountSignup,
            event: data.event,
            dimensions: {
                ...data.dimensions,
                flow,
            },
            values,
            delay: false,
        }).catch(noop);
    };

    const upsellPlanCard = planCards[audience].find((planCard) => planCard.type === 'best');

    const refusedNewAccountOnlyPlan = signupConfiguration.newAccountOnlyPlans?.find(
        (plan) => model.subscriptionData.planIDs[plan]
    );

    const triggerModals: OnTriggerModals = ({ session, upsell, planParameters }) => {
        const planName = getPlanNameFromSession(session);

        if (session.state.access) {
            setHasAccessModal(true);
            return;
        }

        if (session.state.unavailable) {
            setHasPlanUnavailableModal(true);
            return;
        }

        if (session.subscription && upsell.plan?.Name) {
            // The selected plan is the plan we upsell to, pass through
            if (planParameters?.plan.Name === upsell.plan.Name) {
                return;
            }
            if ([PLANS.BUNDLE, PLANS.BUNDLE_PRO, PLANS.BUNDLE_PRO_2024].includes(upsell.plan.Name as any)) {
                setUnlockModal(true);
                return;
            }
            if (PLANS.VISIONARY === upsell.plan.Name) {
                setVisionaryModal(true);
                return;
            }
            // The selected plan is different from the plan we upsell to, show the upsell modal
            setUpsellModal(true);
            return;
        }

        if (session.organization && !session.state.payable) {
            if (getIsB2BAudienceFromPlan(planName)) {
                setSubUserModal(true);
                return;
            }
        }

        if (session.state.vatReverseChargeNotSupported) {
            setHasVatReverseChargeErrorModal(true);
            return;
        }
    };

    const getPlansInCurrency = async (
        currency: Currency,
        dependencies: Omit<
            Parameters<typeof getSubscriptionDataCycleMapping>[0],
            'plansMap' | 'signupConfiguration'
        > & {
            plans: typeof model.plans;
            signupConfiguration?: SignupConfiguration;
        }
    ) => {
        const {
            plans,
            signupConfiguration: configuration = signupConfiguration,
            ...cycleMappingDependencies
        } = dependencies;
        const plansMap = getPlansMap(plans, currency, false);
        const subscriptionDataCycleMapping = await getSubscriptionDataCycleMapping({
            ...cycleMappingDependencies,
            plansMap,
            signupConfiguration: configuration,
        });

        return { plansMap, subscriptionDataCycleMapping };
    };

    const changeCurrency = async (newCurrency: Currency): Promise<FullPlansMap> => {
        // if there is session, then use auth api, if there is no, then use unauth
        const silentApi = getSilentApi(
            model.session ? getUIDApi(model.session.resumedSessionResult.UID, unauthApi) : unauthApi
        );

        const { plansMap, subscriptionDataCycleMapping } = await getPlansInCurrency(newCurrency, {
            plans: model.plans,
            paymentsApi: getPaymentsApi(silentApi),
            coupon: signupParameters.coupon,
            offer: signupParameters.offer,
            billingAddress: model.subscriptionData.billingAddress,
            trial: signupTrial,
            entitlementCatalog: model.entitlementCatalog,
        });

        setModelDiff({
            plansMap,
            subscriptionDataCycleMapping,
        });

        return plansMap;
    };

    const getTelemetryContext = (session: SessionData | undefined) => {
        const isAuthenticated = !!session?.resumedSessionResult.UID;
        return isAuthenticated ? 'v2-signup-modification' : 'v2-signup';
    };

    useEffect(() => {
        const fetchDependencies = async () => {
            await onStartAuth().catch(noop);
            let silentApi = getSilentApi(unauthApi);

            const sessionsData = await getSessionsData({
                signupParameters,
                activeSessions,
                api: silentApi,
                onGetActiveSessions,
            });

            const resumedSession = sessionsData.session;

            if (
                !resumedSession &&
                signupParameters.invite?.type === 'porkbun' &&
                window.location.pathname === ACCOUNT_PATHS.PORKBUN_SIGN_IN
            ) {
                const url = new URL(ACCOUNT_PATHS.LOGIN, window.location.origin);
                url.searchParams.append('partner', signupParameters.invite.type);
                url.searchParams.append('email', signupParameters.invite.data.invitee);
                url.searchParams.append('prompt', 'login');
                appendReturnUrlParams(url.searchParams, {
                    url: getPathFromLocation(
                        new URL(
                            getPorkbunPaymentUrl({
                                data: signupParameters.invite.data,
                            })
                        )
                    ),
                    context: 'public',
                    target: 'account',
                });
                window.location.replace(url.toString());
                // Promise that never resolves
                await new Promise<void>(() => {});
            }

            if (resumedSession) {
                silentApi = getUIDApi(resumedSession.UID, silentApi);
            }

            const paymentsApi = getPaymentsApi(silentApi);
            const offer = signupParameters.offer && (await getIsOffersEnabled()) ? signupParameters.offer : undefined;

            const [
                { plans, freePlan },
                { paymentStatus, billingAddress: savedOrDetectedBillingInformation },
                resolvedProvisioning,
                entitlementCatalog,
            ] = await Promise.all([
                getPlans({ api: silentApi, offer }),
                loadInitialBillingAddress({
                    getPaymentStatus: () => getPaymentStatus({ api: silentApi }),
                    getFullBillingAddress: paymentsApi.getFullBillingAddress,
                    isAuthenticated: !!resumedSession?.UID,
                }),
                signupParameters.invite?.type === 'provisioning'
                    ? resolveProvisioning(silentApi, signupParameters.invite.data.token)
                    : undefined,
                signupParameters.trial
                    ? loadEntitlementCatalog(getEntitlementCatalog, silentApi, 'single-signup-v2-trial')
                    : undefined,
            ]);

            // The flag is resolved once here and kept in urlSignupParameters, so the initial plan and the rest of the
            // signup agree on it
            // Read after the requests above, so the flags (requested when the route opened) usually arrived already
            const isPassB2BAutoTrialFlagEnabled = await getIsPassB2BAutoTrialEnabled();
            // A provisioned deal's subscription only comes from the token lookup.
            const provisionedSignupParameters = resolvedProvisioning
                ? getProvisionedSignupParameters(resolvedProvisioning)
                : {};
            const flagSignupParameters = {
                ...urlSignupParameters,
                ...provisionedSignupParameters,
                isPassB2BAutoTrialFlagEnabled,
                offer,
            };
            const dependencySignupConfiguration = getSignupConfiguration({
                toApp,
                audience,
                signupParameters: flagSignupParameters,
                viewportWidth,
                theme,
                model,
                ...(await getSignupConfigurationFlags()),
            });
            const dependencySignupParameters = {
                ...flagSignupParameters,
                ...dependencySignupConfiguration.signupParametersOverrides,
            };
            const dependencyTrial = !!dependencySignupParameters.trial;

            const currency = getPreferredCurrency({
                paymentStatus,
                plans: getAccessiblePlans({
                    planCards: dependencySignupConfiguration.planCards,
                    audience,
                    plans,
                    paramPlanName: dependencySignupParameters.preSelectedPlan,
                }),
                paramCurrency: dependencySignupParameters.currency,
                paramPlanName: dependencySignupParameters.preSelectedPlan,
                user: resumedSession?.User ? formatUser(resumedSession?.User) : undefined,
                multiSubscriptionContext: noSubscriptionContext,
            });

            const modifiedSignupParameters = await getTemporarySignupParameters({
                session: resumedSession,
                signupParameters: dependencySignupParameters,
                api: silentApi,
            });

            const cycle = modifiedSignupParameters.cycle || dependencySignupConfiguration.defaults.cycle;
            const invite = modifiedSignupParameters.invite;
            const coupon = modifiedSignupParameters.coupon;

            const plansMap = getPlansMap(plans, currency, false);

            // Everything a provisioned link reads, plan included, put together once so pricing, the read-only
            // details and the org setup agree.
            const provisionedDeal =
                resolvedProvisioning && signupParameters.invite?.type === 'provisioning'
                    ? getProvisionedDeal({
                          token: signupParameters.invite.data.token,
                          provisioning: resolvedProvisioning,
                      })
                    : undefined;

            const planParameters = provisionedDeal
                ? getProvisionedPlanParameters(provisionedDeal, plansMap)
                : getPlanIDsFromParamsWithForcedAddons({
                      plans,
                      currency,
                      signupParameters: modifiedSignupParameters,
                      defaults: dependencySignupConfiguration.defaults,
                      plansMap,
                  });

            sendSignupLoadTelemetry({
                planIDs: planParameters.planIDs,
                flowId: 'single-page-signup',
                productIntent: toApp,
                currency,
                cycle,
            });

            const vatNumber = provisionedDeal ? provisionedDeal.vatNumber : modifiedSignupParameters.vatNumber;

            // A provisioned deal is priced and redeemed with the negotiated address, never the detected one.
            const initialBillingAddress = provisionedDeal
                ? provisionedDeal.billingAddress
                : {
                      ...savedOrDetectedBillingInformation,
                      // If the initial billing address loaded from the current user already has the extra data (Company,
                      // City, etc) then the input paramters have to be ignored, because inline editing of billing address
                      // isn't possible. Instead, user has to open the edit billing address modal.
                      Company: savedOrDetectedBillingInformation.Company ?? modifiedSignupParameters.orgName,
                      FirstName: savedOrDetectedBillingInformation.FirstName ?? modifiedSignupParameters.firstName,
                      LastName: savedOrDetectedBillingInformation.LastName ?? modifiedSignupParameters.lastName,
                      Address: savedOrDetectedBillingInformation.Address ?? modifiedSignupParameters.streetAddress,
                      City: savedOrDetectedBillingInformation.City ?? modifiedSignupParameters.city,
                  };

            const [
                { Domains: domains },
                referralData,
                { subscriptionData, upsell, ...userInfo },
                subscriptionDataCycleMapping,
            ] = await Promise.all([
                silentApi<{ Domains: string[] }>(queryAvailableDomains('signup')),
                invite?.type === 'mail'
                    ? await silentApi(checkReferrer(invite.data.referrer))
                          .then(() => ({
                              referrer: invite.data.referrer,
                              invite: invite.data.invite || '',
                          }))
                          .catch(() => undefined)
                    : undefined,
                getUserInfo({
                    lumoMultiSubscriptions,
                    getEntitlementCatalog,
                    paymentStatus,
                    newAccountOnlyPlans: signupConfiguration.newAccountOnlyPlans,
                    audience,
                    api: silentApi,
                    paymentsApi,
                    user: resumedSession?.User,
                    plans,
                    plansMap,
                    upsellPlanCard,
                    planParameters,
                    signupParameters: modifiedSignupParameters,
                    options: {
                        plansMap: plansMap,
                        planIDs: planParameters.planIDs,
                        currency,
                        cycle,
                        coupon,
                        offer: modifiedSignupParameters.offer,
                        billingAddress: initialBillingAddress,
                        trial: dependencyTrial,
                        ValidateBillingAddress: true,
                        VatId: vatNumber,
                        provisioningToken: provisionedDeal?.token,
                        entitlementCatalog,
                    },
                    toApp: product,
                    availableCycles: dependencySignupConfiguration.cycles,
                }),
                getSubscriptionDataCycleMapping({
                    signupConfiguration: dependencySignupConfiguration,
                    paymentsApi,
                    plansMap,
                    // if plan parameters are defined, we assume we won't be showing the plan cards
                    // and that we won't need to fetch the subscription data from the API call with each coupon
                    coupon: planParameters.defined ? null : coupon,
                    offer: modifiedSignupParameters.offer,
                    billingAddress: initialBillingAddress,
                    trial: !planParameters.defined && dependencyTrial,
                    entitlementCatalog,
                }),
            ]);

            const plansInSubscriptionCurrency =
                subscriptionData.currency === currency
                    ? { plansMap, subscriptionDataCycleMapping }
                    : await getPlansInCurrency(subscriptionData.currency, {
                          plans,
                          paymentsApi,
                          coupon: planParameters.defined ? null : coupon,
                          offer: modifiedSignupParameters.offer,
                          billingAddress: initialBillingAddress,
                          trial: !planParameters.defined && dependencyTrial,
                          entitlementCatalog,
                          signupConfiguration: dependencySignupConfiguration,
                      });

            let session: SessionData | undefined;
            if (resumedSession) {
                session = {
                    resumedSessionResult: resumedSession,
                    flow: 'auto-resume',
                    ...userInfo,
                };
            }

            checkoutTelemetry.reportInitialization({
                userCurrency: resumedSession?.User?.Currency,
                subscription: session?.subscription,
                selectedCurrency: currency,
                selectedPlanIDs: planParameters.planIDs,
                selectedCycle: cycle,
                selectedCoupon: coupon,
                selectedOffer: offer,
                selectedStep: null,
                build: APP_NAME,
                product: toApp,
                context: getTelemetryContext(session),
                isTrial: getIsSignupTrial({
                    signupTrial: dependencyTrial,
                    planIDs: planParameters.planIDs,
                    isProvisioned: Boolean(provisionedDeal),
                    entitlementCatalog,
                }),
                initialBillingAddress,
            });

            // TODO: How to define already paid behavior?
            if (resumedSession && userInfo.state.access && signupParameters.invite?.type === 'porkbun') {
                // Once porkbun payment has completed, the next step is to link the domains
                window.location.replace(
                    getPorkbunClaimUrl({
                        localID: resumedSession.localID,
                        data: signupParameters.invite.data,
                    })
                );
                // Promise that never resolves
                await new Promise<void>(() => {});
            }

            const signupParametersDiff: Partial<SignupParameters2> = {};
            if (isPassB2BAutoTrialFlagEnabled) {
                signupParametersDiff.isPassB2BAutoTrialFlagEnabled = true;
            }
            if (offer !== signupParameters.offer) {
                signupParametersDiff.offer = offer;
            }
            if (signupParameters.mode === SignupMode.Invite && signupParameters.hideFreePlan) {
                signupParametersDiff.hideFreePlan = false;
            }
            if (referralData) {
                signupParametersDiff.mode = SignupMode.MailReferral;
            } else {
                if (signupParameters.mode === SignupMode.MailReferral) {
                    signupParametersDiff.mode = SignupMode.Default;
                }
                if (isMailRefer) {
                    history.replace(ACCOUNT_PATHS.SIGNUP);
                }
            }
            if (provisionedDeal) {
                // Kept for the rest of the signup, such as signing in, so it stays on the deal's subscription.
                Object.assign(signupParametersDiff, provisionedSignupParameters);
                // Pre-fills the org setup step after signup.
                signupParametersDiff.orgName = provisionedDeal.details.OrganizationName;
            }
            if (Object.keys(signupParametersDiff).length > 0) {
                setUrlSignupParameters((old) => ({ ...old, ...signupParametersDiff }));
            }

            setModelDiff({
                session,
                domains,
                upsell,
                plans,
                planParameters,
                plansMap: plansInSubscriptionCurrency.plansMap,
                freePlan,
                subscriptionDataCycleMapping: plansInSubscriptionCurrency.subscriptionDataCycleMapping,
                referralData,
                inviteData: signupParameters.invite?.type === 'generic' ? signupParameters.invite.data : undefined,
                paymentStatus,
                subscriptionData: { ...subscriptionData, vatNumber },
                provisionedDeal,
                entitlementCatalog,
                cache: undefined,
                source: signupParameters.source,
                loadingDependencies: false,
                initialBillingAddress,
            });

            if (session?.resumedSessionResult.User) {
                triggerModals({
                    planParameters,
                    session,
                    upsell,
                    subscriptionData,
                });

                const planName = getPlanNameFromSession(session);
                void measure({
                    event: TelemetryAccountSignupEvents.pageLoad,
                    dimensions: {
                        signedin: 'yes',
                        intent: normalizeProduct(productParam),
                        plan: planName,
                    },
                });
            } else {
                void measure({
                    event: TelemetryAccountSignupEvents.pageLoad,
                    dimensions: {
                        signedin: 'no',
                        intent: normalizeProduct(productParam),
                        plan: PLANS.FREE,
                    },
                });
            }
            void measure({
                event: TelemetryAccountSignupEvents.bePaymentMethods,
                dimensions: getPaymentMethodsAvailable(paymentStatus.VendorStates),
            });
        };

        void fetchDependencies()
            .then(() => {
                metrics.core_single_signup_fetchDependencies_total.increment({
                    status: 'success',
                });
            })
            .catch((error) => {
                setError(error);

                observeApiError(error, (status) =>
                    metrics.core_single_signup_fetchDependencies_total.increment({
                        status,
                    })
                );
            });

        return () => {};
    }, []);

    const accountRef = useRef({ signingOut: false, signingIn: false });

    const handleSignOut = async (reset = false) => {
        if (!model.plans.length || accountRef.current.signingIn || accountRef.current.signingOut) {
            return;
        }

        setUrlSignupParameters((previous) => {
            // Clear the email on signout, signout implies the email exists so don't need to autofill it again
            if (previous.email) {
                return {
                    ...previous,
                    email: undefined,
                };
            }
            return previous;
        });

        try {
            accountRef.current.signingOut = true;
            await onStartAuth();

            // Override the silentApi to not use the one with the UID as we prepare the state
            const silentApi = getSilentApi(unauthApi);

            // Reset planIDs
            const planIDs = (() => {
                if (model.planParameters?.defined) {
                    return model.planParameters.planIDs;
                }
                const previousPlanIDs = model.subscriptionData.planIDs;
                // We keep the previous plan IDs if no addon was added and if the selected plan is included in any of the offered plans.
                if (
                    !reset &&
                    Object.keys(previousPlanIDs).length <= 1 &&
                    planCards[audience]
                        .filter(isRegularPlanCard)
                        .some((planCard) => (previousPlanIDs[planCard.plan] ?? 0) > 0)
                ) {
                    return previousPlanIDs;
                }
                return model.planParameters?.planIDs;
            })();

            const cycle = signupParameters.cycle || signupConfiguration.defaults.cycle;

            const paymentsApi = getPaymentsApi(silentApi);
            const userInfoPromise = getUserInfo({
                lumoMultiSubscriptions,
                getEntitlementCatalog,
                paymentStatus: model.paymentStatus,
                audience,
                api: silentApi,
                paymentsApi,
                options: {
                    plansMap: model.plansMap,
                    cycle,
                    currency: model.subscriptionData.currency,
                    planIDs,
                    coupon: signupParameters.coupon,
                    offer: signupParameters.offer,
                    billingAddress: model.subscriptionData.billingAddress,
                    trial: signupTrial,
                    ValidateBillingAddress: true,
                    VatId: undefined,
                    provisioningToken: model.provisionedDeal?.token,
                    entitlementCatalog: model.entitlementCatalog,
                },
                planParameters: model.planParameters!,
                signupParameters,
                plans: model.plans,
                plansMap: model.plansMap,
                upsellPlanCard,
                toApp: product,
                availableCycles: signupConfiguration.cycles,
            });

            const paymentStatusPromise = paymentsApi.paymentStatus();

            const [{ subscriptionData, upsell }, paymentStatus] = await Promise.all([
                userInfoPromise,
                paymentStatusPromise,
            ]);

            void measure({ event: TelemetryAccountSignupEvents.beSignOutSuccess, dimensions: {} });

            setModelDiff({
                optimistic: {},
                session: undefined,
                cache: undefined,
                upsell,
                subscriptionData,
                paymentStatus,
            });
        } finally {
            accountRef.current.signingOut = false;
        }
    };

    const handleSignIn = async (
        authSession: AuthSession,
        options?: {
            ignore?: boolean;
            /**
             * If true then derives the parameters (planIDs, cycle, currency) for subscription/check endpoint from the
             * URL parameters instead using the ones cached in the model. It is useful when we want to handle call
             * handleSignIn function as if it would be called on initial page loading.
             */
            restoreParameters: boolean;
        }
    ) => {
        if (
            !model.plans.length ||
            (!options?.ignore && accountRef.current.signingIn) ||
            accountRef.current.signingOut
        ) {
            return;
        }

        if (signupParameters.invite?.type === 'porkbun') {
            window.location.replace(
                getPorkbunPaymentUrl({
                    data: { ...signupParameters.invite.data, invitee: authSession.data.User.Email },
                })
            );
            // Promise that never resolves
            return new Promise(() => {});
        }

        try {
            accountRef.current.signingIn = true;
            // Override the silentApi to not use the one with the UID as we prepare the state
            const silentApi = getSilentApi(getUIDApi(authSession.data.UID, unauthApi));

            const [user] = await Promise.all([
                authSession.data.User || silentApi<{ User: User }>(getUser()).then(({ User }) => User),
            ]);

            const { cycle, currency, planIDs } = (() => {
                const modelCycle = model.subscriptionData.cycle;
                const modelCurrency = model.subscriptionData.currency;

                if (options?.restoreParameters) {
                    // A provisioned deal's plan can't change, so it's the deal's. Any other plan is rebuilt from the link.
                    const planIDs = model.provisionedDeal
                        ? model.provisionedDeal.planIDs
                        : getPlanIDsFromParamsWithForcedAddons({
                              plans: model.plans,
                              currency: model.subscriptionData.currency,
                              signupParameters,
                              defaults: signupConfiguration.defaults,
                              plansMap: model.plansMap,
                          }).planIDs;

                    return {
                        cycle: signupParameters.cycle ?? modelCycle,
                        currency: signupParameters.currency ?? modelCurrency,
                        planIDs,
                    };
                } else {
                    return {
                        cycle: modelCycle,
                        currency: modelCurrency,
                        planIDs: model.subscriptionData.planIDs,
                    };
                }
            })();

            const { subscriptionData, upsell, ...userInfo } = await getUserInfo({
                lumoMultiSubscriptions,
                getEntitlementCatalog,
                paymentStatus: model.paymentStatus,
                newAccountOnlyPlans: signupConfiguration.newAccountOnlyPlans,
                api: silentApi,
                audience,
                paymentsApi: getPaymentsApi(silentApi),
                user,
                plans: model.plans,
                plansMap: model.plansMap,
                upsellPlanCard,
                planParameters: model.planParameters!,
                signupParameters,
                options: {
                    plansMap: model.plansMap,
                    cycle,
                    currency,
                    planIDs,
                    coupon: model.subscriptionData.checkResult?.Coupon?.Code,
                    offer: signupParameters.offer,
                    billingAddress: model.subscriptionData.billingAddress,
                    trial: signupTrial,
                    ValidateBillingAddress: true,
                    VatId: undefined,
                    provisioningToken: model.provisionedDeal?.token,
                    entitlementCatalog: model.entitlementCatalog,
                },
                toApp: product,
                availableCycles: signupConfiguration.cycles,
            });

            const session: SessionData = {
                resumedSessionResult: authSession.data,
                flow: authSession.flow,
                ...userInfo,
            };

            const plansInSubscriptionCurrency =
                subscriptionData.currency === currency
                    ? {}
                    : await getPlansInCurrency(subscriptionData.currency, {
                          plans: model.plans,
                          paymentsApi: getPaymentsApi(silentApi),
                          coupon: signupParameters.coupon,
                          offer: signupParameters.offer,
                          billingAddress: model.subscriptionData.billingAddress,
                          trial: signupTrial,
                          entitlementCatalog: model.entitlementCatalog,
                      });

            setModelDiff({
                optimistic: {},
                session,
                cache: undefined,
                subscriptionData,
                upsell,
                ...plansInSubscriptionCurrency,
            });

            triggerModals({ planParameters: model.planParameters, session, upsell, subscriptionData });
            void measure({
                event: TelemetryAccountSignupEvents.beSignInSuccess,
                dimensions: { plan: getPlanNameFromSession(session) },
            });

            metrics.core_single_signup_signedInSession_total.increment({
                status: 'success',
            });
        } catch (error) {
            observeApiError(error, (status) =>
                metrics.core_single_signup_signedInSession_total.increment({
                    status,
                })
            );
        } finally {
            accountRef.current.signingIn = false;
        }
    };

    const handleSwitchSession = async (session: ActiveSession) => {
        if (!model.plans.length || accountRef.current.signingIn || accountRef.current.signingOut) {
            return;
        }
        try {
            accountRef.current.signingIn = true;
            const silentApi = getSilentApi(unauthApi);
            const resumedSession = await resumeSession({
                api: silentApi,
                localID: session.persisted.localID,
            });
            if (resumedSession) {
                return await handleSignIn(
                    { data: resumedSession, flow: 'switch' },
                    {
                        ignore: true,
                        restoreParameters: true,
                    }
                );
            }
        } catch (e) {
            if (e instanceof InvalidPersistentSessionError) {
                // The session is gone from storage, refresh the list so it can't be picked again
                void onGetActiveSessions?.()
                    .then(({ sessions }) => {
                        if (!getOtherUserSessions(sessions, model.session?.resumedSessionResult.User.ID).length) {
                            setSwitchModal(false);
                        }
                    })
                    .catch(noop);
            }
            throw e;
        } finally {
            accountRef.current.signingIn = false;
        }
    };

    if (error instanceof InvalidProvisioningLinkError) {
        return (
            <div className="absolute inset-center text-center">
                <ExpiredError type="provisioning" />
            </div>
        );
    }

    if (error) {
        return <StandardLoadErrorPage errorMessage={error.message} />;
    }

    const canGenerateMnemonic = (() => {
        const user = model.session;
        if (user) {
            return false;
        }
        return generateMnemonic;
    })();

    const br = <br key="br" />;

    const handleFinalizeSignup = async (result: SignupActionDoneResponse) => {
        try {
            if (signupParameters.invite?.type === 'porkbun') {
                // If it's porkbun signup, we reload this page to show the "signed in payment mode"
                window.location.replace(
                    getPorkbunPaymentUrl({
                        data: { ...signupParameters.invite.data, invitee: result.session.data.User.Email },
                    })
                );
                // Promise that never resolves
                return await new Promise<void>(() => {});
            }

            const loginResult = await onLogin(result.session);

            metrics.core_single_signup_complete_total.increment({
                status: 'success',
            });

            if (loginResult.state === 'complete') {
                // The page is leaving for the app: keep the step loading until it unloads
                return await new Promise<void>(() => {});
            }
        } catch (error) {
            observeApiError(error, (status) =>
                metrics.core_single_signup_complete_total.increment({
                    status,
                })
            );
            handleError(error);
        }
    };

    const handleLoginUser = async (cache: UserCacheResult) => {
        try {
            if (signupParameters.invite?.type === 'porkbun') {
                // Once porkbun payment has completed, the next step is to link the domains
                window.location.replace(
                    getPorkbunClaimUrl({
                        localID: cache.session.resumedSessionResult.localID,
                        data: signupParameters.invite.data,
                    })
                );
                // Promise that never resolves
                return await new Promise<void>(() => {});
            }

            const loginResult = await onLogin({
                data: cache.session.resumedSessionResult,
                flow: cache.session.flow,
            });

            metrics.core_single_signup_complete_total.increment({
                status: 'success',
            });

            if (loginResult.state === 'complete') {
                // The page is leaving for the app: keep the step loading until it unloads
                return await new Promise<void>(() => {});
            }
        } catch (error) {
            observeApiError(error, (status) =>
                metrics.core_single_signup_complete_total.increment({
                    status,
                })
            );
            handleError(error);
        }
    };

    const handleStartUserOnboarding = async (subscriptionData: SubscriptionData) => {
        if (!model.session) {
            throw new Error('Missing user session');
        }
        const cache: UserCacheResult = {
            type: 'user',
            subscriptionData,
            session: model.session,
        };
        if (onboarding.user) {
            setModelDiff({ subscriptionData: cache.subscriptionData, cache, step: Steps.Loading });
        } else {
            await handleLoginUser(cache);
        }
    };

    const relativePricePerMonth = getRelativeUpsellPrice(
        model.upsell,
        model.plansMap,
        model.subscriptionData.checkResult,
        model.session?.subscription,
        model.optimistic.cycle || model.subscriptionData.cycle
    );
    const relativePrice =
        relativePricePerMonth > 0
            ? getSimplePriceString(model.optimistic.currency || model.subscriptionData.currency, relativePricePerMonth)
            : undefined;

    const handleSetupExistingUser = async (cache: UserCacheResult) => {
        const getMnemonicData = async () => {
            if (!canGenerateMnemonic) {
                return;
            }
            const user = cache.session.resumedSessionResult.User;
            const emailAddress = user.Email || user.Name || '';

            const mnemonicData = await generateDeferredMnemonicData({
                api: silentApi,
                username: user.Name,
                getUserKeys: async () => {
                    const userKeys = await getDecryptedUserKeysHelper(
                        user,
                        cache.session.resumedSessionResult.keyPassword
                    );
                    return userKeys;
                },
                emailAddress,
            });

            return mnemonicData;
        };

        const run = async () => {
            await handleSubscribeUser({
                api: silentApi,
                subscriptionData: cache.subscriptionData,
                productParam,
                telemetryContext: getTelemetryContext(cache.session),
                provisioningToken: cache.provisioningToken,
            });

            if (cache.setupData) {
                return cache.setupData;
            }

            const mnemonicData = await getMnemonicData();

            return {
                mnemonicData,
            };
        };

        const [setupData] = await Promise.all([run(), wait(3500)]);

        return {
            ...cache,
            setupData,
        };
    };

    const handleSetupNewUser = async (cache: SignupCacheResult, isRetry = false): Promise<SignupCacheResult> => {
        const [result] = await Promise.all([
            handleSetupUser({
                cache,
                api: silentApi,
                canGenerateMnemonic,
                telemetryContext: getTelemetryContext(model.session),
                isRetry,
            }),
            wait(3500),
        ]);

        const { subscription, userData } = result.cache;
        if (subscription && userData) {
            const planIDs = getPlanIDs(subscription);

            sendSignupSubscriptionTelemetryEvent({
                planIDs,
                flowId: 'single-page-signup',
                currency: subscription.Currency,
                cycle: subscription.Cycle,
                userCreateTime: userData.User.CreateTime,
                invoiceID: subscription.InvoiceID,
                coupon: subscription.CouponCode,
                amount: subscription.Amount,
            });
        }

        void measure(getSignupTelemetryData(model.plansMap, cache.subscriptionData));

        return result.cache;
    };

    const runSetup = async (isRetry: boolean) => {
        const cache = model.cache;
        if (!cache) {
            throw new Error('Missing cache');
        }

        try {
            if (cache.type === 'user') {
                const result = await handleSetupExistingUser(cache);
                if (onboarding.user) {
                    setModelDiff({
                        cache: result,
                        step: Steps.Custom,
                    });
                } else {
                    await handleLoginUser(result);
                }
            }
            if (cache.type === 'signup') {
                const result = await handleSetupNewUser(cache, isRetry);
                trackSignupAccountCreated();
                if (onboarding.signup) {
                    setModelDiff({
                        cache: result,
                        step: Steps.Custom,
                    });
                } else {
                    await handleFinalizeSignup(
                        handleDone({
                            cache: result,
                            appIntent: product ? { app: product } : undefined,
                        })
                    );
                }
            }

            sendSignupAccountCreationTelemetry({
                planIDs: cache.subscriptionData.planIDs,
                flowId: 'single-page-signup',
                productIntent: toApp,
                currency: cache.subscriptionData.currency,
                cycle: cache.subscriptionData.cycle,
                signupType: cache.type === 'signup' ? cache.accountData.signupType : undefined,
                amount: cache.subscriptionData.checkResult.AmountDue,
            });
            metrics.core_single_signup_setup_total.increment({
                status: 'success',
            });
        } catch (error) {
            const apiError = error instanceof SubscriptionSetupError ? error.cause : error;
            observeApiError(apiError, (status) =>
                metrics.core_single_signup_setup_total.increment({
                    status,
                })
            );

            // The account exists by now, so going back to the form would only fail on the taken username.
            // A failed subscription of a provisioned deal stays on this step instead, with a retry.
            // Later steps already set up keys, so running the setup again isn't safe.
            if (error instanceof SubscriptionSetupError) {
                trackSignupFailed(SIGNUP_STEPS.payment, ['api_error']);
                setSetupError(error.message);
                return;
            }

            trackSignupFailed(SIGNUP_STEPS.accountCreation, [getAccountCreationFailureReason(error)]);
            await onStartAuth().catch(noop);
            handleError(error);
            setModelDiff({
                cache: undefined,
                step: Steps.Account,
            });
        }
    };

    const loginModalDefaultUsername = isPorkbun ? '' : tmpLoginEmail;

    return (
        <SignupV2ThemeProvider value={theme}>
            {preload}
            {renderLoginModal && (
                <LoginModal
                    productParam={productParam}
                    paths={paths}
                    onStartAuth={onStartAuth}
                    onSessionExpired={onSessionExpired}
                    {...loginModalProps}
                    defaultUsername={loginModalDefaultUsername}
                    onLogin={async (props) => {
                        await handleSignIn(props);
                        setLoginModal(false);
                        return { state: 'input' };
                    }}
                />
            )}
            {renderSwitchModal && (
                <SwitchModal
                    user={model.session?.resumedSessionResult.User}
                    sessions={activeSessions}
                    {...switchModalProps}
                    onSwitchSession={async (props) => {
                        await handleSwitchSession(props);
                        setSwitchModal(false);
                    }}
                />
            )}
            {renderUnlockModal && (
                <UnlockModal
                    {...unlockModalProps}
                    title={c('pass_signup_2023: Title').jt`More ${BRAND_NAME} services.${br}One easy subscription.`}
                    dark={getHas2025OfferCoupon(signupParameters.coupon) ? false : theme.dark}
                    currentPlan={model.upsell.currentPlan}
                    appName={shortProductAppName}
                    subscriptionData={model.subscriptionData}
                    upsellPlan={model.upsell.plan}
                    unlockPlan={model.upsell.unlockPlan}
                    relativePrice={relativePrice}
                    plansMap={model.plansMap}
                    onUpgrade={() => {
                        unlockModalProps.onClose();
                        step1Ref.current?.scrollIntoPayment();
                    }}
                    onFree={async () => {
                        unlockModalProps.onClose();
                        await handleStartUserOnboarding(getFreeSubscriptionData(model.subscriptionData));
                    }}
                />
            )}
            {renderUpsellModal && (
                <UpsellModal
                    {...upsellModalProps}
                    dark={theme.dark}
                    currentPlan={model.upsell.currentPlan}
                    appName={shortProductAppName}
                    subscriptionData={model.subscriptionData}
                    upsellPlan={model.upsell.plan}
                    freePlan={model.freePlan}
                    unlockPlan={model.upsell.unlockPlan}
                    relativePrice={relativePrice}
                    plansMap={model.plansMap}
                    onUpgrade={() => {
                        upsellModalProps.onClose();
                        step1Ref.current?.scrollIntoPayment();
                    }}
                    onFree={async () => {
                        upsellModalProps.onClose();
                        await handleStartUserOnboarding(getFreeSubscriptionData(model.subscriptionData));
                    }}
                />
            )}
            {renderVisionaryModal && visionaryPlan && (
                <VisionaryUpsellModal
                    {...visionaryModalProps}
                    plan={visionaryPlan}
                    appName={productAppName}
                    onUpgrade={async () => {
                        visionaryModalProps.onClose();
                        step1Ref.current?.scrollIntoPayment();
                    }}
                    onContinue={async () => {
                        visionaryModalProps.onClose();
                        await handleStartUserOnboarding(getFreeSubscriptionData(model.subscriptionData));
                    }}
                />
            )}
            {renderAccessModal && (
                <AccessModal
                    {...accessModalProps}
                    user={model.session?.resumedSessionResult.User}
                    app={product}
                    onSignOut={() => {
                        return handleSignOut(true);
                    }}
                    onContinue={async () => {
                        await handleStartUserOnboarding(getFreeSubscriptionData(model.subscriptionData));
                    }}
                />
            )}
            {renderSubUserModal && (
                <SubUserModal
                    {...subUserModalProps}
                    dark={theme.dark}
                    currentPlan={model.upsell.currentPlan}
                    appName={shortProductAppName}
                    plansMap={model.plansMap}
                    upsellPlan={model.upsell.plan}
                    unlockPlan={model.upsell.unlockPlan}
                    onSignOut={() => {
                        return handleSignOut(true);
                    }}
                    onContinue={async () => {
                        await handleStartUserOnboarding(getFreeSubscriptionData(model.subscriptionData));
                    }}
                />
            )}
            {renderPlanUnavailableModal && (
                <PlanUnavailableModal
                    {...planUnavailableModalProps}
                    user={model.session?.resumedSessionResult.User}
                    app={product}
                    description={
                        refusedNewAccountOnlyPlan
                            ? getNewAccountOnlyPlanText(refusedNewAccountOnlyPlan, model.plansMap)
                            : undefined
                    }
                    onSignOut={() => {
                        return handleSignOut(true);
                    }}
                    onContinue={async () => {
                        await handleStartUserOnboarding(getFreeSubscriptionData(model.subscriptionData));
                    }}
                />
            )}
            {renderVatReverseChargeErrorModal && (
                <VatReverseChargeErrorModal
                    {...vatReverseChargeErrorModalProps}
                    onCancel={() => {
                        const b2bAudience = signupConfiguration.audiences?.find(
                            (audience) => audience.value === Audience.B2B
                        );

                        if (b2bAudience) {
                            const descriptor = b2bAudience.locationDescriptor;
                            const href = typeof descriptor === 'string' ? descriptor : history.createHref(descriptor);

                            // To avoid any potential problems with the state management, we are redirecting user back
                            // to B2B plans selection page by opening the URL directly.
                            window.location.replace(href);
                        }
                    }}
                    disableSpaNavigation
                />
            )}
            {model.step === Steps.Account && (
                <Step1
                    initialSessionsLength={initialSessionsLength}
                    signInPath={signInPath}
                    signupConfiguration={signupConfiguration}
                    activeSessions={activeSessions}
                    signupParameters={signupParameters}
                    step1Ref={step1Ref}
                    isLargeViewport={viewportWidth['>=large']}
                    api={normalApi}
                    measure={measure}
                    onTriggerModals={triggerModals}
                    onOpenSwitch={() => {
                        if (model.loadingDependencies) {
                            return;
                        }
                        setSwitchModal(true);
                    }}
                    onOpenLogin={(options) => {
                        setTmpLoginEmail(options.email);
                        setLoginModal(true);
                        void measure({
                            event: TelemetryAccountSignupEvents.userSignIn,
                            dimensions: { location: options.location },
                        });
                    }}
                    model={model}
                    setModel={setModel}
                    onSignOut={handleSignOut}
                    onChangeCurrency={changeCurrency}
                    onComplete={async (data) => {
                        if (data.type === 'existing') {
                            const { subscriptionData } = data;

                            if (!model.session) {
                                throw new Error('Missing session');
                            }

                            const userCacheResult: UserCacheResult = {
                                type: 'user',
                                subscriptionData,
                                session: model.session,
                                // Might be existing from the token setup
                                setupData: model.cache?.setupData,
                                provisioningToken: model.provisionedDeal?.token,
                            };

                            setModelDiff({
                                subscriptionData: userCacheResult.subscriptionData,
                                cache: userCacheResult,
                                step: Steps.Loading,
                            });

                            metrics.core_single_signup_setup_total.increment({
                                status: 'success',
                            });
                            return;
                        }

                        try {
                            const { accountData, subscriptionData } = data;

                            setSignupAccountRequestPending(true);
                            await onPreSubmit?.();
                            await onStartAuth().catch(noop);

                            const cache: SignupCacheResult = {
                                type: 'signup',
                                appName: APP_NAME,
                                appIntent: undefined,
                                productParam,
                                // Internal app or oauth app or vpn
                                ignoreExplore: toApp !== undefined,
                                accountData,
                                subscriptionData,
                                inviteData: model.inviteData,
                                referralData: model.referralData,
                                provisioningToken: model.provisionedDeal?.token,
                                persistent: isElectronApp,
                                ephemeral,
                                trusted: isElectronApp,
                                clientType,
                                ktActivation: await getKtActivation(),
                            };

                            if (data.type === 'signup-token') {
                                const userCreationCache = await (async () => {
                                    // A previous attempt created the user but failed to set it up, only the setup is retried
                                    if (model.cache?.type === 'signup' && model.cache.userData) {
                                        return model.cache;
                                    }
                                    const tmpCache = {
                                        ...cache,
                                        subscriptionData: getFreeSubscriptionData(subscriptionData),
                                    };
                                    const userCreationResult = await handleCreateUser({
                                        invite: signupParameters.invite,
                                        visitorId: signupParameters.visitorId,
                                        cache: tmpCache,
                                        api: silentApi,
                                        hvMode: SignupHumanVerification.DEFERRED,
                                    });
                                    // Keep the created user, with its password, so a failed setup can be retried
                                    setModelDiff({ cache: userCreationResult.cache });
                                    if (userCreationResult.cache.humanVerificationResult) {
                                        trackSignupHumanVerificationCompleted();
                                    }
                                    return userCreationResult.cache;
                                })();
                                const setupCache = await handleSetupNewUser(userCreationCache);
                                const cacheWithOriginalSubscription = {
                                    ...setupCache,
                                    subscriptionData: cache.subscriptionData,
                                };
                                setModelDiff({
                                    session: {
                                        ...getSessionDataFromSignup(setupCache),
                                        defaultPaymentMethod: PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN,
                                    },
                                    // Set back original subscription data
                                    subscriptionData: cacheWithOriginalSubscription.subscriptionData,
                                    cache: cacheWithOriginalSubscription,
                                    signupTokenMode: true,
                                });
                            } else {
                                // A Bitcoin attempt created the user but failed to set it up, it's set up with this payment instead
                                const isReusingUser = model.cache?.type === 'signup' && !!model.cache.userData;
                                const createdCache =
                                    model.cache?.type === 'signup' && model.cache.userData
                                        ? { ...model.cache, subscriptionData }
                                        : (
                                              await handleCreateUser({
                                                  invite: signupParameters.invite,
                                                  visitorId: signupParameters.visitorId,
                                                  cache,
                                                  api: silentApi,
                                                  hvMode:
                                                      // Forcing email address ownership verification for org provisioning links, Pass, Drive, and Lumo
                                                      model.provisionedDeal ||
                                                      product === APPS.PROTONPASS ||
                                                      product === APPS.PROTONDRIVE ||
                                                      product === APPS.PROTONLUMO
                                                          ? SignupHumanVerification.IMMEDIATE
                                                          : SignupHumanVerification.DEFERRED,
                                              })
                                          ).cache;
                                // A reused user already went through the verification of the first attempt
                                if (!isReusingUser && createdCache.humanVerificationResult) {
                                    trackSignupHumanVerificationCompleted();
                                }
                                setModelDiff({
                                    subscriptionData: createdCache.subscriptionData,
                                    cache: createdCache,
                                    step: Steps.Loading,
                                });
                            }

                            metrics.core_single_signup_setup_total.increment({
                                status: 'success',
                            });
                        } catch (error: any) {
                            observeApiError(error, (status) =>
                                metrics.core_single_signup_setup_total.increment({
                                    status,
                                })
                            );

                            // The user closed the human verification: the account is not created
                            if (error?.cancel) {
                                trackSignupFailed(SIGNUP_STEPS.humanVerification, ['cancelled']);
                            } else {
                                trackSignupFailed(SIGNUP_STEPS.accountCreation, [
                                    getAccountCreationFailureReason(error),
                                ]);
                            }
                            handleError(error);
                            if (error?.config?.url?.endsWith?.('keys/setup')) {
                                captureMessage(`Signup setup failure`);
                            }
                        } finally {
                            setSignupAccountRequestPending(false);
                        }
                    }}
                    mode={signupParameters.mode}
                    signupTrial={signupTrial}
                    telemetryContext={getTelemetryContext(model.session)}
                />
            )}
            {model.step === Steps.Loading && (
                <Layout logo={signupConfiguration.logo} hasDecoration={false}>
                    <Step2
                        logo={signupConfiguration.logo}
                        steps={(() => {
                            const hasPlans = hasPlanIDs(model.subscriptionData.planIDs);
                            const hasPayment = hasPlans && model.subscriptionData.checkResult.AmountDue > 0;
                            const hasSession = !!model.session?.resumedSessionResult.User;

                            const list = [
                                hasPayment && c('pass_signup_2023: Info').t`Verifying your payment`,
                                !hasSession && c('pass_signup_2023: Info').t`Creating your account`,
                                !hasPayment &&
                                    hasSession &&
                                    hasPlans &&
                                    c('pass_signup_2023: Info').t`Updating your account`,
                                canGenerateMnemonic && c('pass_signup_2023: Info').t`Preparing your recovery phrase`,
                            ].filter(isTruthy);
                            if (!list.length) {
                                list.push(c('pass_signup_2023: Info').t`Updating your account`);
                            }
                            return list;
                        })()}
                        product={productAppName}
                        img={setupImg}
                        error={setupError}
                        onSetup={() => runSetup(false)}
                        onRetry={() => {
                            setSetupError(undefined);
                            runSetup(true).catch(noop);
                        }}
                    />
                </Layout>
            )}
            {model.step === Steps.Custom && (
                <CustomStep
                    product={product}
                    signupParameters={signupParameters}
                    audience={audience}
                    measure={measure}
                    fork={fork}
                    model={model}
                    onChangeModel={setModelDiff}
                    productAppName={productAppName}
                    setupImg={setupImg}
                    logo={signupConfiguration.logo}
                    onSetup={async (result) => {
                        if (result.type === 'user') {
                            return handleLoginUser(result);
                        }
                        if (result.type === 'signup') {
                            return handleFinalizeSignup(result.payload);
                        }
                    }}
                />
            )}
        </SignupV2ThemeProvider>
    );
};

export default SingleSignupContainerV2;
