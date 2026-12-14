import type { ReactNode } from 'react';
import { Redirect, Route, Switch, useLocation } from 'react-router-dom';

import { c } from 'ttag';

import SignInRestrictionSection from '@proton/account-security/signInRestriction/SignInRestrictionSection';
import AuthDevicesSettings from '@proton/account-security/sso/AuthDevicesSettings';
import { DashboardCard, DashboardCardContent } from '@proton/atoms/DashboardCard/DashboardCard';
import TwoFactorSection from '@proton/components/containers/account/TwoFactorSection';
import CredentialLeakSection from '@proton/components/containers/credentialLeak/CredentialLeakSection';
import PrivateMainSettingsArea from '@proton/components/containers/layout/PrivateMainSettingsArea';
import PrivateMainSubSettingsArea from '@proton/components/containers/layout/PrivateMainSubSettingsArea';
import SettingsNavGroup from '@proton/components/containers/layout/SettingsNavGroup';
import SettingsNavItem from '@proton/components/containers/layout/SettingsNavItem';
import {
    getIsSubrouteAvailable,
    getIsSubrouteGroupAvailable,
    getSectionPath,
    getSubroutePath,
} from '@proton/components/containers/layout/helper';
import type { SectionConfig, SubrouteConfig } from '@proton/components/containers/layout/interface';
import { SettingsCardMaxWidth, SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import SessionsSection from '@proton/components/containers/sessions/SessionsSection';
import { IcDevices } from '@proton/icons/icons/IcDevices';
import LogsSection from '@proton/organization/logs/LogsSection';
import { SentinelSection } from '@proton/organization/sentinel/SentinelSection';
import type { APP_NAMES } from '@proton/shared/lib/constants';

import type { SecuritySettings } from '../routes';
import { getLegacySecurityRedirect } from './getLegacySecurityRedirect';
import BreachesNavItem from './navItems/BreachesNavItem';
import LogsNavItem from './navItems/LogsNavItem';
import SentinelNavItem from './navItems/SentinelNavItem';
import SessionsNavItem from './navItems/SessionsNavItem';
import SignInRestrictionNavItem from './navItems/SignInRestrictionNavItem';
import TwoFactorNavItem from './navItems/TwoFactorNavItem';

interface Props {
    app: APP_NAMES;
    security: SecuritySettings;
    /** The Data and privacy page, where `/security#third-party` and `#data-collection` links go */
    dataPrivacy: SectionConfig;
    path: string;
}

interface SecuritySubpageProps {
    subroute: SubrouteConfig;
    backTo: string;
    /** The section draws its own card, so the page doesn't add one around it */
    hasOwnCard?: boolean;
    maxWidth?: SettingsCardMaxWidth;
    children: ReactNode;
}

// The frame every subpage shares: title, back button and, unless the section has its own, a card
const SecuritySubpage = ({
    subroute,
    backTo,
    hasOwnCard = false,
    maxWidth = SettingsCardMaxWidth.Narrow,
    children,
}: SecuritySubpageProps) => (
    <PrivateMainSubSettingsArea
        title={subroute.text}
        backTo={backTo}
        backLabel={c('Title').t`Security`}
        variant={subroute.variant}
        maxWidth={maxWidth}
    >
        {hasOwnCard ? (
            children
        ) : (
            <DashboardCard>
                <DashboardCardContent>{children}</DashboardCardContent>
            </DashboardCard>
        )}
    </PrivateMainSubSettingsArea>
);

const SecuritySettingsRouter = ({ app, security, dataPrivacy, path }: Props) => {
    const location = useLocation();
    const securityPath = getSectionPath(path, security);
    const { signInProtection, threatProtection, activity } = security.subrouteGroups;

    // Links with an anchor or a toggle parameter (emails, bookmarks), e.g. /security#breaches or
    // /security?sentinel-unsubscribe=true, open the matching subpage or section
    // With or without a trailing slash, e.g. /security/#breaches
    if (location.pathname.replace(/\/$/, '') === securityPath) {
        const legacyRedirect = getLegacySecurityRedirect({
            hash: location.hash,
            search: location.search,
            path,
            security,
            dataPrivacy,
        });
        if (legacyRedirect) {
            return <Redirect to={{ ...legacyRedirect, search: location.search }} />;
        }
    }

    // Unavailable subpages get no route, so they can't be opened by URL: those URLs redirect to the overview
    return (
        <Switch>
            {getIsSubrouteAvailable(signInProtection.subroutes.signInRestriction) && (
                <Route path={getSubroutePath(securityPath, signInProtection.subroutes.signInRestriction)}>
                    <SecuritySubpage subroute={signInProtection.subroutes.signInRestriction} backTo={securityPath}>
                        <SignInRestrictionSection />
                    </SecuritySubpage>
                </Route>
            )}
            {getIsSubrouteAvailable(signInProtection.subroutes.twoFactor) && (
                <Route path={getSubroutePath(securityPath, signInProtection.subroutes.twoFactor)}>
                    <SecuritySubpage subroute={signInProtection.subroutes.twoFactor} backTo={securityPath} hasOwnCard>
                        {/* Its own page, so each method's heading is an h2 under the page's h1 */}
                        <TwoFactorSection headingLevel={2} />
                    </SecuritySubpage>
                </Route>
            )}
            {getIsSubrouteAvailable(threatProtection.subroutes.sentinel) && (
                <Route path={getSubroutePath(securityPath, threatProtection.subroutes.sentinel)}>
                    <SecuritySubpage subroute={threatProtection.subroutes.sentinel} backTo={securityPath} hasOwnCard>
                        <SentinelSection
                            app={app}
                            accountMonitorPath={
                                getIsSubrouteAvailable(activity.subroutes.logs)
                                    ? getSubroutePath(securityPath, activity.subroutes.logs)
                                    : undefined
                            }
                        />
                    </SecuritySubpage>
                </Route>
            )}
            {getIsSubrouteAvailable(threatProtection.subroutes.breaches) && (
                <Route path={getSubroutePath(securityPath, threatProtection.subroutes.breaches)}>
                    <SecuritySubpage
                        subroute={threatProtection.subroutes.breaches}
                        backTo={securityPath}
                        hasOwnCard
                        maxWidth={SettingsCardMaxWidth.Medium}
                    >
                        <CredentialLeakSection />
                    </SecuritySubpage>
                </Route>
            )}
            {getIsSubrouteAvailable(activity.subroutes.devices) && (
                <Route path={getSubroutePath(securityPath, activity.subroutes.devices)}>
                    <SecuritySubpage subroute={activity.subroutes.devices} backTo={securityPath}>
                        <AuthDevicesSettings />
                    </SecuritySubpage>
                </Route>
            )}
            {getIsSubrouteAvailable(activity.subroutes.sessions) && (
                <Route path={getSubroutePath(securityPath, activity.subroutes.sessions)}>
                    <SecuritySubpage
                        subroute={activity.subroutes.sessions}
                        backTo={securityPath}
                        maxWidth={SettingsCardMaxWidth.Medium}
                        hasOwnCard
                    >
                        <SessionsSection />
                    </SecuritySubpage>
                </Route>
            )}
            {getIsSubrouteAvailable(activity.subroutes.logs) && (
                <Route path={getSubroutePath(securityPath, activity.subroutes.logs)}>
                    <SecuritySubpage
                        subroute={activity.subroutes.logs}
                        backTo={securityPath}
                        maxWidth={SettingsCardMaxWidth.Medium}
                        hasOwnCard
                    >
                        <LogsSection
                            app={app}
                            sentinelPath={
                                getIsSubrouteAvailable(threatProtection.subroutes.sentinel)
                                    ? getSubroutePath(securityPath, threatProtection.subroutes.sentinel)
                                    : undefined
                            }
                        />
                    </SecuritySubpage>
                </Route>
            )}
            <Route exact path={securityPath}>
                <PrivateMainSettingsArea
                    config={{
                        ...security,
                        // PrivateMainSettingsArea pairs each child with a subsection by position:
                        // one per group, which also gives each group an anchor (#sign-in…)
                        subsections: [signInProtection, threatProtection, activity].map((group) => ({
                            id: group.id,
                            invisibleTitle: true,
                            available: getIsSubrouteGroupAvailable(group),
                        })),
                    }}
                    maxWidth={SettingsCardMaxWidth.Medium}
                    variant={SettingsLayoutVariant.Card}
                >
                    <SettingsNavGroup title={signInProtection.title} description={signInProtection.description}>
                        {getIsSubrouteAvailable(signInProtection.subroutes.signInRestriction) && (
                            <SignInRestrictionNavItem
                                to={getSubroutePath(securityPath, signInProtection.subroutes.signInRestriction)}
                                title={signInProtection.subroutes.signInRestriction.text}
                            />
                        )}
                        {getIsSubrouteAvailable(signInProtection.subroutes.twoFactor) && (
                            <TwoFactorNavItem
                                to={getSubroutePath(securityPath, signInProtection.subroutes.twoFactor)}
                                title={signInProtection.subroutes.twoFactor.text}
                            />
                        )}
                    </SettingsNavGroup>
                    <SettingsNavGroup title={threatProtection.title} description={threatProtection.description}>
                        {getIsSubrouteAvailable(threatProtection.subroutes.sentinel) && (
                            <SentinelNavItem
                                to={getSubroutePath(securityPath, threatProtection.subroutes.sentinel)}
                                title={threatProtection.subroutes.sentinel.text}
                            />
                        )}
                        {getIsSubrouteAvailable(threatProtection.subroutes.breaches) && (
                            <BreachesNavItem
                                to={getSubroutePath(securityPath, threatProtection.subroutes.breaches)}
                                title={threatProtection.subroutes.breaches.text}
                            />
                        )}
                    </SettingsNavGroup>
                    <SettingsNavGroup title={activity.title} description={activity.description}>
                        {getIsSubrouteAvailable(activity.subroutes.devices) && (
                            <SettingsNavItem
                                to={getSubroutePath(securityPath, activity.subroutes.devices)}
                                icon={IcDevices}
                                title={activity.subroutes.devices.text}
                            />
                        )}
                        {getIsSubrouteAvailable(activity.subroutes.sessions) && (
                            <SessionsNavItem
                                to={getSubroutePath(securityPath, activity.subroutes.sessions)}
                                title={activity.subroutes.sessions.text}
                            />
                        )}
                        {getIsSubrouteAvailable(activity.subroutes.logs) && (
                            <LogsNavItem
                                to={getSubroutePath(securityPath, activity.subroutes.logs)}
                                title={activity.subroutes.logs.text}
                            />
                        )}
                    </SettingsNavGroup>
                </PrivateMainSettingsArea>
            </Route>
            <Redirect to={{ pathname: securityPath }} />
        </Switch>
    );
};

export default SecuritySettingsRouter;
