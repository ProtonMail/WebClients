// Renamed: not a React hook
import { addLocale, useLocale as setLocale } from 'ttag';

import {
    type OrganizationRole,
    type OrganizationRoleDetail,
    PERMISSION_FLAGS,
    PREDEFINED_ROLE_NAME,
    ROLE_TYPE,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import {
    OwnerRoleLockReason,
    canAssignRole,
    canCreateRole,
    canDeleteRole,
    canDuplicateRole,
    canEditRole,
    canManageOwnerRole,
    getCustomRolePermissions,
    getDuplicateRoleName,
    getOrgKeyRoleIDs,
    getOwnerRoleLockReason,
    getPermissionsRequireOrgKey,
    getRoleActions,
    getTranslatedRoleName,
    isAssignableToCustomRole,
    isOrgKeyRequired,
    isRoleNameTaken,
    isOwnerRole,
    isSensitivePermission,
    isValidRoleName,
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

    it('lists the roles with a sensitive permission, predefined or custom', () => {
        const detail = (OrganizationRoleID: string, Type: ROLE_TYPE, Permissions: string[]) =>
            ({ Role: { OrganizationRoleID, Type, Name: OrganizationRoleID }, Permissions }) as OrganizationRoleDetail;

        const roleIDs = getOrgKeyRoleIDs(
            [
                detail('owner', ROLE_TYPE.PREDEFINED, ['account.user.delete', 'pass.policy.read']),
                detail('security-admin', ROLE_TYPE.PREDEFINED, ['pass.policy.read']),
                detail('helpdesk', ROLE_TYPE.CUSTOM, ['account.user.delete']),
                detail('viewer', ROLE_TYPE.CUSTOM, []),
            ],
            catalog
        );

        expect([...roleIDs]).toEqual(['owner', 'helpdesk']);
        expect(getOrgKeyRoleIDs([detail('helpdesk', ROLE_TYPE.CUSTOM, ['account.user.delete'])], []).size).toBe(0);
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

describe('canDuplicateRole, canDeleteRole and getRoleActions', () => {
    const rolePermissions = ['pass.policy.read'];
    const context = {
        rolePermissions,
        actorPermissions: ['account.role.create', 'account.role.delete', ...rolePermissions],
        isAdminRolesEnabled: true,
    };

    it('allows duplicating any role the actor fully holds', () => {
        expect(canDuplicateRole(context)).toBe(true);
        expect(canDuplicateRole({ ...context, actorPermissions: ['account.role.create'] })).toBe(false);
        expect(canDuplicateRole({ ...context, actorPermissions: rolePermissions })).toBe(false);
        expect(canDuplicateRole({ ...context, isAdminRolesEnabled: false })).toBe(false);
    });

    it('only allows deleting custom roles', () => {
        expect(canDeleteRole({ ...context, role: custom('Pass Admin') })).toBe(true);
        expect(canDeleteRole({ ...context, role: predefined('Security Admin') })).toBe(false);
        expect(
            canDeleteRole({
                ...context,
                role: custom('Pass Admin'),
                actorPermissions: ['account.role.create', ...rolePermissions],
            })
        ).toBe(false);
    });

    it('greys out Delete on predefined roles only for admins who may delete custom roles', () => {
        expect(getRoleActions({ ...context, role: custom('Pass Admin') })).toEqual({
            canEdit: false,
            canAssign: false,
            canDuplicate: true,
            showDelete: true,
            canDelete: true,
        });
        expect(getRoleActions({ ...context, role: predefined('Security Admin') })).toEqual({
            canEdit: false,
            canAssign: false,
            canDuplicate: true,
            showDelete: true,
            canDelete: false,
        });
        expect(
            getRoleActions({ ...context, role: predefined('Security Admin'), actorPermissions: rolePermissions })
        ).toEqual({ canEdit: false, canAssign: false, canDuplicate: false, showDelete: false, canDelete: false });
    });

    it('allows editing custom roles with account.role.update', () => {
        const editor = { ...context, actorPermissions: ['account.role.update', ...rolePermissions] };
        expect(getRoleActions({ ...editor, role: custom('Pass Admin') }).canEdit).toBe(true);
        expect(getRoleActions({ ...editor, role: predefined('Security Admin') }).canEdit).toBe(false);
    });

    it('allows creating a role with account.role.create', () => {
        expect(canCreateRole({ actorPermissions: ['account.role.create'], isAdminRolesEnabled: true })).toBe(true);
        expect(canCreateRole({ actorPermissions: ['account.role.create'], isAdminRolesEnabled: false })).toBe(false);
        expect(canCreateRole({ actorPermissions: [], isAdminRolesEnabled: true })).toBe(false);
    });
});

describe('isRoleNameTaken', () => {
    const roles = [
        { OrganizationRoleID: 'owner', Name: 'Owner' },
        { OrganizationRoleID: 'helpdesk', Name: 'Helpdesk' },
    ];

    it('compares names ignoring case and surrounding spaces', () => {
        expect(isRoleNameTaken({ name: ' helpDESK ', roles })).toBe(true);
        expect(isRoleNameTaken({ name: 'owner', roles })).toBe(true);
        expect(isRoleNameTaken({ name: 'Pass Admin', roles })).toBe(false);
    });

    it('lets a role keep its own name', () => {
        expect(isRoleNameTaken({ name: 'Helpdesk', roles, roleID: 'helpdesk' })).toBe(false);
    });
});

describe('getCustomRolePermissions', () => {
    it('keeps only the permissions of the catalog a custom role can hold', () => {
        const catalog = [
            { Permission: 'account.user.read', PermissionFlags: 0 as PERMISSION_FLAGS },
            { Permission: 'account.user.delete', PermissionFlags: PERMISSION_FLAGS.REQUIRES_ORG_KEY },
            {
                Permission: 'account.organization_key.read',
                PermissionFlags: PERMISSION_FLAGS.REQUIRES_ORG_KEY | PERMISSION_FLAGS.CANNOT_ASSIGN_TO_CUSTOM_ROLE,
            },
        ];

        expect(
            getCustomRolePermissions(
                ['account.user.read', 'account.user.delete', 'account.organization_key.read', 'account.unknown'],
                catalog
            )
        ).toEqual(['account.user.read', 'account.user.delete']);
    });
});

describe('role names', () => {
    it('follows the backend rule', () => {
        expect(isValidRoleName('Copie de Sécurité 2')).toBe(true);
        expect(isValidRoleName('Helpdesk kopyası')).toBe(true);
        expect(isValidRoleName('Копия Helpdesk')).toBe(false);
        expect(isValidRoleName('User-Admin')).toBe(false);
        expect(isValidRoleName('Two  spaces')).toBe(false);
        expect(isValidRoleName('a'.repeat(192))).toBe(false);
    });
});

describe('getDuplicateRoleName', () => {
    const helpdesk = custom('Helpdesk');

    it('names the copy "Copy of" the role', () => {
        expect(getDuplicateRoleName(helpdesk, ['Helpdesk'])).toBe('Copy of Helpdesk');
    });

    it('adds the first free number when the name is taken, ignoring case', () => {
        expect(getDuplicateRoleName(helpdesk, ['Helpdesk', 'Copy of Helpdesk'])).toBe('Copy of Helpdesk 2');
        expect(getDuplicateRoleName(helpdesk, ['Helpdesk', 'copy of helpdesk', 'Copy of Helpdesk 2'])).toBe(
            'Copy of Helpdesk 3'
        );
        expect(getDuplicateRoleName(helpdesk, ['Helpdesk', 'Copy of Helpdesk 2'])).toBe('Copy of Helpdesk');
    });

    it('copies a copy with its full name', () => {
        expect(getDuplicateRoleName(custom('Copy of Helpdesk'), ['Copy of Helpdesk'])).toBe('Copy of Copy of Helpdesk');
    });

    it('uses the displayed name of a predefined role', () => {
        expect(getDuplicateRoleName(predefined('Owner'), ['Owner'])).toBe('Copy of Organization Admin');
    });

    const withTranslation = (copyOf: string, roleName: string | undefined, run: () => void) => {
        addLocale('xx', {
            charset: 'utf-8',
            headers: { 'plural-forms': 'nplurals=2; plural=(n != 1);' },
            contexts: {
                'Admin role name': { 'Copy of ${ translatedName }': [copyOf] },
                ...(roleName && { Role: { 'Organization Admin': [roleName] } }),
            },
        });
        setLocale('xx');
        try {
            run();
        } finally {
            setLocale('en_US');
        }
    };

    it('uses the translation when it keeps to Latin letters', () => {
        withTranslation('Copie de ${ translatedName }', 'Administrateur', () => {
            expect(getDuplicateRoleName(helpdesk, ['Copie de Helpdesk'])).toBe('Copie de Helpdesk 2');
            expect(getDuplicateRoleName(predefined('Owner'), [])).toBe('Copie de Administrateur');
        });
    });

    it('falls back to English when the translation breaks the backend rule', () => {
        withTranslation('Копия ${ translatedName }', 'Администратор', () => {
            expect(getDuplicateRoleName(helpdesk, [])).toBe('Copy of Helpdesk');
            expect(getDuplicateRoleName(predefined('Owner'), [])).toBe('Copy of Organization Admin');
        });
    });

    it('fits the maximum length, number included', () => {
        const long = custom('a'.repeat(191));
        const first = getDuplicateRoleName(long, []);
        const second = getDuplicateRoleName(long, [first]);

        expect(first).toHaveLength(191);
        expect(second).toHaveLength(191);
        expect(second.endsWith(' 2')).toBe(true);
        expect(isValidRoleName(second)).toBe(true);
    });
});

describe('getOwnerRoleLockReason', () => {
    const owner = { Type: ROLE_TYPE.PREDEFINED, Name: PREDEFINED_ROLE_NAME.OWNER } as OrganizationRole;
    const userAdmin = { Type: ROLE_TYPE.PREDEFINED, Name: PREDEFINED_ROLE_NAME.USER_ADMIN } as OrganizationRole;

    it.each([
        { roles: undefined, isEditingSelf: false, hasOrgKeyAccess: true, expected: OwnerRoleLockReason.NotOwner },
        { roles: [userAdmin], isEditingSelf: true, hasOrgKeyAccess: false, expected: OwnerRoleLockReason.EditingSelf },
        { roles: [userAdmin], isEditingSelf: false, hasOrgKeyAccess: false, expected: OwnerRoleLockReason.NotOwner },
        { roles: [owner], isEditingSelf: true, hasOrgKeyAccess: false, expected: OwnerRoleLockReason.EditingSelf },
        { roles: [owner], isEditingSelf: false, hasOrgKeyAccess: false, expected: OwnerRoleLockReason.NoOrgKey },
        { roles: [owner], isEditingSelf: false, hasOrgKeyAccess: true, expected: undefined },
    ])(
        'returns $expected for isEditingSelf=$isEditingSelf and hasOrgKeyAccess=$hasOrgKeyAccess',
        ({ roles, isEditingSelf, hasOrgKeyAccess, expected }) => {
            const params = { currentUserRoles: roles, isEditingSelf, hasOrgKeyAccess };
            expect(getOwnerRoleLockReason(params)).toBe(expected);
            expect(canManageOwnerRole(params)).toBe(expected === undefined);
        }
    );
});
