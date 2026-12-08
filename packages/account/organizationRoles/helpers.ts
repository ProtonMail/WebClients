import { c } from 'ttag';

import { hasBit } from '@proton/shared/lib/helpers/bitset';
import type {
    OrganizationRole,
    PermissionCatalogEntry,
    RoleAssignment,
} from '@proton/shared/lib/interfaces/OrganizationRole';
import {
    PERMISSION_FLAGS,
    PREDEFINED_ROLE_NAME,
    ROLE_NAMES_REQUIRING_ORG_KEY,
    ROLE_SOURCE,
    ROLE_TYPE,
} from '@proton/shared/lib/interfaces/OrganizationRole';
import type { UnleashClient } from '@proton/unleash/UnleashClient';

type RoleIdentity = Pick<OrganizationRole, 'Type' | 'Name'>;

const getRoleIdsBySource = (roles: RoleAssignment[], source: ROLE_SOURCE): Set<string> =>
    new Set(roles.filter(({ Source }) => Source === source).map(({ Role }) => Role.OrganizationRoleID));

export const getUserSourcedRoleIds = (roles: RoleAssignment[]): Set<string> =>
    getRoleIdsBySource(roles, ROLE_SOURCE.USER);

export const getGroupSourcedRoleIds = (roles: RoleAssignment[]): Set<string> =>
    getRoleIdsBySource(roles, ROLE_SOURCE.GROUP);

/** The name of a predefined role, or `undefined` for a custom role. */
const getPredefinedRoleName = (role: RoleIdentity): string | undefined =>
    role.Type === ROLE_TYPE.PREDEFINED ? role.Name : undefined;

export const isOrgKeyRequired = (role: RoleIdentity): boolean =>
    ROLE_NAMES_REQUIRING_ORG_KEY.has(getPredefinedRoleName(role) ?? '');

export const isOwnerRole = (role: RoleIdentity): boolean => getPredefinedRoleName(role) === PREDEFINED_ROLE_NAME.OWNER;

export const getIsOrganizationOwner = ({
    isAdminRoleMVPEnabled,
    isAdmin,
    roles,
}: {
    isAdminRoleMVPEnabled: boolean;
    isAdmin: boolean;
    roles: OrganizationRole[];
}): boolean => (isAdminRoleMVPEnabled ? roles.some(isOwnerRole) : isAdmin);

export const hasUserSourcedOwnerRole = (roles: RoleAssignment[]): boolean =>
    roles.some(({ Role, Source }) => Source === ROLE_SOURCE.USER && isOwnerRole(Role));

export const canManageOwnerRole = ({
    currentUserRoles,
    isEditingSelf,
    hasOrgKeyAccess,
}: {
    currentUserRoles: OrganizationRole[] | undefined;
    isEditingSelf: boolean;
    hasOrgKeyAccess: boolean;
}): boolean => (currentUserRoles?.some(isOwnerRole) ?? false) && !isEditingSelf && hasOrgKeyAccess;

/**
 * Syncing the owner role with the legacy `member.Role` is the default behaviour. `SyncOwnerRoleClientKillSwitch`
 * is the kill switch that falls back to the legacy `PUT core/v4/members/{id}/role` path, so an unreachable
 * Unleash (which reports every flag as disabled) keeps the default rather than silently reverting.
 */
export const isOwnerRoleSyncEnabled = (unleashClient: UnleashClient | undefined): boolean =>
    !unleashClient?.isEnabled('SyncOwnerRoleClientKillSwitch');

export const getTranslatedRoleName = (role: RoleIdentity): string => {
    switch (getPredefinedRoleName(role)) {
        case PREDEFINED_ROLE_NAME.OWNER:
            return c('Role').t`Organization Admin`;
        case PREDEFINED_ROLE_NAME.USER_ADMIN:
            return c('Role').t`User Admin`;
        case PREDEFINED_ROLE_NAME.SECURITY_ADMIN:
            return c('Role').t`Security Admin`;
        default:
            return role.Name;
    }
};

/** Sensitive permissions require access to the organization key. */
export const isSensitivePermission = (entry: PermissionCatalogEntry | undefined): boolean =>
    hasBit(entry?.PermissionFlags, PERMISSION_FLAGS.REQUIRES_ORG_KEY);

export const isAssignableToCustomRole = (entry: PermissionCatalogEntry | undefined): boolean =>
    entry !== undefined && !hasBit(entry.PermissionFlags, PERMISSION_FLAGS.CANNOT_ASSIGN_TO_CUSTOM_ROLE);

export const getPermissionsRequireOrgKey = (permissions: string[], catalog: PermissionCatalogEntry[]): boolean =>
    catalog.some((entry) => permissions.includes(entry.Permission) && isSensitivePermission(entry));

interface RoleActionContext {
    rolePermissions: string[];
    /** The current user's raw permissions, `Permissions` of `permissions/v1/me` */
    actorPermissions: string[];
    /** `useAdminRolesUI()` is `Enabled` */
    isAdminRolesEnabled: boolean;
}

/**
 * An admin can only manage roles whose permissions they all hold (subset rule, PRD G3). The API doesn't enforce this
 * yet: for now only the organization owner can manage roles there.
 */
const canActOnRole = (
    managementPermission: string,
    { rolePermissions, actorPermissions, isAdminRolesEnabled }: RoleActionContext
) =>
    isAdminRolesEnabled &&
    actorPermissions.includes(managementPermission) &&
    rolePermissions.every((permission) => actorPermissions.includes(permission));

/** Edit a role. Predefined roles are read-only. */
export const canEditRole = ({ role, ...context }: RoleActionContext & { role: Pick<OrganizationRole, 'Type'> }) =>
    role.Type === ROLE_TYPE.CUSTOM && canActOnRole('account.role.update', context);

/** Assign or unassign, predefined roles included. */
export const canAssignRole = (context: RoleActionContext) => canActOnRole('account.role.assign', context);
