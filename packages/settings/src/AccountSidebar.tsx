import type { JSX } from 'react';
import { useLocation } from 'react-router-dom';

import { c } from 'ttag';

import Sidebar from '@proton/components/components/sidebar/Sidebar';
import SidebarBackButton from '@proton/components/components/sidebar/SidebarBackButton';
import SidebarList from '@proton/components/components/sidebar/SidebarList';
import SidebarNav from '@proton/components/components/sidebar/SidebarNav';
import { Tree } from '@proton/components/components/sidebar/nav/Tree';
import AppVersion from '@proton/components/components/version/AppVersion';
import { useAccountSpotlights } from '@proton/components/containers/account/spotlights/AccountSpotlightsProvider';
import { StartUsingPassSpotlight } from '@proton/components/containers/account/spotlights/passB2bOnboardingSpotlights/PassB2bOnboardingSpotlights';
import AppsDropdown from '@proton/components/containers/app/AppsDropdown';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS, MEET_SHORT_APP_NAME, TRANSLATE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { useB2BAdminNavigation } from '@proton/vpn/contexts/navigation';

import { HideMsp } from './HideMsp';
import SidebarAppsList from './SidebarAppsList';
import SidebarNavSkeleton from './SidebarNavSkeleton';
import SidebarListWrapper from './containers/SidebarListWrapper';
import CalendarSettingsSidebar from './containers/calendar/CalendarSettingsSidebar';
import type { Routes } from './routes';
import { sidebarBackButtonSlugs } from './sidebarBackButton';

interface AccountSidebarProps {
    app: APP_NAMES;
    appSlug: string;
    logo: JSX.Element;
    expanded: boolean;
    onToggleExpand: () => void;
    routes: Routes;
}

const getBackToAppTitle = (appName: string) => c('Navigation').t`Back to ${appName}`;

const AccountSidebar = ({ app, appSlug, logo, expanded, onToggleExpand, routes }: AccountSidebarProps) => {
    const adminSidebar = useB2BAdminNavigation();

    const backButtonCopy = {
        [APPS.PROTONMAIL]: c('Navigation').t`Inbox`,
        [APPS.PROTONCALENDAR]: c('Navigation').t`Calendar`,
        [APPS.PROTONDRIVE]: c('Navigation').t`Drive`,
        [APPS.PROTONPASS]: c('Navigation').t`Pass vaults`,
        [APPS.PROTONDOCS]: c('Navigation').t`Documents`,
        [APPS.PROTONWALLET]: c('wallet_signup_2024:Navigation').t`Wallet`,
        [APPS.PROTONMEET]: MEET_SHORT_APP_NAME,
        [APPS.PROTONLUMO]: c('collider_2025: Navigation').t`Conversations`,
        [APPS.PROTONTRANSLATE]: TRANSLATE_SHORT_APP_NAME,
    };
    const backButtonCopyTitle = {
        [APPS.PROTONMAIL]: c('Navigation').t`Back to inbox`,
        [APPS.PROTONCALENDAR]: c('Navigation').t`Back to calendar`,
        [APPS.PROTONDRIVE]: c('Navigation').t`Back to files`,
        [APPS.PROTONPASS]: c('Navigation').t`Back to vaults`,
        [APPS.PROTONDOCS]: c('Navigation').t`Back to documents`,
        [APPS.PROTONWALLET]: c('wallet_signup_2024:Navigation').t`Back to wallet`,
        [APPS.PROTONLUMO]: c('collider_2025: Navigation').t`Back to conversations`,
        [APPS.PROTONMEET]: getBackToAppTitle(MEET_SHORT_APP_NAME),
        [APPS.PROTONTRANSLATE]: getBackToAppTitle(TRANSLATE_SHORT_APP_NAME),
    };

    const backButtonText = backButtonCopy[app as keyof typeof backButtonCopy];
    const backButtonTitle = backButtonCopyTitle[app as keyof typeof backButtonCopyTitle];
    const prefix = appSlug ? `/${appSlug}` : '';

    const {
        passOnboardingSpotlights: { startUsingPassSpotlight },
    } = useAccountSpotlights();

    const handleClick = () => {
        if (app === APPS.PROTONPASS) {
            startUsingPassSpotlight.close();
        }
    };

    const isAdminSidebarEnabled = app === APPS.PROTONVPN_SETTINGS && adminSidebar?.enabled;

    const { pathname } = useLocation();

    const sidebarFooterVariant = app === APPS.PROTONVPN_SETTINGS ? 'minimal' : 'full';
    return (
        <Sidebar
            app={app}
            appsDropdown={<AppsDropdown app={app} />}
            primary={
                sidebarBackButtonSlugs.includes(appSlug) &&
                backButtonTitle &&
                backButtonText && (
                    <HideMsp>
                        <StartUsingPassSpotlight app={app}>
                            <SidebarBackButton
                                to="/"
                                toApp={app}
                                target="_self"
                                title={backButtonTitle}
                                aria-label={backButtonTitle}
                                data-testid={`account:back-to-app`}
                                onClick={handleClick}
                            >
                                {backButtonText}
                            </SidebarBackButton>
                        </StartUsingPassSpotlight>
                    </HideMsp>
                )
            }
            logo={logo}
            expanded={expanded}
            onToggleExpand={onToggleExpand}
            preFooter={app === APPS.PROTONACCOUNT ? <SidebarAppsList /> : undefined}
            version={<AppVersion />}
            wide={isAdminSidebarEnabled}
            data-testid="account:sidebar"
            footerVariant={sidebarFooterVariant}
        >
            {adminSidebar?.loading ? (
                <SidebarNavSkeleton />
            ) : (
                <SidebarNav className="overflow-auto">
                    {isAdminSidebarEnabled ? (
                        <Tree routes={adminSidebar.routes} pathname={pathname} />
                    ) : (
                        <SidebarList>
                            {routes.account.available && <SidebarListWrapper prefix={prefix} {...routes.account} />}
                            {app === APPS.PROTONMAIL && <SidebarListWrapper prefix={prefix} {...routes.mail} />}
                            {app === APPS.PROTONCALENDAR && (
                                <CalendarSettingsSidebar prefix={prefix} {...routes.calendar} />
                            )}
                            {app === APPS.PROTONDRIVE && <SidebarListWrapper prefix={prefix} {...routes.drive} />}
                            {app === APPS.PROTONVPN_SETTINGS && <SidebarListWrapper prefix={prefix} {...routes.vpn} />}
                            {app === APPS.PROTONPASS && <SidebarListWrapper prefix={prefix} {...routes.pass} />}
                            {app === APPS.PROTONDOCS && <SidebarListWrapper prefix={prefix} {...routes.docs} />}
                            {app === APPS.PROTONWALLET && <SidebarListWrapper prefix={prefix} {...routes.wallet} />}
                            {routes.organization.available && (
                                <SidebarListWrapper prefix={prefix} {...routes.organization} />
                            )}
                            {routes.msp.available && <SidebarListWrapper prefix={prefix} {...routes.msp} />}
                        </SidebarList>
                    )}
                </SidebarNav>
            )}
        </Sidebar>
    );
};

export default AccountSidebar;
