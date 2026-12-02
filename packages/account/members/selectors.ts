import { createSelector } from '@reduxjs/toolkit';

import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { getIsMemberDisabled } from '@proton/shared/lib/keys/memberHelper';
import { getIsDomainActive } from '@proton/shared/lib/organization/helper';

import { selectDomains } from '../domains';
import { selectEntitlementChecksForOrgAndUser } from '../entitlementCatalog/selectors';
import { selectOrganization } from '../organization';
import { selectMembers } from './index';
import { getHasPausedMemberRoleAssignment } from './memberUnprivatization';

export const selectDisabledMembers = createSelector(selectMembers, (membersState) => {
    return membersState.value?.filter(getIsMemberDisabled) || [];
});

export const selectMembersWithPausedRoleAssignment = createSelector(selectMembers, (membersState) => {
    return membersState.value?.filter((member) => getHasPausedMemberRoleAssignment({ member })) || [];
});

/** How the organization's admins can see and add their members' addresses. */
export const selectMemberAddressRules = createSelector(
    [selectOrganization, selectDomains, selectEntitlementChecksForOrgAndUser],
    ({ value: organization }, { value: customDomains }, entitlements) => {
        const hasExternalMemberCapableB2BPlan = entitlements.hasEntitlement(EntitlementName.ExternalManagedMembers);
        const verifiedMailDomains = (customDomains || []).filter(getIsDomainActive);
        const canUseVerifiedCustomDomain = entitlements.hasCustomDomainAddresses && verifiedMailDomains.length > 0;
        const hasMaxAddresses = Boolean(organization?.MaxAddresses ?? 0);

        return {
            hasExternalMemberCapableB2BPlan,
            verifiedMailDomains,
            hasMaxAddresses,
            /** Members get an external email instead of an address on one of the organization's domains */
            useEmail: hasExternalMemberCapableB2BPlan && !canUseVerifiedCustomDomain,
            showAddressesSection: hasMaxAddresses || hasExternalMemberCapableB2BPlan,
            // "Add address" is currently broken for MSP subsidiary orgs, so hide it for them. Everyone else can add
            // one, on a domain or, without one, as an external email (`useEmail`).
            showAddAddress: !organization?.IsSubsidiary,
        };
    }
);
