import { type ReactNode, useEffect, useRef } from 'react';

import { c } from 'ttag';

import { useEntitlementCatalog } from '@proton/account/entitlementCatalog/hooks';
import { usePlans } from '@proton/account/plans/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { Loader } from '@proton/atoms/Loader/Loader';
import useLoading from '@proton/hooks/useLoading';
import { useAutomaticCurrency } from '@proton/payments-hooks/client-extensions/useAutomaticCurrency';
import { useMultiSubscriptionContext } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContext';
import { isPaymentsPreloaded, usePayments } from '@proton/payments-hooks/ui/context/paymentsContext';
import { usePreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import { CYCLE, DEFAULT_CYCLE, PLANS } from '@proton/payments/core/constants';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import {
    getCanAccessFamilyPlans,
    getHasConsumerVpnPlan,
    getPlanIDs,
    hasAllProductsB2CPlan,
    hasBundle,
    hasDeprecatedVPN,
    hasDrive,
    hasDrive1TB,
    hasDuo,
    hasFamily,
    hasFreeOrPlus,
    hasMail,
    hasPass,
    hasPassFamily,
    hasVPN2024,
    hasVPNPassBundle,
    hasVisionary,
} from '@proton/payments/core/subscription/helpers';
import type { FullPlansMap, Subscription } from '@proton/payments/core/subscription/interface';
import { canOfferPlanForMissingApp } from '@proton/payments/core/subscription/missing-app-upsell';
import { isPlanOffered } from '@proton/payments/core/subscription/purchase-eligibility';
import {
    getSubscriptionForApp,
    getSubscriptionWithAppProduct,
} from '@proton/payments/core/subscription/subscription-for-app';
import { getTrialInfoForSingleSubscription } from '@proton/payments/core/trials';
import { checkoutTelemetry } from '@proton/payments/telemetry/telemetry';
import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';
import humanSize from '@proton/shared/lib/helpers/humanSize';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { FreePlanDefault } from '@proton/shared/lib/payments/plan/interface';
import { hasPassLifetime } from '@proton/shared/lib/user/helpers';
import { useVariant } from '@proton/unleash/useVariant';
import isTruthy from '@proton/utils/isTruthy';
import noop from '@proton/utils/noop';

import useLoad from '../../../../hooks/useLoad';
import type { Upsell } from '../helpers/dashboard-upsells';
import CurrentPlanInfoWithUpsellSection from './Upsells/CurrentPlanInfoSection';
import DuoBanner from './Upsells/DuoBanner';
import DuoBannerExtendSubscription, { useDuoBannerExtendSubscription } from './Upsells/DuoBannerExtendSubscription';
import ExploreGroupPlansBanner from './Upsells/ExploreGroupPlansBanner';
import FamilyBanner from './Upsells/FamilyBanner';
import FamilyBannerExtendSubscription, {
    useFamilyBannerExtendSubscription,
} from './Upsells/FamilyBannerExtendSubscription';
import FamilyUpgradeBanner from './Upsells/FamilyUpgradeBanner';
import PBSB2BBanner from './Upsells/PBSB2BBanner';
import UnlimitedBannerExtendSubscription, {
    useUnlimitedBannerExtendSubscription,
} from './Upsells/UnlimitedBannerExtendSubscription';
import UnlimitedBannerGradient, { useUnlimitedBannerGradientUpsells } from './Upsells/UnlimitedBannerGradient';
import UnlimitedBannerPlain from './Upsells/UnlimitedBannerPlain';
import VPNB2BBanner from './Upsells/VPNB2BBanner';
import VisionaryExtendSubscription, { useVisionaryExtendSubscription } from './Upsells/VisionaryExtendSubscription';
import VpnPlusExtendSubscription, { useVpnPlusExtendSubscription } from './Upsells/VpnPlusExtendSubscription';
import VpnPlusFromFree, { useVpnPlusFromFreeUpsells } from './Upsells/VpnPlusFromFree';
import DrivePlusExtendSubscription, {
    useDrivePlusExtendSubscription,
} from './Upsells/drive/DrivePlusExtendSubscription';
import DrivePlusFromFreeBanner from './Upsells/drive/DrivePlusFromFreeBanner';
import { useCanSaveByExtendingPlan } from './Upsells/helper';
import MailPlusExtendSubscription, { useMailPlusExtendSubscription } from './Upsells/mail/MailPlusExtendSubscription';
import MailPlusFromFree, { useMailPlusFromFreeUpsells } from './Upsells/mail/MailPlusFromFree';
import MeetAddonBanner from './Upsells/meet/MeetAddonBanner';
import MeetProfessionalFromFree, { useMeetProfessionalFromFreeUpsells } from './Upsells/meet/MeetProfessionalFromFree';
import WorkspaceBanner from './Upsells/meet/WorkspaceBanner';
import PassFamilyBannerExtendSubscription, {
    usePassFamilyBannerExtendSubscription,
} from './Upsells/pass/PassFamilyBannerExtendSubscription';
import PassPlusExtendSubscription, { usePassPlusExtendSubscription } from './Upsells/pass/PassPlusExtendSubscription';
import PassPlusFromFree, { usePassPlusFromFreeUpsells } from './Upsells/pass/PassPlusFromFree';
import VisionaryUpsellCards from './Upsells/visionary/VisionaryUpsellCards';
import { getVisionaryUpsellLayout, getVisionaryUpsellSubscriberPlan } from './Upsells/visionary/helpers';
import useIsVisionaryUpsellEnabled from './Upsells/visionary/useIsVisionaryUpsellEnabled';

export interface UpsellSectionBaseProps {
    app: APP_NAMES;
    subscription?: Subscription;
}
export interface UpsellSectionProps extends UpsellSectionBaseProps {
    user: UserModel;
    plansMap: FullPlansMap;
    freePlan: FreePlanDefault;
    show24MonthPlan: boolean;
}

interface GetUpsellSectionProps {
    app: APP_NAMES;
    user: UserModel;
    plansMap: FullPlansMap;
    freePlan: FreePlanDefault;
}

interface UpsellSection {
    subscription: Subscription | undefined;
    enabled: boolean;
    upsells?: Upsell[];
    element: ReactNode;
}

const getUpsellSectionForApp = (sections: UpsellSection[], appProductSubscription: Subscription | undefined) => {
    const enabledSections = sections.filter((section) => section.enabled);
    const appProductSection =
        appProductSubscription && enabledSections.find((section) => section.subscription === appProductSubscription);
    return appProductSection ?? enabledSections[0];
};

const hasOffers = (hook: UpsellsHook) => hook.upsells.length > 0;

export type UpsellsHook = {
    upsells: Upsell[];
    handleExplorePlans: () => void;
    plansMap: FullPlansMap;
    freePlan: FreePlanDefault;
    user: UserModel;
};

const upsellCycles = [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS];

const useUpsellSection = ({ app, user, plansMap, freePlan }: GetUpsellSectionProps) => {
    const multiSubscriptionContext = useMultiSubscriptionContext();
    const { subscriptions, entitlementCatalog } = multiSubscriptionContext;
    const isOffered = (plan: PLANS) => isPlanOffered(multiSubscriptionContext, { [plan]: 1 }, upsellCycles);
    const showsDuo = isOffered(PLANS.DUO);
    const showsGroupPlans = showsDuo || isOffered(PLANS.FAMILY);
    const isFree = user.isFree;

    const vpnVariant = useVariant('VPNDashboard');

    const showVPNAVariant = vpnVariant.name === 'A';
    const showVPNBVariant = vpnVariant.name === 'B';

    const appSubscription = getSubscriptionForApp(subscriptions, entitlementCatalog, app);
    const appProductSubscription = getSubscriptionWithAppProduct(subscriptions, entitlementCatalog, app);
    const findSubscription = (matches: (subscription: Subscription) => boolean) =>
        appSubscription && matches(appSubscription) ? appSubscription : subscriptions.find(matches);
    const onlySubscription = subscriptions.length === 1 ? subscriptions[0] : undefined;

    const vpnSubscription = findSubscription(
        (subscription) => hasDeprecatedVPN(subscription) || hasVPN2024(subscription)
    );
    const mailSubscription = findSubscription(hasMail);
    const passSubscription = findSubscription(hasPass);
    const passFamilySubscription = findSubscription(hasPassFamily);
    const driveSubscription = findSubscription(hasDrive);
    const drive1TBSubscription = findSubscription(hasDrive1TB);
    const bundleSubscription = findSubscription(hasBundle);
    const duoSubscription = findSubscription(hasDuo);
    const familySubscription = findSubscription(hasFamily);
    const visionarySubscription = findSubscription(hasVisionary);
    const vpnPassBundleSubscription = findSubscription(hasVPNPassBundle);
    // For users on Ex-Family Unlimited trial, show Unlimited 1m + 12m upsell
    const exFamilyTrialSubscription = findSubscription(
        (subscription) => getTrialInfoForSingleSubscription(entitlementCatalog, subscription).isFamilyTrial
    );
    const hasOnlyFreeOrPlusOrAllProductsPlans = subscriptions.every(
        (subscription) => hasFreeOrPlus(subscription) || hasAllProductsB2CPlan(subscription)
    );

    const keepOfferedUpsells = (upsells: Upsell[]) => upsells.filter((upsell) => isOffered(upsell.plan));
    const withOfferedUpsells = <Hook extends UpsellsHook>(hook: Hook): Hook => ({
        ...hook,
        upsells: keepOfferedUpsells(hook.upsells),
    });

    const canUpgradeFromFree = (apps: APP_NAMES[], plan: PLANS) =>
        apps.includes(app) && canOfferPlanForMissingApp({ app, plan, context: multiSubscriptionContext, isFree });

    const hasMailFree = canUpgradeFromFree([APPS.PROTONMAIL, APPS.PROTONCALENDAR], PLANS.MAIL);
    const hasDriveFree = canUpgradeFromFree([APPS.PROTONDRIVE], PLANS.DRIVE);
    const hasPassFree = canUpgradeFromFree([APPS.PROTONPASS], PLANS.PASS) && !user.hasPassLifetime;
    const hasVPNFree = canUpgradeFromFree([APPS.PROTONVPN_SETTINGS], PLANS.VPN2024);
    const hasMeetFree = canUpgradeFromFree([APPS.PROTONMEET], PLANS.MEET);

    // Allow 24-month plan for VPN app and VPN plans. Update the condition based on requirements
    const userCanHave24MonthPlan = app === APPS.PROTONVPN_SETTINGS || subscriptions.some(getHasConsumerVpnPlan);

    const upsellParams = {
        app,
        plansMap,
        freePlan,
        show24MonthPlan: userCanHave24MonthPlan,
        user,
    };

    const mailPlusFromFreeUpsells = withOfferedUpsells(useMailPlusFromFreeUpsells(upsellParams));
    const vpnPlusFromFreeUpsells = withOfferedUpsells(useVpnPlusFromFreeUpsells(upsellParams));
    const meetProfessionalFromFree = useMeetProfessionalFromFreeUpsells(upsellParams);
    const meetProfessionalFromFreeUpsells = {
        ...withOfferedUpsells(meetProfessionalFromFree),
        b2bMonthlyUpsells: keepOfferedUpsells(meetProfessionalFromFree.b2bMonthlyUpsells),
        b2bYearlyUpsells: keepOfferedUpsells(meetProfessionalFromFree.b2bYearlyUpsells),
    };
    const unlimitedBannerGradientUpsells = withOfferedUpsells(useUnlimitedBannerGradientUpsells(upsellParams));
    const vpnPlusExtendSubscriptionUpsells = withOfferedUpsells(
        useVpnPlusExtendSubscription({ ...upsellParams, subscription: vpnSubscription })
    );
    const mailPlusExtendSubscriptionUpsells = withOfferedUpsells(
        useMailPlusExtendSubscription({ ...upsellParams, subscription: mailSubscription })
    );
    const drivePlusExtendSubscriptionUpsells = withOfferedUpsells(
        useDrivePlusExtendSubscription({ ...upsellParams, subscription: driveSubscription, planToUpsell: PLANS.DRIVE })
    );
    const drivePlusOneTBExtendSubscriptionUpsells = withOfferedUpsells(
        useDrivePlusExtendSubscription({
            ...upsellParams,
            subscription: drive1TBSubscription,
            planToUpsell: PLANS.DRIVE_1TB,
        })
    );
    const unlimitedBannerExtendSubscriptionUpsells = withOfferedUpsells(
        useUnlimitedBannerExtendSubscription({ ...upsellParams, subscription: bundleSubscription })
    );
    const duoBannerExtendSubscriptionUpsells = useDuoBannerExtendSubscription({
        ...upsellParams,
        subscription: duoSubscription,
    });
    const familyBannerExtendSubscriptionUpsells = useFamilyBannerExtendSubscription({
        ...upsellParams,
        subscription: familySubscription,
    });
    const passPlusFromFreeUpsells = withOfferedUpsells(usePassPlusFromFreeUpsells(upsellParams));
    const passPlusExtendSubscriptionUpsells = withOfferedUpsells(
        usePassPlusExtendSubscription({ ...upsellParams, subscription: passSubscription })
    );
    const passFamilyBannerExtendSubscriptionUpsells = usePassFamilyBannerExtendSubscription({
        ...upsellParams,
        subscription: passFamilySubscription,
    });
    const visionaryExtendSubscriptionUpsells = useVisionaryExtendSubscription({
        ...upsellParams,
        subscription: visionarySubscription,
    });

    const unlimitedPlanMaxSpace = humanSize({
        bytes: plansMap[PLANS.BUNDLE]?.MaxSpace ?? 536870912000,
        unit: 'GB',
        fraction: 0,
    });

    const canSaveByExtendingBundlePlan = useCanSaveByExtendingPlan(app, bundleSubscription);
    const canSaveByExtendingDrive1TBPlan = useCanSaveByExtendingPlan(app, drive1TBSubscription);
    const canSaveByExtendingDrivePlan = useCanSaveByExtendingPlan(app, driveSubscription);
    const canSaveByExtendingDuoPlan = useCanSaveByExtendingPlan(app, duoSubscription);
    const canSaveByExtendingFamilyPlan = useCanSaveByExtendingPlan(app, familySubscription);
    const canSaveByExtendingMailPlan = useCanSaveByExtendingPlan(app, mailSubscription);
    const canSaveByExtendingPassFamilyPlan = useCanSaveByExtendingPlan(app, passFamilySubscription);
    const canSaveByExtendingPassPlan = useCanSaveByExtendingPlan(app, passSubscription);
    const canSaveByExtendingVisionaryPlan = useCanSaveByExtendingPlan(app, visionarySubscription);

    const showVisionaryUpsell = useIsVisionaryUpsellEnabled({
        app,
        user,
        subscription: onlySubscription,
        visionaryPlan: plansMap[PLANS.VISIONARY],
    });
    const visionarySubscriberPlan = getVisionaryUpsellSubscriberPlan(onlySubscription);
    const visionaryLayout =
        showVisionaryUpsell && visionarySubscriberPlan
            ? getVisionaryUpsellLayout(visionarySubscriberPlan, onlySubscription?.Cycle)
            : undefined;
    const visionaryCardsProps = {
        app,
        user,
        subscription: onlySubscription as Subscription,
        plansMap,
        freePlan,
    };
    const showVisionaryAfterOwnOffer = visionaryLayout === 'ownOfferThenVisionary';
    const visionarySolo = <VisionaryUpsellCards {...visionaryCardsProps} variant="solo" />;

    const upsellSections: UpsellSection[] = [
        // Visionary upsell of the VPN dashboard. When it's off, the sections below are shown as before.
        {
            subscription: onlySubscription,
            enabled: visionaryLayout === 'fullPair',
            element: (
                <>
                    <VisionaryUpsellCards
                        {...visionaryCardsProps}
                        variant="full"
                        companion="unlimited"
                        showSectionHeader
                    />
                    <VPNB2BBanner app={app} />
                </>
            ),
        },
        {
            subscription: onlySubscription,
            enabled: visionaryLayout === 'cycleDealsThenCompactPair',
            upsells: vpnPlusExtendSubscriptionUpsells.upsells,
            element: onlySubscription && (
                <>
                    <VpnPlusExtendSubscription
                        app={app}
                        subscription={onlySubscription}
                        {...vpnPlusExtendSubscriptionUpsells}
                    />
                    <VisionaryUpsellCards {...visionaryCardsProps} variant="compact" companion="unlimited" />
                </>
            ),
        },
        {
            subscription: onlySubscription,
            enabled: visionaryLayout === 'groupOfferPair',
            element: (
                <VisionaryUpsellCards
                    {...visionaryCardsProps}
                    variant="compact"
                    companion={hasDuo(onlySubscription) ? 'family' : 'groupPlans'}
                />
            ),
        },
        {
            subscription: bundleSubscription,
            enabled:
                showVisionaryAfterOwnOffer &&
                canSaveByExtendingBundlePlan &&
                hasOffers(unlimitedBannerExtendSubscriptionUpsells),
            upsells: unlimitedBannerExtendSubscriptionUpsells.upsells,
            element: bundleSubscription && (
                <>
                    <UnlimitedBannerExtendSubscription
                        app={app}
                        subscription={bundleSubscription}
                        showUpsellPanels={true}
                        {...unlimitedBannerExtendSubscriptionUpsells}
                    />
                    {visionarySolo}
                </>
            ),
        },
        {
            subscription: bundleSubscription,
            enabled: showVisionaryAfterOwnOffer && bundleSubscription !== undefined,
            element: bundleSubscription && (
                <>
                    {showsGroupPlans && <ExploreGroupPlansBanner app={app} subscription={bundleSubscription} />}
                    {visionarySolo}
                </>
            ),
        },
        {
            subscription: duoSubscription,
            enabled: showVisionaryAfterOwnOffer && canSaveByExtendingDuoPlan,
            upsells: duoBannerExtendSubscriptionUpsells.upsells,
            element: duoSubscription && (
                <>
                    <DuoBannerExtendSubscription
                        app={app}
                        subscription={duoSubscription}
                        showUpsellPanels={true}
                        {...duoBannerExtendSubscriptionUpsells}
                    />
                    {visionarySolo}
                </>
            ),
        },
        {
            subscription: duoSubscription,
            enabled: showVisionaryAfterOwnOffer && duoSubscription !== undefined,
            element: duoSubscription && (
                <>
                    <FamilyBanner app={app} subscription={duoSubscription} />
                    {visionarySolo}
                </>
            ),
        },
        {
            subscription: familySubscription,
            enabled: showVisionaryAfterOwnOffer && canSaveByExtendingFamilyPlan,
            upsells: familyBannerExtendSubscriptionUpsells.upsells,
            element: familySubscription && (
                <>
                    <FamilyBannerExtendSubscription
                        app={app}
                        subscription={familySubscription}
                        showUpsellPanels={true}
                        {...familyBannerExtendSubscriptionUpsells}
                    />
                    {visionarySolo}
                </>
            ),
        },
        {
            subscription: onlySubscription,
            enabled: showVisionaryAfterOwnOffer,
            element: visionarySolo,
        },
        {
            subscription: appSubscription,
            enabled: hasVPNFree && (showVPNAVariant || (showVPNBVariant && !isFree)),
            upsells: [...vpnPlusFromFreeUpsells.upsells, ...unlimitedBannerGradientUpsells.upsells],
            element: (
                <>
                    <VpnPlusFromFree subscription={appSubscription} {...vpnPlusFromFreeUpsells} />
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={false}
                        showUpsellPanels={false}
                        subscription={appSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                </>
            ),
        },
        {
            subscription: appSubscription,
            enabled: hasVPNFree && showVPNBVariant && isFree,
            upsells: [...vpnPlusFromFreeUpsells.upsells, ...unlimitedBannerGradientUpsells.upsells],
            element: (
                <CurrentPlanInfoWithUpsellSection
                    subscription={appSubscription}
                    app={app}
                    user={user}
                    plansMap={plansMap}
                    freePlan={freePlan}
                    vpnUpsells={vpnPlusFromFreeUpsells.upsells}
                    bundleUpsells={unlimitedBannerGradientUpsells.upsells}
                    handleExplorePlans={vpnPlusFromFreeUpsells.handleExplorePlans}
                    userCanHave24MonthPlan={userCanHave24MonthPlan}
                />
            ),
        },
        {
            subscription: vpnSubscription,
            enabled:
                vpnSubscription?.Cycle === CYCLE.YEARLY && showVPNAVariant && hasOffers(unlimitedBannerGradientUpsells),
            upsells: unlimitedBannerGradientUpsells.upsells,
            element: (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={true}
                        gridSectionHeaderCopy={c('Title').t`Get complete privacy coverage`}
                        subscription={vpnSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        {
            subscription: vpnSubscription,
            enabled:
                vpnSubscription?.Cycle === CYCLE.YEARLY && showVPNBVariant && hasOffers(unlimitedBannerGradientUpsells),
            upsells: unlimitedBannerGradientUpsells.upsells,
            element: (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={false}
                        showDiscoverButton={false}
                        showUpsellHeader={true}
                        subscription={vpnSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        {
            subscription: vpnSubscription,
            enabled:
                vpnSubscription?.Cycle === CYCLE.TWO_YEARS &&
                showVPNAVariant &&
                hasOffers(unlimitedBannerGradientUpsells),
            upsells: unlimitedBannerGradientUpsells.upsells,
            element: (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={false}
                        showDiscoverButton={false}
                        showUpsellHeader={true}
                        subscription={vpnSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        {
            subscription: vpnSubscription,
            enabled:
                vpnSubscription?.Cycle === CYCLE.TWO_YEARS &&
                showVPNBVariant &&
                hasOffers(unlimitedBannerGradientUpsells),
            upsells: unlimitedBannerGradientUpsells.upsells,
            element: vpnSubscription && (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={false}
                        showDiscoverButton={false}
                        showUpsellHeader={true}
                        subscription={vpnSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                    <MeetAddonBanner />
                    {showsDuo && <DuoBanner app={app} subscription={vpnSubscription} />}
                </>
            ),
        },
        {
            subscription: vpnSubscription,
            enabled: vpnSubscription !== undefined && showVPNAVariant && hasOffers(vpnPlusExtendSubscriptionUpsells),
            upsells: vpnPlusExtendSubscriptionUpsells.upsells,
            element: vpnSubscription && (
                <>
                    <VpnPlusExtendSubscription
                        app={app}
                        subscription={vpnSubscription}
                        {...vpnPlusExtendSubscriptionUpsells}
                    />
                    <MeetAddonBanner />
                    <UnlimitedBannerPlain app={app} subscription={vpnSubscription} />
                </>
            ),
        },
        {
            subscription: vpnSubscription,
            enabled: vpnSubscription !== undefined && showVPNBVariant && hasOffers(unlimitedBannerGradientUpsells),
            upsells: unlimitedBannerGradientUpsells.upsells,
            element: (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={false}
                        showDiscoverButton={false}
                        showUpsellHeader={true}
                        subscription={vpnSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        {
            subscription: exFamilyTrialSubscription,
            enabled: exFamilyTrialSubscription !== undefined && hasOffers(unlimitedBannerGradientUpsells),
            upsells: unlimitedBannerGradientUpsells.upsells,
            element: (
                <UnlimitedBannerGradient
                    app={app}
                    showProductCards={true}
                    showUpsellPanels={true}
                    gridSectionHeaderCopy={c('Title').t`Get complete privacy coverage`}
                    subscription={exFamilyTrialSubscription}
                    {...unlimitedBannerGradientUpsells}
                />
            ),
        },
        {
            subscription: appSubscription,
            enabled: hasMailFree,
            upsells: [...mailPlusFromFreeUpsells.upsells, ...unlimitedBannerGradientUpsells.upsells],
            element: (
                <>
                    <MailPlusFromFree subscription={appSubscription} {...mailPlusFromFreeUpsells} />
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={false}
                        showUpsellPanels={false}
                        subscription={appSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                </>
            ),
        },
        {
            subscription: mailSubscription,
            enabled: canSaveByExtendingMailPlan && hasOffers(mailPlusExtendSubscriptionUpsells),
            upsells: mailPlusExtendSubscriptionUpsells.upsells,
            element: mailSubscription && (
                <>
                    <MailPlusExtendSubscription
                        app={app}
                        subscription={mailSubscription}
                        {...mailPlusExtendSubscriptionUpsells}
                    />
                    <MeetAddonBanner />
                    <UnlimitedBannerPlain app={app} subscription={mailSubscription} />
                </>
            ),
        },
        {
            subscription: mailSubscription,
            enabled: mailSubscription !== undefined && hasOffers(unlimitedBannerGradientUpsells),
            upsells: mailPlusExtendSubscriptionUpsells.upsells,
            element: (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={true}
                        gridSectionHeaderCopy={c('Title').t`Get complete privacy coverage`}
                        subscription={mailSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        {
            subscription: appSubscription,
            enabled: hasPassFree,
            upsells: [...passPlusFromFreeUpsells.upsells, ...unlimitedBannerGradientUpsells.upsells],
            element: (
                <>
                    <PassPlusFromFree subscription={appSubscription} {...passPlusFromFreeUpsells} />
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={false}
                        showUpsellPanels={false}
                        subscription={appSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                </>
            ),
        },
        {
            subscription: passSubscription,
            enabled: canSaveByExtendingPassPlan && hasOffers(passPlusExtendSubscriptionUpsells),
            upsells: passPlusExtendSubscriptionUpsells.upsells,
            element: passSubscription && (
                <>
                    <PassPlusExtendSubscription
                        app={app}
                        subscription={passSubscription}
                        {...passPlusExtendSubscriptionUpsells}
                    />
                    <MeetAddonBanner />
                    <UnlimitedBannerPlain app={app} subscription={passSubscription} />
                </>
            ),
        },
        {
            subscription: passSubscription,
            enabled: passSubscription !== undefined && hasOffers(unlimitedBannerGradientUpsells),
            upsells: passPlusExtendSubscriptionUpsells.upsells,
            element: (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={true}
                        gridSectionHeaderCopy={c('Title').t`Get complete privacy coverage`}
                        subscription={passSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        {
            subscription: passFamilySubscription,
            enabled: canSaveByExtendingPassFamilyPlan,
            upsells: passFamilyBannerExtendSubscriptionUpsells.upsells,
            element: passFamilySubscription && (
                <>
                    <PassFamilyBannerExtendSubscription
                        app={app}
                        subscription={passFamilySubscription}
                        showUpsellPanels={true}
                        {...passFamilyBannerExtendSubscriptionUpsells}
                    />
                    <MeetAddonBanner />
                    <FamilyUpgradeBanner app={app} subscription={passFamilySubscription} />
                </>
            ),
        },
        {
            subscription: passFamilySubscription,
            enabled: passFamilySubscription !== undefined,
            upsells: passFamilyBannerExtendSubscriptionUpsells.upsells,
            element: passFamilySubscription && (
                <>
                    <MeetAddonBanner />
                    <FamilyUpgradeBanner app={app} subscription={passFamilySubscription} />
                </>
            ),
        },
        {
            subscription: appSubscription,
            enabled: hasDriveFree,
            upsells: [...unlimitedBannerGradientUpsells.upsells],
            element: (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={true}
                        gridSectionHeaderCopy={c('Title').t`Get complete privacy coverage`}
                        gridSectionSubTitleCopy={c('Plan description')
                            .t`Privacy suite with premium services and ${unlimitedPlanMaxSpace} of encrypted cloud storage, all in one bundle.`}
                        subscription={appSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                    <DrivePlusFromFreeBanner />
                </>
            ),
        },
        {
            subscription: driveSubscription,
            enabled: canSaveByExtendingDrivePlan && hasOffers(drivePlusExtendSubscriptionUpsells),
            upsells: drivePlusExtendSubscriptionUpsells.upsells,
            element: driveSubscription && (
                <>
                    <DrivePlusExtendSubscription
                        app={app}
                        planToUpsell={PLANS.DRIVE}
                        subscription={driveSubscription}
                        {...drivePlusExtendSubscriptionUpsells}
                    />
                    <MeetAddonBanner />
                    <UnlimitedBannerPlain app={app} subscription={driveSubscription} />
                </>
            ),
        },
        {
            subscription: driveSubscription,
            enabled: driveSubscription !== undefined && hasOffers(unlimitedBannerGradientUpsells),
            upsells: drivePlusExtendSubscriptionUpsells.upsells,
            element: (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={true}
                        gridSectionHeaderCopy={c('Title').t`Get complete privacy coverage`}
                        subscription={driveSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        {
            subscription: drive1TBSubscription,
            enabled: canSaveByExtendingDrive1TBPlan && hasOffers(drivePlusOneTBExtendSubscriptionUpsells),
            upsells: drivePlusOneTBExtendSubscriptionUpsells.upsells,
            element: drive1TBSubscription && (
                <>
                    <DrivePlusExtendSubscription
                        app={app}
                        planToUpsell={PLANS.DRIVE_1TB}
                        subscription={drive1TBSubscription}
                        {...drivePlusOneTBExtendSubscriptionUpsells}
                    />
                    <MeetAddonBanner />
                    <UnlimitedBannerPlain app={app} subscription={drive1TBSubscription} />
                </>
            ),
        },
        {
            subscription: drive1TBSubscription,
            enabled: drive1TBSubscription !== undefined && hasOffers(unlimitedBannerGradientUpsells),
            upsells: drivePlusOneTBExtendSubscriptionUpsells.upsells,
            element: (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={true}
                        gridSectionHeaderCopy={c('Title').t`Get complete privacy coverage`}
                        subscription={drive1TBSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        {
            subscription: appSubscription,
            enabled: hasMeetFree,
            upsells: meetProfessionalFromFreeUpsells.upsells,
            element: (
                <>
                    <MeetProfessionalFromFree subscription={appSubscription} {...meetProfessionalFromFreeUpsells} />
                    {isOffered(PLANS.BUNDLE_PRO_2024) && <WorkspaceBanner />}
                </>
            ),
        },
        {
            subscription: appSubscription,
            enabled: !hasMeetFree && hasOnlyFreeOrPlusOrAllProductsPlans && app === APPS.PROTONMEET,
            upsells: meetProfessionalFromFreeUpsells.upsells,
            element: (
                <>
                    <MeetAddonBanner />
                    {isOffered(PLANS.BUNDLE_PRO_2024) && <WorkspaceBanner />}
                </>
            ),
        },
        {
            subscription: bundleSubscription,
            enabled: canSaveByExtendingBundlePlan && hasOffers(unlimitedBannerExtendSubscriptionUpsells),
            upsells: unlimitedBannerExtendSubscriptionUpsells.upsells,
            element: bundleSubscription && (
                <>
                    <UnlimitedBannerExtendSubscription
                        app={app}
                        subscription={bundleSubscription}
                        showUpsellPanels={true}
                        {...unlimitedBannerExtendSubscriptionUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        {
            subscription: bundleSubscription,
            enabled: bundleSubscription !== undefined && getCanAccessFamilyPlans(bundleSubscription),
            element: bundleSubscription && (
                <>
                    <MeetAddonBanner />
                    {showsGroupPlans && <ExploreGroupPlansBanner app={app} subscription={bundleSubscription} />}
                </>
            ),
        },
        {
            subscription: duoSubscription,
            enabled: canSaveByExtendingDuoPlan,
            upsells: duoBannerExtendSubscriptionUpsells.upsells,
            element: duoSubscription && (
                <>
                    <DuoBannerExtendSubscription
                        app={app}
                        subscription={duoSubscription}
                        showUpsellPanels={true}
                        {...duoBannerExtendSubscriptionUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        {
            subscription: duoSubscription,
            enabled: duoSubscription !== undefined && getCanAccessFamilyPlans(duoSubscription),
            element: duoSubscription && (
                <>
                    <MeetAddonBanner />
                    <FamilyBanner app={app} subscription={duoSubscription} />
                </>
            ),
        },
        {
            subscription: familySubscription,
            enabled: canSaveByExtendingFamilyPlan,
            upsells: familyBannerExtendSubscriptionUpsells.upsells,
            element: familySubscription && (
                <>
                    <FamilyBannerExtendSubscription
                        app={app}
                        subscription={familySubscription}
                        showUpsellPanels={true}
                        {...familyBannerExtendSubscriptionUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        {
            subscription: familySubscription,
            enabled:
                showVPNBVariant &&
                familySubscription !== undefined &&
                familySubscription.Cycle !== CYCLE.MONTHLY &&
                app === APPS.PROTONVPN_SETTINGS,
            element: (
                <>
                    <MeetAddonBanner />
                    <VPNB2BBanner app={app} />
                </>
            ),
        },
        {
            subscription: visionarySubscription,
            enabled: canSaveByExtendingVisionaryPlan,
            upsells: visionaryExtendSubscriptionUpsells.upsells,
            element: visionarySubscription && (
                <VisionaryExtendSubscription
                    app={app}
                    subscription={visionarySubscription}
                    showUpsellPanels={true}
                    {...visionaryExtendSubscriptionUpsells}
                />
            ),
        },
        {
            subscription: familySubscription ?? visionarySubscription,
            enabled: app !== APPS.PROTONVPN_SETTINGS && (familySubscription ?? visionarySubscription) !== undefined,
            element: <PBSB2BBanner />,
        },
        {
            subscription: vpnPassBundleSubscription,
            enabled: vpnPassBundleSubscription !== undefined,
            upsells: unlimitedBannerGradientUpsells.upsells,
            element: (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={true}
                        gridSectionHeaderCopy={c('Title').t`Get complete privacy coverage`}
                        subscription={vpnPassBundleSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                    <MeetAddonBanner />
                </>
            ),
        },
        // Upsell for generic free user
        {
            subscription: undefined,
            enabled: isFree && app === APPS.PROTONACCOUNT,
            upsells: unlimitedBannerGradientUpsells.upsells,
            element: (
                <>
                    <UnlimitedBannerGradient
                        app={app}
                        showProductCards={true}
                        showUpsellPanels={true}
                        showDiscoverButton={true}
                        showUpsellHeader={true}
                        subscription={appSubscription}
                        {...unlimitedBannerGradientUpsells}
                    />
                </>
            ),
        },
        // This has to remain the last option as users with plan could also have pass lifetime
        // Moving it above will result in incorrect upsell shown to the user.
        {
            subscription: undefined,
            enabled: hasPassLifetime(user) && hasOffers(unlimitedBannerGradientUpsells),
            upsells: passPlusExtendSubscriptionUpsells.upsells,
            element: (
                <UnlimitedBannerGradient
                    app={app}
                    showProductCards={true}
                    showUpsellPanels={true}
                    gridSectionHeaderCopy={c('Title').t`Get complete privacy coverage`}
                    subscription={appSubscription}
                    {...unlimitedBannerGradientUpsells}
                />
            ),
        },
    ];

    const [loading, withLoading] = useLoading(true);
    const payments = usePayments();

    const upsellSection = getUpsellSectionForApp(upsellSections, appProductSubscription);
    const key = upsellSection?.upsells?.map((upsell) => upsell.plan).join('-') ?? '';
    useEffect(() => {
        if (!isPaymentsPreloaded(payments)) {
            return;
        }

        const promises =
            upsellSection?.upsells?.map((upsell) => upsell.initializeOfferPrice?.(payments)).filter(isTruthy) ?? [];

        withLoading(Promise.all(promises)).catch(noop);
    }, [key, payments.preloaded]);

    return {
        upsellSection: upsellSection?.element,
        loading,
    };
};

interface YourPlanSectionV2Props {
    app: APP_NAMES;
}

/** Expects a `PaymentsContextProvider` above it. */
export const YourPlanUpsellsSectionV2 = ({ app }: YourPlanSectionV2Props) => {
    const [user] = useUser();
    const { APP_NAME } = useConfig();
    const [plansResult, loadingPlans] = usePlans();
    const plans = plansResult?.plans;
    const [subscription, loadingSubscription] = useSubscription();
    const { plansMap, plansMapLoading } = usePreferredPlansMap();
    const [, loadingEntitlementCatalog] = useEntitlementCatalog();
    const freePlan = plansResult?.freePlan || FREE_PLAN;
    const [preferredCurrency, loadingCurrency] = useAutomaticCurrency();
    const currentPlanIDs = getPlanIDs(subscription);
    const payments = usePayments();

    useLoad();

    const { upsellSection, loading: upsellLoading } = useUpsellSection({
        app,
        user,
        freePlan,
        plansMap,
    });

    const loading =
        loadingSubscription ||
        loadingEntitlementCatalog ||
        loadingPlans ||
        plansMapLoading ||
        upsellLoading ||
        loadingCurrency;

    const hasTrackedPageView = useRef(false);

    useEffect(() => {
        if (loading || !subscription || !payments.preloaded || hasTrackedPageView.current) {
            return;
        }
        hasTrackedPageView.current = true;
        checkoutTelemetry.reportInitialization({
            context: 'account-home',
            userCurrency: user?.Currency,
            subscription,
            build: APP_NAME,
            product: app,
            selectedCoupon: subscription.CouponCode,
            selectedCurrency: subscription.Currency || preferredCurrency,
            selectedCycle: subscription.Cycle || DEFAULT_CYCLE,
            selectedPlanIDs: currentPlanIDs,
            selectedStep: null,
            isTrial: false, // user's intention is not creation of trial
            initialBillingAddress: payments.billingAddress,
        });
    }, [loading, subscription, payments.preloaded]);

    if (!subscription || !plans || loading) {
        return <Loader />;
    }

    return upsellSection;
};
