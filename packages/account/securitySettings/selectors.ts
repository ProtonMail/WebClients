import { createSelector } from '@reduxjs/toolkit';

import { ORGANIZATION_POLICY_ENFORCED } from '@proton/shared/lib/constants';
import { SETTINGS_LOG_AUTH_STATE } from '@proton/shared/lib/interfaces/UserSettings';

import { selectOrganization } from '../organization';
import { selectUserSettings } from '../userSettings';

/**
 * The account monitor setting that applies to the user: their organization's when its log policy is enforced (the
 * user's own setting is then ignored), their own otherwise. Like selectUserSentinel for Sentinel.
 */
export const selectEffectiveLogAuth = createSelector(
    [selectUserSettings, selectOrganization],
    ({ value: userSettings }, { value: organization }) => {
        const isEnforced = userSettings?.OrganizationPolicy?.Enforced === ORGANIZATION_POLICY_ENFORCED.YES;
        const value: SETTINGS_LOG_AUTH_STATE = isEnforced
            ? organization?.Settings.LogAuth || SETTINGS_LOG_AUTH_STATE.DISABLE
            : (userSettings?.LogAuth ?? SETTINGS_LOG_AUTH_STATE.DISABLE);

        return {
            value,
            isEnforced,
            loading: userSettings === undefined || (isEnforced && organization === undefined),
        };
    }
);
