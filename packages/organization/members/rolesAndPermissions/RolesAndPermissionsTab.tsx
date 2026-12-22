import type { ReactNode } from 'react';

import { c } from 'ttag';

import { useOrganizationKey } from '@proton/account/organizationKey/hooks';
import { canManageOwnerRole, getUserSourcedRoleIds, isOwnerRole } from '@proton/account/organizationRoles/helpers';
import { useOrganizationRoles } from '@proton/account/organizationRoles/hooks';
import { useUserPermissions } from '@proton/account/userPermissions/hooks';
import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import type { OrganizationRole, RoleAssignment } from '@proton/shared/lib/interfaces/OrganizationRole';
import { ROLE_SOURCE } from '@proton/shared/lib/interfaces/OrganizationRole';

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

const buildRows = ({
    organizationRoles = [],
    assignments = [],
    selectedRoles,
    lockOwnerRow,
    disabled = false,
    isGroupContext,
    restrictAssignments = false,
}: Pick<Props, 'assignments' | 'selectedRoles' | 'disabled' | 'isGroupContext' | 'restrictAssignments'> & {
    organizationRoles?: OrganizationRole[];
    lockOwnerRow: boolean;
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

    const availableRoles = [...roles.values()].filter((role) => !isGroupContext || !isOwnerRole(role));
    return availableRoles.map(({ OrganizationRoleID, Name, Type, Description }) => {
        const hasGroupSource = groupByRoleId.has(OrganizationRoleID);
        const isDirect = directRoleIds.has(OrganizationRoleID);
        const isSelected = selectedRoles.has(OrganizationRoleID);

        const isGroupLocked = hasGroupSource && !(isDirect && isSelected);
        const isOwner = isOwnerRole({ Name, Type });
        // An unsaved removal can be undone without granting a new role.
        const isRoleLocked = isOwner ? lockOwnerRow : restrictAssignments && !isDirect;
        const groupName = groupByRoleId.get(OrganizationRoleID) ?? null;

        let badge = null;
        let tooltip = null;
        if (isGroupLocked) {
            badge = groupName ? c('user_modal').t`(via ${groupName})` : c('user_modal').t`(via group)`;
            tooltip = c('tooltip').t`Assigned by a group. Remove the user from the group to change this role`;
        }

        return {
            id: OrganizationRoleID,
            name: Name,
            type: Type,
            description: Description,
            isChecked: isGroupLocked || isSelected,
            isDisabled: disabled || isGroupLocked || isRoleLocked,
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
        disabled,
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
            {loadingRoles ? (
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
