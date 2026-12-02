import { createSelector } from '@reduxjs/toolkit';

import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { getHasVpnB2BPlan, hasVPNPassProfessional, hasVisionary } from '@proton/payments/core/subscription/helpers';
import { getIsMemberDisabled } from '@proton/shared/lib/keys/memberHelper';
import { getIsDomainActive, getOrganizationDenomination } from '@proton/shared/lib/organization/helper';
import { getPlanName } from '@proton/shared/lib/payments/subscription/helpers/plan-info';

import { selectAllSubscriptions } from '../allSubscriptions';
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

/** What the organization's plan lets admins configure for their members. */
export const selectMemberCapabilities = createSelector(
    [selectOrganization, selectAllSubscriptions, selectEntitlementChecksForOrgAndUser],
    ({ value: organization }, { value: subscriptions }, entitlements) => {
        const hasExternalMemberCapableB2BPlan = entitlements.hasEntitlement(EntitlementName.ExternalManagedMembers);
        const maxInvitations = entitlements.quantityTotal(EntitlementName.MaxInvitations);

        return {
            hasExternalMemberCapableB2BPlan,
            isFamilyGroup: getOrganizationDenomination(organization) === 'familyGroup',
            // Storage can be distributed to members whenever the plan comes with storage (max-space entitlement).
            // Escape hatch: if more space is assigned to members than the organization has (e.g. after a downgrade
            // from a plan with storage to one without), admins must still be able to see and reduce it.
            planSupportsMemberStorage:
                entitlements.hasEntitlement(EntitlementName.MaxSpace) ||
                (organization?.AssignedSpace ?? 0) > (organization?.MaxSpace ?? 0),
            // VPN + Pass B2B bundle needs to disable VPN to be able to downgrade to Pass Professional
            allowVpnAccessConfiguration:
                !hasExternalMemberCapableB2BPlan || !!subscriptions?.some(hasVPNPassProfessional),
            allowPrivateMemberConfiguration: !hasExternalMemberCapableB2BPlan,
            // Visionary gives every member Lumo, so there are no seats to assign
            lumoIncludedForEveryMember: !!subscriptions?.some(hasVisionary),
            // A plan that includes the writing assistant itself (e.g. bundlebiz2025) gives it with every user license,
            // unlike plans that sell it as an add-on
            aiIncludedForEveryMember: !!subscriptions?.some((subscription) => {
                const planName = getPlanName(subscription);
                return !!planName && entitlements.withSelection(planName).hasEntitlement(EntitlementName.MaxScribe);
            }),
            // VPN business plans turn VPN on for every new member
            vpnForEveryNewMember: !!subscriptions?.some(getHasVpnB2BPlan),
            // Duo, Family, Pass Family and Visionary can invite existing Proton users, up to this many in 6 months
            maxInvitations,
            canInviteProtonUsers: maxInvitations > 0,
            // Accounts without a Proton Mail address can only accept an invitation to such an organization
            canInviteExternalAccounts: entitlements.hasEntitlement(EntitlementName.ExternalInvitedMembers),
        };
    }
);

/** How the organization's admins can see and add their members' addresses. */
export const selectMemberAddressRules = createSelector(
    [selectOrganization, selectDomains, selectEntitlementChecksForOrgAndUser, selectMemberCapabilities],
    ({ value: organization }, { value: customDomains }, entitlements, { hasExternalMemberCapableB2BPlan }) => {
        const verifiedMailDomains = (customDomains || []).filter(getIsDomainActive);
        const canUseVerifiedCustomDomain = entitlements.hasCustomDomainAddresses && verifiedMailDomains.length > 0;
        const hasMaxAddresses = Boolean(organization?.MaxAddresses ?? 0);

        return {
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
