import { c } from 'ttag';

import { useUserSettings } from '@proton/account/userSettings/hooks';
import { DashboardCardDivider } from '@proton/atoms/DashboardCard/DashboardCard';
import { SettingsToggleRow } from '@proton/components/containers/account/SettingsToggleRow';
import { SETTINGS_LOG_AUTH_STATE } from '@proton/shared/lib/interfaces/UserSettings';
import noop from '@proton/utils/noop';

import { useLogAuthSetting } from '../logs/useLogAuthSetting';

/**
 * The account monitor's "detailed events" setting (IP addresses and more), offered on the Sentinel page too.
 * Same rules as LogsSection: on is ADVANCED, off goes back to BASIC so logging stays on, and it isn't offered when
 * an organization enforces its log policy or the account monitor is off. Renders its own divider, so the card has none when it's hidden.
 */
const SentinelDetailedLogsToggle = () => {
    const [userSettings] = useUserSettings();
    const { save, loading } = useLogAuthSetting();

    // Not offered while the account monitor is off: turning detailed events on would also turn the monitor on,
    // which the account monitor page asks for explicitly
    if (userSettings.OrganizationPolicy?.Enforced || userSettings.LogAuth === SETTINGS_LOG_AUTH_STATE.DISABLE) {
        return null;
    }

    const isDetailed = userSettings.LogAuth === SETTINGS_LOG_AUTH_STATE.ADVANCED;

    return (
        <>
            <DashboardCardDivider />
            <SettingsToggleRow
                id="sentinel-detailed-logs-toggle"
                label={
                    <>
                        {/* Same label and description as on the account monitor page, where it's the same setting */}
                        <SettingsToggleRow.Label>{c('Log preference')
                            .t`Enable detailed events`}</SettingsToggleRow.Label>
                        <SettingsToggleRow.Description>
                            {c('Log preference')
                                .t`Track IP addresses, locations, internet provider, and suspicious activity`}
                        </SettingsToggleRow.Description>
                    </>
                }
                toggle={
                    <SettingsToggleRow.Toggle
                        checked={isDetailed}
                        loading={loading}
                        onChange={({ target: { checked } }) =>
                            save(checked ? SETTINGS_LOG_AUTH_STATE.ADVANCED : SETTINGS_LOG_AUTH_STATE.BASIC).catch(noop)
                        }
                    />
                }
            />
        </>
    );
};

export default SentinelDetailedLogsToggle;
