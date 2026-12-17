import { useLocation } from 'react-router-dom';

import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import PromotionButton from '@proton/components/components/button/PromotionButton/PromotionButton';
import useSettingsLink from '@proton/components/components/link/useSettingsLink';
import TopNavbarListItem from '@proton/components/components/topnavbar/TopNavbarListItem';
import useUpsellConfig from '@proton/components/components/upsell/config/useUpsellConfig';
import { freeTrialUpgradeClick } from '@proton/components/containers/desktop/openExternalLink';
import { useHasInboxDesktopInAppPayments } from '@proton/components/containers/desktop/useHasInboxDesktopInAppPayments';
import { useRedirectToAccountApp } from '@proton/components/containers/desktop/useRedirectToAccountApp';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { IcUpgrade } from '@proton/icons/icons/IcUpgrade';
import { useSubscriptionForApp } from '@proton/payments-hooks/ui/hooks/useSubscriptionForApp';
import { useTrialInfo } from '@proton/payments-hooks/ui/hooks/useTrialInfo';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { getUpgradePath } from '@proton/payments/core/subscription/upsell';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS, SHARED_UPSELL_PATHS, UPSELL_COMPONENT } from '@proton/shared/lib/constants';
import { isElectronApp } from '@proton/shared/lib/helpers/desktop';
import { getUpsellRefFromApp } from '@proton/shared/lib/helpers/ref';

import TopNavReferralButton from './TopNavReferralButton';

interface Props {
    app?: APP_NAMES;
}

const TopNavbarUpgradeButton = ({ app }: Props) => {
    const [user] = useUser();
    const [userSettings] = useUserSettings();
    const [subscription] = useSubscriptionForApp();
    const { hasAtLeastOneTrial, hasReferralTrial, hasAtLeastOneB2BTrial } = useTrialInfo();
    const location = useLocation();
    const { APP_NAME } = useConfig();
    const goToSettings = useSettingsLink();

    const isUserEligibleForReferral = !!userSettings?.Referral?.Eligible;

    const upgradePathname = getUpgradePath({ user, subscription, app: APP_NAME });

    const { viewportWidth } = useActiveBreakpoint();

    const upsellRef = getUpsellRefFromApp({
        app: APP_NAME,
        feature: SHARED_UPSELL_PATHS.TOP_NAVIGATION_BAR,
        component: UPSELL_COMPONENT.BUTTON,
        fromApp: app,
    });

    // We want to have metrics from where the user has clicked on the upgrade button
    const displayUpgradeButton =
        ((user.isFree && !user.hasPassLifetime) || hasAtLeastOneTrial) &&
        !hasReferralTrial &&
        !hasAtLeastOneB2BTrial &&
        !location.pathname.endsWith(upgradePathname);
    const upgradeText = c('specialoffer: Link').t`Upgrade`;
    const upgradeIcon = upgradeText.length > 20 && viewportWidth['>=large'] ? undefined : IcUpgrade;
    const upsellConfig = useUpsellConfig({
        upsellRef,
        step: SUBSCRIPTION_STEPS.PLAN_SELECTION,
    });
    const redirectToAccountApp = useRedirectToAccountApp();
    const hasInboxDesktopInAppPayments = useHasInboxDesktopInAppPayments();

    if (displayUpgradeButton) {
        return (
            <TopNavbarListItem noCollapse>
                <PromotionButton
                    as={ButtonLike}
                    onClick={() => {
                        if (isElectronApp && !hasInboxDesktopInAppPayments) {
                            if (upsellRef) {
                                freeTrialUpgradeClick(upsellRef, app ?? APP_NAME);
                            } else {
                                redirectToAccountApp();
                            }
                        } else if (upsellConfig.onUpgrade) {
                            void upsellConfig.onUpgrade();
                        } else {
                            goToSettings(upsellConfig.upgradePath);
                        }
                    }}
                    iconComponent={upgradeIcon}
                    size={
                        upgradeText.length > 14 && APP_NAME === APPS.PROTONCALENDAR && !viewportWidth['<=medium']
                            ? 'small'
                            : 'medium'
                    }
                    title={c('specialoffer: Link').t`Go to subscription plans`}
                    data-testid="cta:upgrade-plan"
                    responsive
                >
                    {upgradeText}
                </PromotionButton>
            </TopNavbarListItem>
        );
    }

    if (isUserEligibleForReferral) {
        return (
            <TopNavbarListItem noCollapse>
                <TopNavReferralButton />
            </TopNavbarListItem>
        );
    }

    return null;
};

export default TopNavbarUpgradeButton;
