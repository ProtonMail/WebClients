export enum PREDEFINED_ROLE_NAME {
    OWNER = 'Owner',
    USER_ADMIN = 'User Admin',
    SECURITY_ADMIN = 'Security Admin',
}

export enum ROLE_SOURCE {
    USER = 'user',
    GROUP = 'group',
}

export enum ROLE_TYPE {
    PREDEFINED = 'predefined',
    CUSTOM = 'custom',
}

export enum PERMISSION_FLAGS {
    REQUIRES_ORG_KEY = 1 << 0,
    CANNOT_ASSIGN_TO_CUSTOM_ROLE = 1 << 1,
}

export interface OrganizationRole {
    OrganizationRoleID: string;
    /** `null` for predefined roles */
    OrganizationID: string | null;
    Type: ROLE_TYPE;
    Name: string;
    Description: string | null;
    Flags: number;
    CreateTime: number;
    UpdateTime: number;
}

export interface OrganizationRoleDetail {
    Role: OrganizationRole;
    AssignmentUserCount: number;
    AssignmentGroupCount: number;
    Permissions: string[];
}

export interface RoleHolder {
    Source: ROLE_SOURCE;
    SourceID: string;
    SourceDisplayName: string | null;
    SourceEmail: string | null;
    SourceGroupMemberCount: number | null;
}

export interface PermissionCatalogEntry {
    Permission: string;
    PermissionFlags: PERMISSION_FLAGS;
}

export interface RoleAssignment {
    OrganizationID: string;
    AssignmentTime: number;
    Role: OrganizationRole;
    Source: ROLE_SOURCE;
    SourceID: string;
    SourceGroupName: string | null;
}

/**
 * Predefined role names whose assignment requires the holder to have ReadOrgKey permission.
 * This hard-coded value will be removed soon after BE returns required permissions for each admin role.
 */
export const ROLE_NAMES_REQUIRING_ORG_KEY: Set<string> = new Set<string>([
    PREDEFINED_ROLE_NAME.OWNER,
    PREDEFINED_ROLE_NAME.USER_ADMIN,
]);
