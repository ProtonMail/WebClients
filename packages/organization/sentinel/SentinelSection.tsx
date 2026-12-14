import { Link } from 'react-router-dom';

import { c } from 'ttag';

import { DashboardCard, DashboardCardContent, DashboardCardDivider } from '@proton/atoms/DashboardCard/DashboardCard';
import SettingsSection from '@proton/components/containers/account/SettingsSection';
import { type APP_NAMES, PROTON_SENTINEL_NAME } from '@proton/shared/lib/constants';

import SentinelDescription from './SentinelDescription';
import SentinelDetailedLogsToggle from './SentinelDetailedLogsToggle';
import SentinelEmailNotificationsToggle from './SentinelEmailNotificationsToggle';
import SentinelToggle from './SentinelToggle';
import SentinelUpsellBanner from './SentinelUpsellBanner';
import { useSentinel } from './useSentinel';

interface Props {
    app: APP_NAMES;
    variant?: 'user' | 'organization';
    /** Where the account monitor lives, linked from the text below the card. Without it, the name isn't a link */
    accountMonitorPath?: string;
}

/**
 * Proton Sentinel: an illustrated description, then the toggles in a card (with detailed events and email notifications)
 * for a user's own setting, or a plain toggle row for an organization's, and an upsell banner for plans without it.
 * Shown on Security › Proton Sentinel, VPN settings, the account lite app, and the organization's settings and Console.
 */
export const SentinelSection = ({ app, variant = 'user', accountMonitorPath }: Props) => {
    const { state, loadingSentinel, setSentinel, setNotificationEmails, loadingNotifications } = useSentinel(variant);

    const { loading, eligible, checked, enforcedByOrganization } = state;
    const notificationEmails = 'notificationEmails' in state ? state.notificationEmails : undefined;
    // An organization variant can always edit, so only a user's own setting can be enforced from above
    const isInherited = enforcedByOrganization && variant === 'user';

    const sentinelToggle = (
        <SentinelToggle
            checked={checked}
            isInherited={isInherited}
            loading={loadingSentinel || loading}
            onChange={setSentinel}
            // On the organization's pages, the row matches the other settings rows there
            layout={variant === 'organization' ? 'columns' : 'row'}
        />
    );

    const showEmailNotifications = checked && variant === 'user' && !enforcedByOrganization;
    const emailNotificationsToggle = (
        <SentinelEmailNotificationsToggle
            checked={notificationEmails === 1}
            isInherited={enforcedByOrganization}
            loading={loadingNotifications}
            onChange={setNotificationEmails}
        />
    );

    const accountMonitorLink = accountMonitorPath ? (
        <Link key="account-monitor" to={accountMonitorPath}>
            {c('Link').t`Account monitor`}
        </Link>
    ) : (
        c('Link').t`Account monitor`
    );

    // The organization settings and Console keep their sections narrow (SettingsSection): Sentinel matches them there
    const Wrapper = variant === 'organization' ? SettingsSection : 'div';

    return (
        <Wrapper className="flex flex-column gap-6">
            <SentinelDescription variant={variant} />
            {(() => {
                if (!eligible) {
                    return <SentinelUpsellBanner app={app} variant={variant} />;
                }
                // The organization settings and Console have no cards on any page: there, the toggle is a plain row
                // like the sections around it. Detailed events and emails are for a user's own Sentinel anyway
                if (variant === 'organization') {
                    return sentinelToggle;
                }
                return (
                    <div className="flex flex-column gap-2">
                        <DashboardCard>
                            <DashboardCardContent>
                                {sentinelToggle}
                                {checked && variant === 'user' && <SentinelDetailedLogsToggle />}
                                {showEmailNotifications && (
                                    <>
                                        <DashboardCardDivider />
                                        {emailNotificationsToggle}
                                    </>
                                )}
                            </DashboardCardContent>
                        </DashboardCard>
                        {variant === 'user' && (
                            <p className="m-0 color-weak">
                                {checked
                                    ? // translator: full sentence is "Your account activity is visible in the Account monitor."
                                      c('Info').jt`Your account activity is visible in the ${accountMonitorLink}.`
                                    : c('Info')
                                          .t`To start tracking detailed account activity, enable ${PROTON_SENTINEL_NAME}.`}
                            </p>
                        )}
                    </div>
                );
            })()}
        </Wrapper>
    );
};
