import { PLANS } from '@proton/payments/core/constants';
import { APPS, type APP_NAMES, ORGANIZATION_STATE } from '@proton/shared/lib/constants';
import { hasOrganizationSetup, hasOrganizationSetupWithKeys } from '@proton/shared/lib/helpers/organization';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import type { OrgPermissions } from '@proton/shared/lib/interfaces/UserPermission';
import { isOrganizationOneOf } from '@proton/shared/lib/organization/helper';

// The condition under which Account and Console show the Data retention page.
export const getDataRetentionPageAvailability = ({
    app,
    organization,
    permissions,
    isRetentionPoliciesEnabled,
}: {
    app: APP_NAMES;
    organization: OrganizationExtended | undefined;
    permissions: Pick<OrgPermissions, 'account.data_retention.read'>;
    isRetentionPoliciesEnabled: boolean;
}) => {
    const isOrgActive = organization?.State === ORGANIZATION_STATE.ACTIVE;
    const isOrgConfigured = hasOrganizationSetupWithKeys(organization) || hasOrganizationSetup(organization);

    return {
        dataRetention:
            isRetentionPoliciesEnabled &&
            !!permissions['account.data_retention.read'] &&
            app !== APPS.PROTONVPN_SETTINGS &&
            // Retention policies are a B2B feature, so only organizations eligible for it see the page.
            // The plan list is Account's, kept for the migration; it should move to the `data-retention-policy`
            // entitlement, which the backend checks.
            isOrgActive &&
            isOrgConfigured &&
            isOrganizationOneOf(organization, [PLANS.BUNDLE_BIZ_2025, PLANS.VISIONARY, PLANS.BUNDLE_PRO_2024]),
    };
};
