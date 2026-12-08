import { PERMISSION_FLAGS, ROLE_TYPE } from '@proton/shared/lib/interfaces/OrganizationRole';

import {
    canAssignRole,
    canEditRole,
    getPermissionsRequireOrgKey,
    getTranslatedRoleName,
    isAssignableToCustomRole,
    isOrgKeyRequired,
    isOwnerRole,
    isSensitivePermission,
} from './helpers';

const predefined = (Name: string) => ({ Type: ROLE_TYPE.PREDEFINED, Name });
const custom = (Name: string) => ({ Type: ROLE_TYPE.CUSTOM, Name });

describe('predefined roles', () => {
    it('matches predefined roles by name', () => {
        expect(isOwnerRole(predefined('Owner'))).toBe(true);
        expect(isOrgKeyRequired(predefined('User Admin'))).toBe(true);
        expect(isOrgKeyRequired(predefined('Security Admin'))).toBe(false);
        expect(getTranslatedRoleName(predefined('Owner'))).toBe('Organization Admin');
    });

    it('only matches predefined roles', () => {
        expect(isOwnerRole(custom('Owner'))).toBe(false);
        expect(isOrgKeyRequired(custom('User Admin'))).toBe(false);
        expect(getTranslatedRoleName(custom('Owner'))).toBe('Owner');
    });
});

describe('permission catalog', () => {
    const catalog = [
        { Permission: 'account.user.impersonate', PermissionFlags: PERMISSION_FLAGS.CANNOT_ASSIGN_TO_CUSTOM_ROLE },
        { Permission: 'account.user.delete', PermissionFlags: PERMISSION_FLAGS.REQUIRES_ORG_KEY },
        { Permission: 'pass.policy.read', PermissionFlags: 0 },
    ];

    it('reads the flags', () => {
        expect(isSensitivePermission(catalog[1])).toBe(true);
        expect(isSensitivePermission(catalog[2])).toBe(false);
        expect(isAssignableToCustomRole(catalog[0])).toBe(false);
        expect(isAssignableToCustomRole(catalog[2])).toBe(true);
        expect(isAssignableToCustomRole(undefined)).toBe(false);
    });

    it('requires the org key when any permission is sensitive', () => {
        expect(getPermissionsRequireOrgKey(['pass.policy.read', 'account.user.delete'], catalog)).toBe(true);
        expect(getPermissionsRequireOrgKey(['pass.policy.read'], catalog)).toBe(false);
        expect(getPermissionsRequireOrgKey(['unknown.permission.read'], catalog)).toBe(false);
    });
});

describe('canEditRole and canAssignRole', () => {
    const rolePermissions = ['pass.policy.read'];
    const context = {
        rolePermissions,
        actorPermissions: ['account.role.update', 'account.role.assign', ...rolePermissions],
        isAdminRolesEnabled: true,
    };

    it('allows a custom role the actor fully holds', () => {
        expect(canEditRole({ ...context, role: custom('Pass Admin') })).toBe(true);
        expect(canAssignRole(context)).toBe(true);
    });

    it('never allows editing a predefined role, but allows assigning it', () => {
        expect(canEditRole({ ...context, role: predefined('Security Admin') })).toBe(false);
    });

    it('denies without the management permission, a role permission, or the entitlement', () => {
        const role = custom('Pass Admin');
        expect(canEditRole({ ...context, role, actorPermissions: ['account.role.assign', ...rolePermissions] })).toBe(
            false
        );
        expect(canAssignRole({ ...context, actorPermissions: ['account.role.assign'] })).toBe(false);
        expect(canAssignRole({ ...context, isAdminRolesEnabled: false })).toBe(false);
    });
});
