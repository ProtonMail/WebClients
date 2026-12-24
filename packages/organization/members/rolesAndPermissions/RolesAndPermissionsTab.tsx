import type { ReactNode } from 'react';

import { c } from 'ttag';

import { useOrganizationKey } from '@proton/account/organizationKey/hooks';
import { canManageOwnerRole, getUserSourcedRoleIds, isOwnerRole } from '@proton/account/organizationRoles/helpers';
import { useAssignableRoleIDs, useOrganizationRoles } from '@proton/account/organizationRoles/hooks';
import { AdminRolesUIState, useAdminRolesUI, useUserPermissions } from '@proton/account/userPermissions/hooks';
import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import type { OrganizationRole, RoleAssignment } from '@proton/shared/lib/interfaces/OrganizationRole';
import { ROLE_SOURCE, ROLE_TYPE } from '@proton/shared/lib/interfaces/OrganizationRole';
import { useFlag } from '@proton/unleash/useFlag';

import type { RoleRow } from './RoleCheckList';
import RoleCheckList from './RoleCheckList';

interface Props {
    selectedRoles: Set<string>;
    onChange: (selectedRoles: Set<string>) => void;
    assignments?: RoleAssignment[];
    isGroupContext?: boolean;
    restrictAssignments?: boolean;
    isEditingSelf?: boolean;
    disabled?: boolean;
    banner?: ReactNode;
}

/** Predefined roles first, then custom roles by name */
const sortRoles = (roles: OrganizationRole[]) => [
    ...roles.filter(({ Type }) => Type !== ROLE_TYPE.CUSTOM),
    ...roles
        .filter(({ Type }) => Type === ROLE_TYPE.CUSTOM)
        .sort((a, b) => a.Name.localeCompare(b.Name, undefined, { sensitivity: 'base' })),
];

const buildRows = ({
    organizationRoles = [],
    assignments = [],
    selectedRoles,
    lockOwnerRow,
    assignableRoleIDs,
    showCustomRoles,
    disabled = false,
    isGroupContext,
    restrictAssignments = false,
}: Pick<Props, 'assignments' | 'selectedRoles' | 'disabled' | 'isGroupContext' | 'restrictAssignments'> & {
    organizationRoles?: OrganizationRole[];
    lockOwnerRow: boolean;
    /** Not checked when missing */
    assignableRoleIDs?: Set<string>;
    showCustomRoles: boolean;
}): RoleRow[] => {
    const groupByRoleId = new Map(
        assignments
            .filter(({ Source }) => !isGroupContext && Source === ROLE_SOURCE.GROUP)
            .map(({ Role, SourceGroupName }) => [Role.OrganizationRoleID, SourceGroupName])
    );
    const directRoleIds = isGroupContext
        ? new Set(assignments.map(({ Role }) => Role.OrganizationRoleID))
        : getUserSourcedRoleIds(assignments);
    const roles = new Map(organizationRoles.map((role) => [role.OrganizationRoleID, role]));
    if (restrictAssignments) {
        // A downgraded plan may no longer list an assigned role in the catalog.
        for (const { Role } of assignments) {
            if (!roles.has(Role.OrganizationRoleID)) {
                roles.set(Role.OrganizationRoleID, Role);
            }
        }
    }

    const assignedRoleIds = new Set(assignments.map(({ Role }) => Role.OrganizationRoleID));
    const isVisible = (role: OrganizationRole) => {
        // Groups can't hold Organization Admin
        if (isGroupContext && isOwnerRole(role)) {
            return false;
        }
        // Assigned ones stay visible, so that they can be removed
        return showCustomRoles || role.Type !== ROLE_TYPE.CUSTOM || assignedRoleIds.has(role.OrganizationRoleID);
    };
    const availableRoles = sortRoles([...roles.values()]).filter(isVisible);
    return availableRoles.map((role) => {
        const { OrganizationRoleID } = role;
        const hasGroupSource = groupByRoleId.has(OrganizationRoleID);
        const isDirect = directRoleIds.has(OrganizationRoleID);
        const isSelected = selectedRoles.has(OrganizationRoleID);

        const isGroupLocked = hasGroupSource && !(isDirect && isSelected);
        // An unsaved removal can be undone without granting a new role.
        const isRoleLocked = isOwnerRole(role) ? lockOwnerRow : restrictAssignments && !isDirect;
        const isAssignLocked = assignableRoleIDs !== undefined && !assignableRoleIDs.has(OrganizationRoleID);
        const groupName = groupByRoleId.get(OrganizationRoleID) ?? null;

        let badge = null;
        let tooltip = null;
        if (isGroupLocked) {
            badge = groupName ? c('user_modal').t`(via ${groupName})` : c('user_modal').t`(via group)`;
            tooltip = c('tooltip').t`Assigned by a group. Remove the user from the group to change this role`;
        } else if (isAssignLocked && !disabled) {
            tooltip = c('tooltip').t`You don't have permission to assign this role`;
        }

        return {
            role,
            isChecked: isGroupLocked || isSelected,
            isDisabled: disabled || isGroupLocked || isRoleLocked || isAssignLocked,
            badge,
            tooltip,
        };
    });
};

const RolesAndPermissionsTab = ({
    selectedRoles,
    onChange,
    assignments,
    isGroupContext = false,
    restrictAssignments = false,
    isEditingSelf = false,
    disabled = false,
    banner,
}: Props) => {
    const [organizationRoles, loadingRoles] = useOrganizationRoles();
    const [userPermissions] = useUserPermissions();
    const [adminRolesUIState] = useAdminRolesUI();
    // TODO: drop the flag checks with CustomAdminRoles
    const isCustomAdminRolesEnabled = useFlag('CustomAdminRoles');
    const checksAssignment = isCustomAdminRolesEnabled && adminRolesUIState === AdminRolesUIState.Enabled;
    const { assignableRoleIDs, isLoading: loadingAssignableRoles } = useAssignableRoleIDs(checksAssignment);
    const [organizationKey] = useOrganizationKey();
    const lockOwnerRow = !canManageOwnerRole({
        currentUserRoles: userPermissions?.Roles,
        isEditingSelf,
        hasOrgKeyAccess: Boolean(organizationKey?.privateKey),
    });
    const rows = buildRows({
        organizationRoles,
        assignments,
        selectedRoles,
        lockOwnerRow,
        assignableRoleIDs,
        showCustomRoles: isCustomAdminRolesEnabled,
        disabled: disabled || (checksAssignment && !assignableRoleIDs),
        isGroupContext,
        restrictAssignments,
    });

    const handleToggle = (roleId: string) => {
        const next = new Set(selectedRoles);
        if (next.has(roleId)) {
            next.delete(roleId);
        } else {
            next.add(roleId);
        }
        onChange(next);
    };

    const getDescription = () => {
        if (restrictAssignments) {
            return isGroupContext
                ? c('group_modal')
                      .t`Existing group roles stay active until removed. Upgrade your plan to assign new roles to groups.`
                : c('user_modal')
                      .t`Existing roles stay active until removed. Your plan allows you to assign only the Organization Admin role.`;
        }
        return isGroupContext
            ? c('group_modal')
                  .t`Add delegated roles to a group to grant its members only the specific permissions they need, keeping full-admin power separate and your environment secure.`
            : c('user_modal')
                  .t`Add delegated roles to a user to grant them only the specific permissions they need, keeping full-admin power separate and your environment secure.`;
    };

    return (
        <div className="flex flex-column gap-4 mt-6">
            <p className="color-weak m-0">{getDescription()}</p>
            {banner && <Banner variant={BannerVariants.INFO}>{banner}</Banner>}
            {loadingRoles || loadingAssignableRoles ? (
                <div className="flex justify-center py-4">
                    <CircleLoader />
                </div>
            ) : (
                <RoleCheckList rows={rows} onToggle={handleToggle} isGroupContext={isGroupContext} />
            )}
        </div>
    );
};

export default RolesAndPermissionsTab;
