import type { EntitlementChecksForOrgAndUser } from '@proton/payments/core/entitlements/interface';
import { hasOrganizationSetup, hasOrganizationSetupWithKeys } from '@proton/shared/lib/helpers/organization';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';

// Which activity logs an organization can monitor: Account shows each as a tab of its Activity monitor, and
// Console as a page of Monitoring. Both only show them when the Activity monitor itself is available.
export const getMonitoringAvailability = ({
    organization,
    entitlements,
}: {
    organization: OrganizationExtended | undefined;
    entitlements: Pick<
        EntitlementChecksForOrgAndUser,
        'isB2B' | 'hasVpnActivityMonitor' | 'hasPassActivityMonitor' | 'isPassB2BWithoutActivityMonitor'
    >;
}) => {
    const isOrgConfigured = hasOrganizationSetupWithKeys(organization) || hasOrganizationSetup(organization);

    return {
        accounts: isOrgConfigured || entitlements.isB2B,
        organization: isOrgConfigured,
        vpnGateways: entitlements.hasVpnActivityMonitor && !!organization,
        pass: entitlements.hasPassActivityMonitor && !!organization,
        // Pass B2B organizations without the Pass activity monitor, to which Console shows the Pass log with its
        // upsell, like Account's Pass activity log page.
        passUpsell: isOrgConfigured && entitlements.isPassB2BWithoutActivityMonitor,
    };
};
