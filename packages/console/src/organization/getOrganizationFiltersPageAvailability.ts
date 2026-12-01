import type { EntitlementChecksForOrgAndUser } from '@proton/payments/core/entitlements/interface';
import { APPS, type APP_NAMES, ORGANIZATION_STATE } from '@proton/shared/lib/constants';
import { hasOrganizationSetup, hasOrganizationSetupWithKeys } from '@proton/shared/lib/helpers/organization';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import type { OrgPermissions } from '@proton/shared/lib/interfaces/UserPermission';
import { isOrganizationPassFamily } from '@proton/shared/lib/organization/helper';

// The condition under which Account and Console show the Organization filters page.
export const getOrganizationFiltersPageAvailability = ({
    app,
    organization,
    entitlements,
    permissions,
}: {
    app: APP_NAMES;
    organization: OrganizationExtended | undefined;
    entitlements: Pick<EntitlementChecksForOrgAndUser, 'hasExternalManagedMembers' | 'isPassB2BWithoutMail'>;
    permissions: Pick<OrgPermissions, 'account.organization_filter.read'>;
}) => {
    const isOrgActive = organization?.State === ORGANIZATION_STATE.ACTIVE;
    const isOrgConfigured = hasOrganizationSetupWithKeys(organization) || hasOrganizationSetup(organization);
    // MSP subsidiaries don't own their subscription, so they count as external-member organizations.
    const hasExternalMemberCapableB2BPlan = entitlements.hasExternalManagedMembers || !!organization?.IsSubsidiary;

    return {
        organizationFilters:
            !!permissions['account.organization_filter.read'] &&
            app !== APPS.PROTONVPN_SETTINGS &&
            !hasExternalMemberCapableB2BPlan &&
            // Account's plan-name check, kept for the migration.
            !isOrganizationPassFamily(organization) &&
            !entitlements.isPassB2BWithoutMail &&
            isOrgActive &&
            isOrgConfigured,
    };
};
