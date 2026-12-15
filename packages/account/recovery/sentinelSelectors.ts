import { createSelector } from '@reduxjs/toolkit';

import { ORGANIZATION_POLICY_ENFORCED, SETTINGS_PROTON_SENTINEL_STATE } from '@proton/shared/lib/constants';
import { isProtonSentinelEligible } from '@proton/shared/lib/helpers/userSettings';

import { selectOrganization } from '../organization';
import { selectUser } from '../user';
import { selectUserSettings } from '../userSettings';

/** Non-private members keep email and phone reset under Sentinel: their password reset needs them */
export const selectLegacySentinel = createSelector(
    [selectUser, selectUserSettings],
    ({ value: user }, { value: userSettings }) => {
        const isSentinelEnabled = userSettings?.HighSecurity?.Value === SETTINGS_PROTON_SENTINEL_STATE.ENABLED;
        const isPrivateUser = !!user?.isPrivate;
        return {
            hasSentinelRecoveryRules: isSentinelEnabled && isPrivateUser,
            loading: !user || !userSettings,
        };
    }
);

export const selectOrganizationSentinel = createSelector([selectOrganization], ({ value: organization }) => {
    const orgSentinelEnforced = organization?.Settings.OrganizationPolicy.Enforced === ORGANIZATION_POLICY_ENFORCED.YES;
    const orgSentinelValue = organization?.Settings.HighSecurity;
    const orgSentinelEnabled = orgSentinelValue === SETTINGS_PROTON_SENTINEL_STATE.ENABLED;
    const value = orgSentinelValue || SETTINGS_PROTON_SENTINEL_STATE.DISABLED;

    return {
        loading: organization === undefined,
        eligible: orgSentinelEnforced || orgSentinelEnabled,
        value,
        checked: value === SETTINGS_PROTON_SENTINEL_STATE.ENABLED,
        enforcedByOrganization: orgSentinelEnforced,
    };
});

export const selectUserSentinel = createSelector(
    [selectUserSettings, selectOrganization],
    ({ value: userSettings }, { value: organization }) => {
        const orgSentinelValue = organization?.Settings.HighSecurity;
        const orgSentinelEnabled = orgSentinelValue === SETTINGS_PROTON_SENTINEL_STATE.ENABLED;

        const userSentinelValue = userSettings?.HighSecurity.Value || SETTINGS_PROTON_SENTINEL_STATE.DISABLED;
        const orgSentinelEnforced = userSettings?.OrganizationPolicy.Enforced === ORGANIZATION_POLICY_ENFORCED.YES;

        const value = orgSentinelEnabled ? orgSentinelValue : userSentinelValue;

        return {
            loading: userSettings === undefined || organization === undefined,
            eligible: Boolean(userSettings && isProtonSentinelEligible(userSettings)),
            value,
            checked: value === SETTINGS_PROTON_SENTINEL_STATE.ENABLED,
            enforcedByOrganization: orgSentinelEnforced && orgSentinelEnabled,
            notificationEmails: userSettings?.HighSecurity?.SummaryEmail,
        };
    }
);
