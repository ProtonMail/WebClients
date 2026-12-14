import { type ReactElement, useEffect, useState } from 'react';

import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { IcInfoCircle } from '@proton/icons/icons/IcInfoCircle';
import { IcPlus } from '@proton/icons/icons/IcPlus';
import { getAllFeatures } from '@proton/payments-hooks/features';
import { getShortPlan } from '@proton/payments-hooks/features/plan';
import { type COUPON_CODES, CYCLE, PLANS } from '@proton/payments/core/constants';
import {
    getAvailableCurrencies,
    getPreferredCurrency,
    isMainCurrency,
    isRegionalCurrency,
} from '@proton/payments/core/currencies';
import type {
    Currency,
    Cycle,
    FreeSubscription,
    PaymentStatus,
    PaymentsApi,
    PlanIDs,
} from '@proton/payments/core/interface';
import { getPlanFeatureLimit } from '@proton/payments/core/plan/feature-limits';
import { switchPlan } from '@proton/payments/core/planIDs';
import { getSimplePriceString } from '@proton/payments/core/price-format';
import { getIpPricePerMonth } from '@proton/payments/core/price-helpers';
import {
    getAutoCoupon,
    getCanAccessFamilyPlans,
    getCanSubscriptionAccessDuoPlan,
    getIsB2BAudienceFromSubscription,
    getMaximumCycleForApp,
    getPlan,
    hasLumoAddon,
    hasMeet,
    hasMeetBusiness,
    hasPass,
    hasPassFamily,
    hasSomeAddonOrPlan,
    hasVisionary,
    isAnyManagedExternally,
    isTrial,
    notHigherThanAvailableOnBackend,
} from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { canSelectB2CLumoPlan, getLumoTierUpgrades } from '@proton/payments/core/subscription/lumo-purchase-rules';
import {
    type MultiSubscriptionContext,
    getSubscriptionWithPlan,
} from '@proton/payments/core/subscription/multi-subscription-context';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import { getSubscriptionChangedByPlan, isPlanOffered } from '@proton/payments/core/subscription/purchase-eligibility';
import { isFreeSubscription as getIsFreeSubscription } from '@proton/payments/core/type-guards';
import type { ProductParam } from '@proton/shared/lib/apps/product';
import { APPS } from '@proton/shared/lib/constants';
import { selectPlanOrAppNameText } from '@proton/shared/lib/i18n/ttag';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { getIsB2BAudienceFromPlan, isPlan } from '@proton/shared/lib/payments/plan/helpers';
import type { FreePlanDefault, Plan, PlansMap } from '@proton/shared/lib/payments/plan/interface';
import { isFree } from '@proton/shared/lib/user/helpers';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';
import isTruthy from '@proton/utils/isTruthy';

import Info from '../../../components/link/Info';
import CalendarLogo from '../../../components/logo/CalendarLogo';
import DriveLogo from '../../../components/logo/DriveLogo';
import MailLogo from '../../../components/logo/MailLogo';
import MeetLogo from '../../../components/logo/MeetLogo';
import PassLogo from '../../../components/logo/PassLogo';
import VpnLogo from '../../../components/logo/VpnLogo';
import WalletLogo from '../../../components/logo/WalletLogo';
import Option from '../../../components/option/Option';
import Price from '../../../components/price/Price';
import SelectTwo from '../../../components/selectTwo/SelectTwo';
import { Tabs } from '../../../components/tabs/Tabs';
import { ONE_DOLLAR_PROMO_DEFAULT_AMOUNT_DUE } from '../../../components/upsell/UpsellModal/helpers/getUpsellModalOneDollarOfferConfig';
import CurrencySelector from '../CurrencySelector';
import CycleSelector, { getRestrictedCycle } from '../CycleSelector';
import { OfferPrice } from '../OfferPrice';
import { getForcedFeatureLimitations } from '../planCustomizer/forced-addon-limits';
import PlanCardFeatures, { PlanCardFeaturesShort } from './PlanCardFeatures';
import PlanSelectionPlanCard, { type HocPrice } from './PlanSelectionPlanCard';
import {
    getSubscribersOnlyLabel,
    getUltraServersFeatureText,
    getUltraServersTooltip,
    getUpgradeWindowPrice,
} from './YourPlanSectionV2/Upsells/visionary/helpers';
import useIsVisionaryUpsellEnabled from './YourPlanSectionV2/Upsells/visionary/useIsVisionaryUpsellEnabled';
import { getAllowedCycles } from './helpers/getAllowedCycles';

import './PlanSelection.scss';

/** Upgrade page Mail Plus monthly experiment, variant B */
export interface UpgradePageMailPlusMonthlyConfig {
    /** False when the link already picks a plan or a billing period */
    recommendMailPlusMonthly: boolean;
    promoCoupon?: COUPON_CODES;
    initialCycle?: Cycle;
}

export interface SelectedProductPlans {
    [Audience.B2C]: PLANS;
    [Audience.B2B]: PLANS;
    [Audience.FAMILY]: PLANS;
}

interface Tab {
    title: string;
    content: ReactElement;
    audience: Audience;
    plans: Plan[];
}

interface Props {
    app: ProductParam;
    currency: Currency;
    hasPlanSelectionComparison?: boolean;
    cycle: Cycle;
    minimumCycle?: Cycle;
    maximumCycle?: Cycle;
    plans: Plan[];
    freePlan: FreePlanDefault;
    loading?: boolean;
    mode: 'signup' | 'settings' | 'modal' | 'upsell-modal';
    onChangePlanIDs: (newPlanIDs: PlanIDs, cycle: Cycle, currency: Currency) => void;
    onChangeCurrency: (newCurrency: Currency) => void;
    onChangeCycle: (newCyle: Cycle) => void;
    audience: Audience;
    onChangeAudience: (newAudience: Audience) => void;
    selectedProductPlans: SelectedProductPlans;
    onChangeSelectedProductPlans: (newPlans: SelectedProductPlans) => void;
    subscription?: Subscription | FreeSubscription;
    organization?: Organization;
    filter?: Audience[];
    paymentStatus: PaymentStatus;
    paymentsApi: PaymentsApi;
    coupon?: string;
    showShortPlan?: boolean;
    multiSubscriptionContext: MultiSubscriptionContext;
    /** Upgrade page experiment, variant B only */
    mailPlusMonthlyExperiment?: UpgradePageMailPlusMonthlyConfig;
}

const getCycleSelectorOptions = () => {
    const oneMonth = { text: c('Billing cycle option').t`1 month`, value: CYCLE.MONTHLY };
    const oneYear = { text: c('Billing cycle option').t`12 months`, value: CYCLE.YEARLY };

    return [oneMonth, oneYear];
};

const PlanRequiresDedicatedServerNote = ({
    plan,
    currency,
    cycle,
}: {
    plan: Plan;
    currency: Currency;
    cycle: Cycle;
}) => {
    const serverPrice = (
        <Price currency={currency} key="server-price">
            {getIpPricePerMonth(cycle)}
        </Price>
    );
    const serverPriceStr = c('Info').jt`(${serverPrice}/month)`;
    const serverPricePerMonth = (
        <span className="text-nowrap" key="server-price-per-month">
            {serverPriceStr}
        </span>
    );

    return (
        <div className="mt-6 flex flex-nowrap color-weak">
            <div className="shrink-0 mr-2">
                <IcInfoCircle />
            </div>
            <div>{c('Info').jt`${plan.Title} requires at least 1 dedicated server ${serverPricePerMonth}`}</div>
        </div>
    );
};

function excludingPlansNotOffered(
    plansMap: PlansMap,
    currency: Currency,
    multiSubscriptionContext: MultiSubscriptionContext
) {
    return (plan: Plan | PLANS) => {
        const planName = typeof plan === 'string' ? plan : plan.Name;
        const planIDs = { [planName]: 1 };
        const cycles = getAllowedCycles({
            subscription: getSubscriptionChangedByPlan(multiSubscriptionContext, planName),
            planIDs,
            currency,
            plansMap,
        });

        return isPlanOffered(multiSubscriptionContext, planIDs, cycles);
    };
}

export type AccessiblePlansHookProps = {
    user: UserModel;
} & Pick<
    Props,
    | 'app'
    | 'selectedProductPlans'
    | 'subscription'
    | 'paymentStatus'
    | 'plans'
    | 'currency'
    | 'audience'
    | 'multiSubscriptionContext'
>;

function getCanChangeToLumoPlus(
    subscription: Subscription | FreeSubscription | undefined,
    multiSubscriptionContext: MultiSubscriptionContext
): boolean {
    if (multiSubscriptionContext.lumoMultiSubscriptions) {
        return canSelectB2CLumoPlan(multiSubscriptionContext);
    }

    return !hasLumoAddon(subscription) && !hasVisionary(subscription);
}

function getTabPlansInEveryCurrency(plans: Plan[], tabPlans: (Plan | null | undefined)[]): Plan[] {
    const tabPlanNames = tabPlans.filter(isTruthy).map((plan) => plan.Name);
    return plans.filter((plan) => tabPlanNames.includes(plan.Name));
}

export function useAccessiblePlans({
    selectedProductPlans,
    subscription,
    app,
    paymentStatus,
    user,
    plans,
    currency,
    audience,
    multiSubscriptionContext,
}: AccessiblePlansHookProps) {
    const isVpnSettingsApp = app === APPS.PROTONVPN_SETTINGS;
    const isPassSettingsApp = app === APPS.PROTONPASS || app === APPS.PROTONAUTHENTICATOR;
    const isDriveSettingsApp = app === APPS.PROTONDRIVE || app === APPS.PROTONDOCS;
    const isWalletSettingsApp = app === APPS.PROTONWALLET;
    const isLumoSettingsApp = app === APPS.PROTONLUMO;
    const isMeetSettingsApp = app === APPS.PROTONMEET;
    const isGenericSettingsApp = app === APPS.PROTONACCOUNT;
    const isNewB2BPlanEnabled = useFlag('NewProtonBusinessBundlePlans');
    const isPassSimpleLoginLifetimeEnabled = useFlag('PassSimpleLoginLifetimeOffer');
    const isLumoPlans2026Enabled = useFlag('LumoPlans2026');
    const showsLumoPlans2026 = isLumoSettingsApp && isLumoPlans2026Enabled;

    const plansMap = getPlansMap(plans, currency, true);

    const showsVisionaryUpsell = useIsVisionaryUpsellEnabled({
        app,
        user,
        subscription,
        visionaryPlan: plansMap[PLANS.VISIONARY],
    });

    const canAccessDuoPlan = getCanSubscriptionAccessDuoPlan(subscription);

    const enabledProductB2CPlanNames = (
        isGenericSettingsApp
            ? []
            : [PLANS.MAIL, PLANS.VPN2024, PLANS.DRIVE, !user.hasPassLifetime && PLANS.PASS, PLANS.LUMO]
    )
        .filter(isTruthy)
        .filter(excludingPlansNotOffered(plansMap, currency, multiSubscriptionContext));

    const enabledProductB2CPlans = enabledProductB2CPlanNames.map((planName) => plansMap[planName]).filter(isTruthy);

    const currentPlan = getPlan(subscription);

    function filterPlans(plans: (Plan | null | undefined)[]): Plan[] {
        return plans.filter(isTruthy).filter(excludingPlansNotOffered(plansMap, currency, multiSubscriptionContext));
    }

    function getProductIndividualPlans(): Plan[] {
        const plusPlan =
            enabledProductB2CPlans.find((plan) => plan.Name === selectedProductPlans[Audience.B2C]) ??
            enabledProductB2CPlans[0] ??
            plansMap[PLANS.MAIL];

        const canChangeToLumoPlus = getCanChangeToLumoPlus(subscription, multiSubscriptionContext);
        const showPlusPlan = plusPlan?.Name !== PLANS.LUMO || canChangeToLumoPlus;

        return filterPlans([
            showPlusPlan ? plusPlan : null,
            plansMap[PLANS.BUNDLE],
            canAccessDuoPlan ? plansMap[PLANS.DUO] : null,
        ]);
    }

    let IndividualPlans: Plan[] = [];

    const walletIndividualPlans = filterPlans([plansMap[PLANS.VISIONARY]]);
    const isWalletIndividualPlans = isWalletSettingsApp && walletIndividualPlans.length !== 0;

    if (isGenericSettingsApp) {
        IndividualPlans = filterPlans([
            plansMap[PLANS.BUNDLE],
            canAccessDuoPlan ? plansMap[PLANS.DUO] : null,
            plansMap[PLANS.FAMILY],
        ]);
    } else if (isWalletIndividualPlans) {
        IndividualPlans = walletIndividualPlans;
    } else if (isMeetSettingsApp) {
        IndividualPlans = filterPlans([hasMeetBusiness(subscription) ? null : plansMap[PLANS.MEET]]);
    } else if (showsLumoPlans2026) {
        IndividualPlans = filterPlans(
            getLumoTierUpgrades(multiSubscriptionContext).map((planName) => plansMap[planName])
        );
    } else {
        IndividualPlans = getProductIndividualPlans();
    }

    const canAccessPassFamilyPlan =
        (isFree(user) && (app === APPS.PROTONPASS || app === APPS.PROTONAUTHENTICATOR)) ||
        hasPass(subscription) ||
        hasPassFamily(subscription);

    let FamilyPlans: Plan[] = [];
    if (getCanAccessFamilyPlans(subscription) && showsLumoPlans2026) {
        FamilyPlans = filterPlans([
            canAccessDuoPlan ? plansMap[PLANS.DUO] : null,
            plansMap[PLANS.FAMILY],
            plansMap[PLANS.VISIONARY],
        ]);
    } else if (getCanAccessFamilyPlans(subscription) && !isMeetSettingsApp && !isGenericSettingsApp) {
        FamilyPlans = filterPlans([
            canAccessDuoPlan && !canAccessPassFamilyPlan ? plansMap[PLANS.DUO] : null,
            canAccessPassFamilyPlan ? plansMap[PLANS.PASS_FAMILY] : null,
            plansMap[PLANS.FAMILY],
            showsVisionaryUpsell ? plansMap[PLANS.VISIONARY] : null,
        ]);
    }

    const vpnB2BPlans = filterPlans([
        plansMap[PLANS.VPN_PRO],
        plansMap[PLANS.VPN_BUSINESS],
        plansMap[PLANS.VPN_PASS_BUNDLE_BUSINESS],
    ]);

    // after the release of vpnpassbiz2025, please remove this check, assuming that this condition will always be true.
    const shouldShowVpnPassBiz2025Plan =
        !!plansMap[PLANS.VPN_PASS_BUNDLE_BUSINESS] && getIsB2BAudienceFromSubscription(subscription);
    const passB2BPlans = filterPlans([
        shouldShowVpnPassBiz2025Plan ? null : plansMap[PLANS.PASS_PRO],
        plansMap[PLANS.PASS_BUSINESS],
        shouldShowVpnPassBiz2025Plan ? plansMap[PLANS.VPN_PASS_BUNDLE_BUSINESS] : null,
        plansMap[PLANS.BUNDLE_PRO_2024],
    ]);

    const driveB2BPlans = filterPlans([
        plansMap[PLANS.DRIVE_BUSINESS],
        plansMap[PLANS.BUNDLE_PRO_2024],
        plansMap[PLANS.BUNDLE_BIZ_2025],
    ]);

    const walletB2BPlans = filterPlans([plansMap[PLANS.BUNDLE_PRO_2024]]);

    const lumoB2BPlans = filterPlans([
        plansMap[PLANS.LUMO_BUSINESS],
        showsLumoPlans2026 ? plansMap[PLANS.BUNDLE_BIZ_2025] : null,
    ]);

    const meetB2BPlans = filterPlans([
        hasMeet(subscription) ? null : plansMap[PLANS.MEET_BUSINESS],
        plansMap[PLANS.BUNDLE_PRO_2024],
        isNewB2BPlanEnabled ? plansMap[PLANS.BUNDLE_BIZ_2025] : null,
    ]);

    // Workspace Standard and Workspace Premium
    const genericB2BPlans = filterPlans([plansMap[PLANS.BUNDLE_PRO_2024], plansMap[PLANS.BUNDLE_BIZ_2025]]);

    /**
     * The VPN B2B plans should be displayed only in the ProtonVPN Settings app (protonvpn.com).
     *
     * The check for length of plans is needed for the case if the VPN B2B plans are not available.
     * Then we should fallback to the usual set of plans. It can happen if backend doesn't return the VPN B2B plans.
     */
    const isVpnB2bPlans = isVpnSettingsApp && vpnB2BPlans.length !== 0;
    const isPassB2bPlans = isPassSettingsApp && passB2BPlans.length !== 0;
    const isDriveB2bPlans = isDriveSettingsApp && driveB2BPlans.length !== 0;
    const isWalletB2BPlans = isWalletSettingsApp && walletB2BPlans.length !== 0;
    const isLumoB2BPlans = isLumoSettingsApp && lumoB2BPlans.length !== 0;
    const isMeetB2BPlans = isMeetSettingsApp && meetB2BPlans.length !== 0;
    const isGenericB2BPlans = isGenericSettingsApp && genericB2BPlans.length !== 0;

    const B2BPlans: Plan[] = (() => {
        // In the realm of multi-subs, if user has any subscription managed exteranlly, we don't display the B2B plans
        // It can cause any sort of problems at the moment: with addons transfering, with subscriptions,
        // with organizations.
        if (isAnyManagedExternally(subscription)) {
            return [];
        }

        if (isVpnB2bPlans) {
            return vpnB2BPlans;
        } else if (isPassB2bPlans) {
            // Lifetime users shouldn't see Pass B2B plans
            if (!user.hasPassLifetime) {
                return passB2BPlans;
            } else {
                return [];
            }
        } else if (isDriveB2bPlans) {
            return driveB2BPlans;
        } else if (isWalletB2BPlans) {
            return walletB2BPlans;
        } else if (isLumoB2BPlans) {
            return lumoB2BPlans;
        } else if (isMeetB2BPlans) {
            return meetB2BPlans;
        } else if (isGenericB2BPlans) {
            return genericB2BPlans;
        }

        const plans = isNewB2BPlanEnabled
            ? [plansMap[PLANS.MAIL_PRO], plansMap[PLANS.BUNDLE_PRO_2024], plansMap[PLANS.BUNDLE_BIZ_2025]]
            : [plansMap[PLANS.MAIL_PRO], plansMap[PLANS.MAIL_BUSINESS], plansMap[PLANS.BUNDLE_PRO_2024]];

        return filterPlans(plans);
    })();

    const hasNoPlanToOffer = IndividualPlans.length === 0 && FamilyPlans.length === 0 && B2BPlans.length === 0;
    if (hasNoPlanToOffer) {
        IndividualPlans = getProductIndividualPlans();
    }

    const isPassLifetimeEligible =
        isPassSimpleLoginLifetimeEnabled &&
        isPassSettingsApp &&
        !user.hasPassLifetime &&
        audience === Audience.B2C &&
        plans.some((plan) => plan.Name === PLANS.PASS_LIFETIME && plan.Currency === currency) &&
        currentPlan?.Name !== PLANS.PASS_FAMILY &&
        !getIsB2BAudienceFromPlan(currentPlan?.Name);

    const getTabCurrencies = (tabPlans: (Plan | null | undefined)[]) => {
        const tabPlansInEveryCurrency = getTabPlansInEveryCurrency(plans, tabPlans);

        return getAvailableCurrencies({
            paymentStatus,
            user,
            multiSubscriptionContext,
            plans: tabPlansInEveryCurrency,
        }).filter((tabCurrency) => tabPlansInEveryCurrency.some((plan) => plan.Currency === tabCurrency));
    };

    const result = {
        enabledProductB2CPlans,
        IndividualPlans,
        FamilyPlans,
        B2BPlans,
        isVpnSettingsApp,
        isPassSettingsApp,
        availableCurrenciesByAudience: {
            [Audience.B2C]: getTabCurrencies([
                ...IndividualPlans,
                isPassLifetimeEligible ? plansMap[PLANS.PASS_LIFETIME] : null,
            ]),
            [Audience.FAMILY]: getTabCurrencies(FamilyPlans),
            [Audience.B2B]: getTabCurrencies(B2BPlans),
        },
        isPassLifetimeEligible,
        showsLumoPlans2026,
        showsVisionaryUpsell,
    };

    return result;
}

export function getCurrencyForNewTab({
    currency,
    tabPlans,
    plans,
    paymentStatus,
    user,
    multiSubscriptionContext,
}: {
    currency: Currency;
    tabPlans: Plan[];
    plans: Plan[];
    paymentStatus: PaymentStatus;
    user: UserModel;
    multiSubscriptionContext: MultiSubscriptionContext;
}): Currency | undefined {
    const tabHasPlansInCurrency = tabPlans.some((plan) => isPlan(plan) && plan.Currency === currency);
    if (tabHasPlansInCurrency || !isRegionalCurrency(currency)) {
        return undefined;
    }

    const [firstTabPlan] = tabPlans;
    return getPreferredCurrency({
        paramCurrency: currency,
        paramPlanName: firstTabPlan?.Name,
        plans: getTabPlansInEveryCurrency(plans, tabPlans),
        paymentStatus,
        user,
        multiSubscriptionContext,
    });
}

export function getMaximumCycle(
    maybeMaximumCycle: CYCLE | undefined,
    audience: Audience,
    app: ProductParam,
    currency: Currency
) {
    let maximumCycle: Cycle | undefined = maybeMaximumCycle;
    if (audience === Audience.B2B) {
        maximumCycle = Math.min(maximumCycle ?? CYCLE.YEARLY, CYCLE.YEARLY);
    }

    maximumCycle = Math.min(maximumCycle ?? CYCLE.TWO_YEARS, getMaximumCycleForApp(app, currency));
    return maximumCycle;
}

const PlanSelection = (props: Props) => {
    const {
        app,
        mode,
        plans,
        freePlan,
        cycle: cycleProp,
        minimumCycle: maybeMinimumCycle,
        maximumCycle: maybeMaximumCycle,
        currency,
        loading,
        subscription,
        organization,
        onChangePlanIDs,
        onChangeCurrency,
        onChangeCycle,
        audience: maybeAudience,
        onChangeAudience,
        selectedProductPlans,
        onChangeSelectedProductPlans,
        filter,
        coupon,
        multiSubscriptionContext,
        showShortPlan,
        paymentStatus,
        mailPlusMonthlyExperiment,
    } = props;

    // strict plans map doens't have plan fallback if currency is missing. If there is no plan for specified currency,
    // then it will be exluded from the plans map. This way we display only plans with the selected currency.
    const plansMap = getPlansMap(plans, currency, false);

    const [user] = useUser();

    const {
        IndividualPlans,
        FamilyPlans,
        B2BPlans,
        enabledProductB2CPlans,
        isVpnSettingsApp,
        isPassSettingsApp,
        availableCurrenciesByAudience,
        isPassLifetimeEligible,
        showsLumoPlans2026,
        showsVisionaryUpsell,
    } = useAccessiblePlans({
        ...props,
        user,
    });

    const isMeetSettingsApp = app === APPS.PROTONMEET;
    const isLumoSettingsApp = app === APPS.PROTONLUMO;

    const isTabShown = (tabAudience: Audience, tabPlans: Plan[]) =>
        tabPlans.length > 0 && availableCurrenciesByAudience[tabAudience].length > 0;

    const audience = (() => {
        // Some apps don't display all plans. This is a problem on for example meet, where it only displays B2B plans.
        // This is problematic for regional currencies since it only uses main currencies. If the audience is wrong (b2c by default)
        // it would display a blank page.
        const availableAudiences = [
            isTabShown(Audience.B2C, IndividualPlans) && Audience.B2C,
            isTabShown(Audience.FAMILY, FamilyPlans) && Audience.FAMILY,
            isTabShown(Audience.B2B, B2BPlans) && Audience.B2B,
        ].filter(isTruthy);
        // Attempt to normalize the audience to what is actually available
        if (availableAudiences.length > 0 && !availableAudiences.includes(maybeAudience)) {
            return availableAudiences[0];
        }
        // Otherwise just accept it
        return maybeAudience;
    })();

    const availableCurrencies = availableCurrenciesByAudience[audience];

    const trial = isTrial(subscription);

    const isFreeSubscription = getIsFreeSubscription(subscription);
    // experimentally re-enable the cycle selector in Pass App even for paid users. Previously it was problematic due to
    // the chargebee migration and inability to do subscription/check for the same plan+cycle as user currently has.
    // After some changes the subscription/check is no longer triggered at the stage of plan selection, but I want to be
    // extra carefull and keep it limited to the pass app only for now. If that's ok then renderCycleSelector can be set
    // to always true.
    const renderCycleSelector = isFreeSubscription || trial || isPassSettingsApp;

    const isNewB2BPlanEnabled = useFlag('NewProtonBusinessBundlePlans');

    const maximumCycle: Cycle | undefined = getMaximumCycle(maybeMaximumCycle, audience, app, currency);

    const cycleSelectorOptions = getCycleSelectorOptions();
    const { cycle: restrictedCycle } = getRestrictedCycle({
        cycle: cycleProp,
        minimumCycle: maybeMinimumCycle,
        maximumCycle,
        options: cycleSelectorOptions,
    });

    const [lifetimeSelected, setLifetimeSelected] = useState(false);
    useEffect(
        function unselectLifetimeTab() {
            if (audience !== Audience.B2C || !isPassLifetimeEligible) {
                setLifetimeSelected(false);
            }
        },
        [audience, isPassLifetimeEligible]
    );

    const isSignupMode = mode === 'signup';
    const features = getAllFeatures({
        plansMap,
        freePlan,
    });

    const b2cRecommendedPlans = [
        hasSomeAddonOrPlan(subscription, [PLANS.BUNDLE, PLANS.VISIONARY, PLANS.FAMILY]) ? undefined : PLANS.BUNDLE,
        PLANS.DUO,
        PLANS.FAMILY,
    ].filter(isTruthy);

    const familyRecommendedPlans = [
        hasSomeAddonOrPlan(subscription, [
            PLANS.FAMILY,
            PLANS.MAIL_PRO,
            PLANS.MAIL_BUSINESS,
            PLANS.BUNDLE_PRO,
            PLANS.BUNDLE_PRO_2024,
            PLANS.BUNDLE_BIZ_2025,
            PLANS.VISIONARY,
        ])
            ? undefined
            : PLANS.DUO,
        PLANS.PASS_FAMILY,
        PLANS.FAMILY,
    ].filter(isTruthy);

    // Only 1 month recommends Mail Plus; other billing periods keep today's recommendation
    const individualRecommendedPlans =
        mailPlusMonthlyExperiment?.recommendMailPlusMonthly && restrictedCycle === CYCLE.MONTHLY
            ? [PLANS.MAIL]
            : b2cRecommendedPlans;

    const b2bRecommendedPlans = [PLANS.BUNDLE_PRO, PLANS.BUNDLE_PRO_2024].concat(
        isNewB2BPlanEnabled ? [PLANS.BUNDLE_BIZ_2025] : []
    );
    const hasRecommended = new Set<Audience>();

    const getRequiresDedicatedServer = (plan: Plan) => {
        return (
            getPlanFeatureLimit(plan, 'MaxIPs') > 0 ||
            (getForcedFeatureLimitations({
                plan: plan.Name as PLANS,
                featureLimitKey: 'MaxIPs',
                subscription,
                plansMap,
            }).forcedMin ?? 0) > 0
        );
    };

    const renderPlanCard = (plan: Plan, audience: Audience, recommendedPlans: PLANS[], plansInAudience: Plan[]) => {
        const subscriptionWithPlan = getSubscriptionWithPlan(multiSubscriptionContext, plan.Name);
        const isCurrentPlan = subscriptionWithPlan !== undefined;
        const isRecommended = !hasRecommended.has(audience) && recommendedPlans.includes(plan.Name as PLANS);
        // Only find one recommended plan, in order of priority
        if (isRecommended) {
            hasRecommended.add(audience);
        }
        const defaultShortPlan = getShortPlan(plan.Name as PLANS, plansMap, {
            freePlan,
            prioritizeMeetFeatures: isMeetSettingsApp,
            prioritizeLumoFeatures: isLumoSettingsApp,
        });

        if (!defaultShortPlan) {
            return null;
        }

        // Visionary offered to the subscribers of the VPN dashboard: always on 12 months, Ultra servers first
        const isVisionaryUpsell = showsVisionaryUpsell && audience === Audience.FAMILY && plan.Name === PLANS.VISIONARY;
        const shortPlan = isVisionaryUpsell
            ? {
                  ...defaultShortPlan,
                  features: [
                      {
                          id: 'ultra-servers',
                          text: getUltraServersFeatureText(),
                          tooltip: getUltraServersTooltip(),
                          included: true,
                      },
                      ...defaultShortPlan.features,
                  ],
              }
            : defaultShortPlan;
        const visionaryPrice = isVisionaryUpsell ? getUpgradeWindowPrice(plan) : undefined;

        // This was added to display Wallet Plus 12 even if users selects 24 months. wallet2024 doesn't have 24 cycle
        // on the backend, so without this hack the frontend attempts to display wallet2024 24 months, doesn't
        // find prices for it and completely hides the card of wallet plan.
        const cycle = isVisionaryUpsell
            ? CYCLE.YEARLY
            : notHigherThanAvailableOnBackend({ [plan.Name]: 1 }, plansMap, restrictedCycle);

        const planTitle = shortPlan.title;

        const action = (() => {
            if (isCurrentPlan && !isTrial(subscriptionWithPlan)) {
                return c('Action').t`Edit subscription`;
            }

            return selectPlanOrAppNameText(planTitle);
        })();

        const actionLabel = getRequiresDedicatedServer(plan) ? (
            <PlanRequiresDedicatedServerNote plan={plan} currency={plan.Currency} cycle={cycle} />
        ) : null;

        const plansList =
            audience === Audience.B2C
                ? enabledProductB2CPlans.map(({ Name, Title }) => {
                      return {
                          planName: Name,
                          label: Title,
                      };
                  })
                : [];
        // Only show the selectable plans dropdown in case the user is free
        const isSelectable =
            !showsLumoPlans2026 &&
            plansList.some(({ planName: otherPlanName }) => otherPlanName === plan.Name) &&
            user.isFree;
        const selectedPlan = plansList.some(
            ({ planName: otherPlanName }) => otherPlanName === selectedProductPlans[audience]
        )
            ? selectedProductPlans[audience]
            : plansList[0]?.planName;

        const hasPlanWithCoupon = plansInAudience.some(
            (plan) => !!getAutoCoupon({ planIDs: { [plan.Name]: 1 }, cycle, currency, coupon })
        );
        const groupId = hasPlanWithCoupon ? `plan-selection-audience-${audience}` : undefined;

        const getPrice: HocPrice = (props) => (
            <OfferPrice
                key={`${plan.Name}-${plan.Currency}-${cycle}-${plan.ID}-${audience}`}
                planToCheck={{
                    planIDs: {
                        [plan.Name]: 1,
                    },
                    cycle,
                    currency: plan.Currency,
                    coupon,
                    groupId,
                }}
                {...props}
            />
        );

        const showsMailPlusPromoPrice =
            !!mailPlusMonthlyExperiment?.promoCoupon &&
            audience === Audience.B2C &&
            plan.Name === PLANS.MAIL &&
            cycle === CYCLE.MONTHLY;

        const getMailPlusPromoPrice: HocPrice = (props) => {
            const promoSuffix = c('Cycle').t`for the first month`;

            // The promo is 1 in every main currency, so only regional currencies wait for the backend price
            if (isMainCurrency(plan.Currency)) {
                return (
                    <Price {...props} currency={plan.Currency} suffix={promoSuffix}>
                        {ONE_DOLLAR_PROMO_DEFAULT_AMOUNT_DUE}
                    </Price>
                );
            }

            return (
                <OfferPrice
                    key={`${plan.Name}-${plan.Currency}-${cycle}-${plan.ID}-${audience}-promo`}
                    planToCheck={{
                        planIDs: {
                            [plan.Name]: 1,
                        },
                        cycle,
                        currency: plan.Currency,
                        coupon: mailPlusMonthlyExperiment?.promoCoupon,
                        groupId: 'upgrade-page-mail-plus-promo',
                    }}
                    {...props}
                    couponAppliedSuffix={promoSuffix}
                />
            );
        };

        const featuresElement =
            mode === 'settings' ||
            mode === 'upsell-modal' ||
            (audience === Audience.B2B && isVpnSettingsApp) ||
            showShortPlan ||
            showsLumoPlans2026 ? (
                <PlanCardFeaturesShort plan={shortPlan} icon />
            ) : (
                <PlanCardFeatures audience={audience} features={features} planName={shortPlan.plan} app={app} />
            );

        return (
            <PlanSelectionPlanCard
                isCurrentPlan={!isSignupMode && isCurrentPlan}
                action={action}
                actionLabel={actionLabel}
                enableActionLabelSpacing={plansInAudience.some(getRequiresDedicatedServer)}
                info={shortPlan.description}
                planName={plan.Name as PLANS}
                planTitle={
                    plansList && isSelectable ? (
                        <SelectTwo
                            value={selectedPlan}
                            onChange={({ value: newPlanName }) => {
                                onChangeSelectedProductPlans({ ...selectedProductPlans, [audience]: newPlanName });
                            }}
                        >
                            {plansList.map(({ planName, label }) => (
                                <Option key={label} value={planName} title={label}>
                                    {label}
                                </Option>
                            ))}
                        </SelectTwo>
                    ) : (
                        planTitle
                    )
                }
                recommended={isRecommended}
                exclusiveLabel={isVisionaryUpsell ? getSubscribersOnlyLabel() : undefined}
                priceHeader={
                    visionaryPrice && visionaryPrice.discountPercent > 0 ? (
                        <div className="flex flex-wrap items-baseline gap-2 mb-1">
                            <del className="color-weak">
                                {getSimplePriceString(visionaryPrice.currency, visionaryPrice.monthlyPrice)}
                            </del>
                            <span className="text-sm text-semibold color-success">
                                −&nbsp;{visionaryPrice.discountPercent}%
                            </span>
                        </div>
                    ) : undefined
                }
                disabled={loading}
                key={plan.ID}
                getPrice={showsMailPlusPromoPrice ? getMailPlusPromoPrice : getPrice}
                features={featuresElement}
                onSelect={(planName) => {
                    onChangePlanIDs(
                        switchPlan({
                            subscription: getSubscriptionChangedByPlan(multiSubscriptionContext, planName),
                            newPlan: planName,
                            organization,
                            plans,
                            multiSubscriptionContext,
                        }),
                        cycle,
                        plan.Currency
                    );
                }}
            />
        );
    };

    const passLifetimePlan = plansMap[PLANS.PASS_LIFETIME];

    const tabs: Tab[] = [
        isTabShown(Audience.B2C, IndividualPlans) && {
            title: c('Tab subscription modal').t`For individuals`,
            content: (
                <>
                    {lifetimeSelected && passLifetimePlan ? (
                        <div
                            className="plan-selection plan-selection--b2c mt-4 plan-selection--one-plan-narrow"
                            style={{ '--plan-selection-number': 3 }}
                            data-testid="lifetime-plan-cycle"
                        >
                            {renderPlanCard(passLifetimePlan, Audience.B2C, [], IndividualPlans)}
                        </div>
                    ) : (
                        <div
                            className={clsx(
                                'plan-selection plan-selection--b2c mt-4',
                                IndividualPlans.length === 1 && 'plan-selection--one-plan'
                            )}
                            style={{ '--plan-selection-number': IndividualPlans.length }}
                            data-testid="b2c-plan"
                        >
                            {IndividualPlans.map((plan) =>
                                renderPlanCard(plan, Audience.B2C, individualRecommendedPlans, IndividualPlans)
                            )}
                        </div>
                    )}
                </>
            ),
            audience: Audience.B2C,
            plans: IndividualPlans,
        },
        isTabShown(Audience.FAMILY, FamilyPlans) && {
            title: c('Tab subscription modal').t`For families`,
            content: (
                <div
                    className={clsx(
                        'plan-selection plan-selection--family mt-4',
                        FamilyPlans.length === 1 && 'plan-selection--one-plan'
                    )}
                    style={{ '--plan-selection-number': FamilyPlans.length }}
                >
                    {FamilyPlans.map((plan) =>
                        renderPlanCard(plan, Audience.FAMILY, familyRecommendedPlans, FamilyPlans)
                    )}
                </div>
            ),
            audience: Audience.FAMILY,
            plans: FamilyPlans,
        },
        isTabShown(Audience.B2B, B2BPlans) && {
            title: c('Tab subscription modal').t`For businesses`,
            content: (
                <div
                    className={clsx(
                        'plan-selection plan-selection--b2b mt-4',
                        B2BPlans.length === 1 && 'plan-selection--one-plan'
                    )}
                    style={{ '--plan-selection-number': B2BPlans.length }}
                    data-testid="b2b-plan"
                >
                    {B2BPlans.map((plan) => renderPlanCard(plan, Audience.B2B, b2bRecommendedPlans, B2BPlans))}
                </div>
            ),
            audience: Audience.B2B,
            plans: B2BPlans,
        },
    ].filter((tab): tab is Tab => {
        if (!tab) {
            return false;
        }
        return filter?.includes(tab.audience) ?? true;
    });

    useEffect(() => {
        if (availableCurrencies.length > 0 && !availableCurrencies.includes(currency)) {
            onChangeCurrency(availableCurrencies[0]);
        }
    }, [availableCurrencies, currency]);

    const currencyItem = (
        <div className="flex flex-row flex-nowrap items-center">
            {isRegionalCurrency(currency) && (
                <Info className="mx-2" title={c('Payments').t`More plans are available in other currencies`} />
            )}
            <div className="w-8">
                <CurrencySelector
                    mode="select-two"
                    currencies={availableCurrencies}
                    currency={currency}
                    onSelect={onChangeCurrency}
                    disabled={loading || availableCurrencies.length <= 1}
                />
            </div>
        </div>
    );

    const cycleSelectorProps = {
        mode: 'buttons' as const,
        cycle: restrictedCycle,
        disabled: loading,
        minimumCycle: maybeMinimumCycle,
        maximumCycle,
        options: cycleSelectorOptions,
    };

    const currencySelectorRow = (
        <div className="flex justify-space-between flex-column md:flex-row">
            <div className="hidden lg:inline-block visibility-hidden">{currencyItem}</div>
            <div className="flex justify-center w-full lg:w-auto">
                {renderCycleSelector && (
                    <CycleSelector
                        {...cycleSelectorProps}
                        lifetimeSelected={lifetimeSelected}
                        onSelect={(cycle) => {
                            if (cycle === 'lifetime') {
                                setLifetimeSelected(true);
                                return;
                            }

                            setLifetimeSelected(false);
                            onChangeCycle(cycle);
                        }}
                        additionalOptions={
                            isPassLifetimeEligible
                                ? [
                                      {
                                          text: c('Billing cycle option').t`Lifetime`,
                                          value: 'lifetime',
                                      },
                                  ]
                                : undefined
                        }
                    />
                )}
            </div>
            <div className="mx-auto lg:mx-0 mt-4 lg:mt-0">{currencyItem}</div>
        </div>
    );

    const logosRow = (
        <div className="my-6 flex justify-center flex-nowrap items-center color-weak gap-1 lg:gap-2">
            <MailLogo variant="glyph-only" />
            <IcPlus alt="+" />
            <CalendarLogo variant="glyph-only" />
            <IcPlus alt="+" />
            <DriveLogo variant="glyph-only" />
            <IcPlus alt="+" />
            <VpnLogo variant="glyph-only" />
            <IcPlus alt="+" />
            <PassLogo variant="glyph-only" />
            <IcPlus alt="+" />
            <MeetLogo variant="glyph-only" />
            <IcPlus alt="+" />
            <WalletLogo variant="glyph-only" />
        </div>
    );

    const tabNumberToAudience = (tabNumber: number): Audience => {
        return tabs[tabNumber].audience ?? Audience.B2C;
    };

    const audienceToTabNumber = (audience: Audience): number => {
        const tabIndex = tabs.findIndex((tab) => tab.audience === audience);
        return tabIndex !== -1 ? tabIndex : 0;
    };

    const audienceTabsProps = {
        value: audienceToTabNumber(audience),
        onChange: (tabNumber: number) => {
            const newAudience = tabNumberToAudience(tabNumber);
            onChangeAudience(newAudience);

            const newCurrency = getCurrencyForNewTab({
                currency,
                tabPlans: tabs[tabNumber].plans,
                plans,
                paymentStatus,
                user,
                multiSubscriptionContext,
            });
            if (newCurrency) {
                onChangeCurrency(newCurrency);
            }
        },
        tabs,
    };

    if (mailPlusMonthlyExperiment) {
        return (
            <div className="mb-6">
                <Tabs
                    {...audienceTabsProps}
                    className="flex flex-wrap items-center gap-4"
                    navContainerClassName="lg-text-nowrap"
                    contentClassName="w-full"
                    gap={
                        <div
                            className="flex flex-wrap items-center justify-end gap-4 ml-auto"
                            data-testid="plan-selection-header-controls"
                        >
                            {renderCycleSelector && (
                                <CycleSelector
                                    {...cycleSelectorProps}
                                    onSelect={(newCycle) => {
                                        // Pass Lifetime is only offered in the Pass dashboard, never in this variant
                                        if (newCycle !== 'lifetime') {
                                            onChangeCycle(newCycle);
                                        }
                                    }}
                                />
                            )}
                            {currencyItem}
                        </div>
                    }
                />
            </div>
        );
    }

    return (
        <>
            <div className="mb-6">
                <Tabs
                    {...audienceTabsProps}
                    fullWidth={true}
                    containerClassName="inline-block"
                    navContainerClassName="text-center lg-text-nowrap"
                    gap={
                        mode === 'settings' ? (
                            <>
                                {logosRow}
                                {currencySelectorRow}
                            </>
                        ) : (
                            <div className="mt-6">{currencySelectorRow}</div>
                        )
                    }
                />
            </div>
        </>
    );
};
export default PlanSelection;
