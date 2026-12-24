import { c } from 'ttag';

import { hasBit } from '@proton/shared/lib/helpers/bitset';
import type {
    OrganizationRole,
    OrganizationRoleDetail,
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
export const getPredefinedRoleName = (role: RoleIdentity): string | undefined =>
    role.Type === ROLE_TYPE.PREDEFINED ? role.Name : undefined;

export const isOrgKeyRequired = (role: RoleIdentity): boolean =>
    ROLE_NAMES_REQUIRING_ORG_KEY.has(getPredefinedRoleName(role) ?? '');

export const isOwnerRole = (role: RoleIdentity): boolean => getPredefinedRoleName(role) === PREDEFINED_ROLE_NAME.OWNER;

export const hasUserSourcedOwnerRole = (roles: RoleAssignment[]): boolean =>
    roles.some(({ Role, Source }) => Source === ROLE_SOURCE.USER && isOwnerRole(Role));

export enum OwnerRoleLockReason {
    /** Nobody can change their own roles */
    EditingSelf = 'editingSelf',
    /** The current user doesn't hold the owner role */
    NotOwner = 'notOwner',
    /** The organization key isn't available in this session, e.g. an admin signed in as a member */
    NoOrgKey = 'noOrgKey',
}

interface OwnerRoleLockParams {
    currentUserRoles: OrganizationRole[] | undefined;
    isEditingSelf: boolean;
    hasOrgKeyAccess: boolean;
}

/** Why the current user can't grant or revoke the owner role, or `undefined` if they can. */
export const getOwnerRoleLockReason = ({
    currentUserRoles,
    isEditingSelf,
    hasOrgKeyAccess,
}: OwnerRoleLockParams): OwnerRoleLockReason | undefined => {
    if (isEditingSelf) {
        return OwnerRoleLockReason.EditingSelf;
    }
    if (!(currentUserRoles?.some(isOwnerRole) ?? false)) {
        return OwnerRoleLockReason.NotOwner;
    }
    if (!hasOrgKeyAccess) {
        return OwnerRoleLockReason.NoOrgKey;
    }
    return undefined;
};

export const canManageOwnerRole = (params: OwnerRoleLockParams): boolean =>
    getOwnerRoleLockReason(params) === undefined;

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

/** The roles with a sensitive permission, predefined or custom. */
export const getOrgKeyRoleIDs = (details: OrganizationRoleDetail[], catalog: PermissionCatalogEntry[]): Set<string> =>
    new Set(
        details
            .filter(({ Permissions }) => getPermissionsRequireOrgKey(Permissions, catalog))
            .map(({ Role }) => Role.OrganizationRoleID)
    );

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

/** Create a new custom role. */
export const canCreateRole = (context: Omit<RoleActionContext, 'rolePermissions'>) =>
    canActOnRole('account.role.create', { ...context, rolePermissions: [] });

/** Duplicate a role, predefined roles included. The copy only keeps the permissions a custom role can hold. */
export const canDuplicateRole = (context: RoleActionContext) => canActOnRole('account.role.create', context);

/** Delete a role. Predefined roles can't be deleted. */
export const canDeleteRole = ({ role, ...context }: RoleActionContext & { role: Pick<OrganizationRole, 'Type'> }) =>
    role.Type === ROLE_TYPE.CUSTOM && canActOnRole('account.role.delete', context);

export interface RoleActions {
    canEdit: boolean;
    /** Assign the role to users and groups, or unassign it */
    canAssign: boolean;
    canDuplicate: boolean;
    /** Show Delete in the menu */
    showDelete: boolean;
    /** Delete is enabled, otherwise it shows greyed out */
    canDelete: boolean;
}

/** What the current user may do with a role, for its row menu. */
export const getRoleActions = ({ role, ...context }: RoleActionContext & { role: RoleIdentity }): RoleActions => ({
    canEdit: canEditRole({ ...context, role }),
    canAssign: canAssignRole(context),
    canDuplicate: canDuplicateRole(context),
    showDelete: canActOnRole('account.role.delete', context),
    canDelete: canDeleteRole({ ...context, role }),
});

/** The permissions a copy of the role keeps: those of the catalog a custom role can hold. */
export const getCustomRolePermissions = (permissions: string[], catalog: PermissionCatalogEntry[]): string[] => {
    const assignable = new Set(catalog.filter(isAssignableToCustomRole).map(({ Permission }) => Permission));
    return permissions.filter((permission) => assignable.has(permission));
};

const ROLE_NAME_MAX_LENGTH = 191;

// The backend rule for role names (CreateRoleInput): Latin letters, digits and single spaces between words
const ROLE_NAME_PATTERN = /^[\p{Script=Latin}0-9]+(?: [\p{Script=Latin}0-9]+)*$/u;

export const isValidRoleName = (name: string) => name.length <= ROLE_NAME_MAX_LENGTH && ROLE_NAME_PATTERN.test(name);

/** Another role already has the name, ignoring case as the backend does. */
export const isRoleNameTaken = ({
    name,
    roles,
    roleID,
}: {
    name: string;
    roles: Pick<OrganizationRole, 'OrganizationRoleID' | 'Name'>[];
    /** The role being renamed, which may keep its own name */
    roleID?: string;
}) => {
    const lowerName = name.trim().toLowerCase();
    return roles.some(
        ({ OrganizationRoleID, Name }) => OrganizationRoleID !== roleID && Name.toLowerCase() === lowerName
    );
};

const ENGLISH_PREDEFINED_ROLE_NAMES: Record<PREDEFINED_ROLE_NAME, string> = {
    [PREDEFINED_ROLE_NAME.OWNER]: 'Organization Admin',
    [PREDEFINED_ROLE_NAME.USER_ADMIN]: 'User Admin',
    [PREDEFINED_ROLE_NAME.SECURITY_ADMIN]: 'Security Admin',
};

const normalizeSpaces = (name: string) => name.replace(/\s+/g, ' ').trim();

/** "Copy of <name>" in the user's language, or in English when the translation breaks the backend name rule. */
const getCopyName = (role: RoleIdentity): string => {
    const translatedName = getTranslatedRoleName(role);
    // translator: Name of a copy of an admin role. Use only Latin letters, digits and spaces, or the English name is used
    const translated = normalizeSpaces(c('Admin role name').t`Copy of ${translatedName}`);
    if (ROLE_NAME_PATTERN.test(translated)) {
        return translated;
    }
    const predefinedName = getPredefinedRoleName(role);
    const englishName =
        (predefinedName && ENGLISH_PREDEFINED_ROLE_NAMES[predefinedName as PREDEFINED_ROLE_NAME]) || role.Name;
    return `Copy of ${englishName}`;
};

/**
 * The name of a copy of a role: "Copy of <name>", or "Copy of <name> 2", "3"… when taken. Names are compared ignoring
 * case, as the backend does, and cut to fit its maximum length.
 */
export const getDuplicateRoleName = (role: RoleIdentity, existingNames: string[]): string => {
    const copyName = getCopyName(role);
    const taken = new Set(existingNames.map((name) => name.toLowerCase()));
    for (let number = 1; ; number++) {
        const suffix = number === 1 ? '' : ` ${number}`;
        const name = `${copyName.slice(0, ROLE_NAME_MAX_LENGTH - suffix.length).trimEnd()}${suffix}`;
        if (!taken.has(name.toLowerCase())) {
            return name;
        }
    }
};
