import { SETTINGS_PROTON_SENTINEL_STATE } from '../constants';
import { DARK_WEB_MONITORING_ELIGIBILITY_STATE, type UserSettings } from '../interfaces/UserSettings';

export const isProtonSentinelEligible = (userSettings: UserSettings) => {
    return (
        !!userSettings.HighSecurity.Eligible ||
        userSettings.HighSecurity.Value === SETTINGS_PROTON_SENTINEL_STATE.ENABLED
    );
};

/**
 * Whether the plan includes Dark Web Monitoring. The backend's entitlement, rather than a paid plan: e.g. a user who
 * downgraded can keep the setting on without being eligible any more
 */
export const getIsDarkWebMonitoringEligible = ({ BreachAlerts }: UserSettings) =>
    BreachAlerts.Eligible === DARK_WEB_MONITORING_ELIGIBILITY_STATE.PAID;
