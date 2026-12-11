import { PERMISSION_FLAGS, type PermissionCatalogEntry } from '@proton/shared/lib/interfaces/OrganizationRole';

import { getPermissionCounts, getPermissionSections, getPermissionTotal } from './permissionSections';

describe('getPermissionSections', () => {
    it('groups permissions by section and area, with actions in read, update, create, delete order', () => {
        expect(
            getPermissionSections([
                'account.user.delete',
                'account.user.read',
                'account.user.update',
                'account.group.read',
                'pass.policy.update',
            ])
        ).toEqual([
            {
                id: 'user-management',
                title: 'User management',
                rows: [
                    { id: 'users', label: 'Users', actions: ['read', 'update', 'delete'] },
                    { id: 'groups', label: 'Groups', actions: ['read'] },
                ],
            },
            {
                id: 'pass',
                title: 'Pass',
                rows: [{ id: 'pass-policies', label: 'Pass policies permissions', actions: ['update'] }],
            },
        ]);
    });

    it('shows the same area under two prefixes as one row', () => {
        expect(getPermissionSections(['account.gateway.read', 'vpn.gateway.update'])).toEqual([
            {
                id: 'vpn',
                title: 'VPN',
                rows: [{ id: 'gateways', label: 'Gateways', actions: ['read', 'update'] }],
            },
        ]);
    });

    it('names special actions', () => {
        expect(
            getPermissionSections([
                'account.user.impersonate',
                'account.user.suspend_resume',
                'account.user.approve_password_reset',
            ])[0].rows[0].actions
        ).toEqual(['can approve password reset', 'enable or disable accounts', 'impersonation']);
    });

    it('puts actions outside the order after it, alphabetically', () => {
        expect(
            getPermissionSections([
                'account.activity_log.export',
                'account.activity_log.assign',
                'account.activity_log.read',
            ])[0].rows[0].actions
        ).toEqual(['read', 'assign', 'export']);
    });

    it('puts permissions it does not know under Other, by their area', () => {
        expect(getPermissionSections(['drive.share.custom_action'])).toEqual([
            {
                id: 'other',
                title: 'Other',
                rows: [{ id: 'drive.share', label: 'drive.share', actions: ['custom action'] }],
            },
        ]);
    });

    it('returns no sections without permissions', () => {
        expect(getPermissionSections([])).toEqual([]);
    });
});

describe('getPermissionCounts', () => {
    it('counts the areas and the permissions that change things', () => {
        expect(
            getPermissionCounts(['account.user.read', 'account.user.update', 'account.group.read', 'vpn.gateway.read'])
        ).toEqual({ areas: 3, changes: 1 });
    });

    it('counts an area, and the same action on it, once under two prefixes', () => {
        expect(getPermissionCounts(['account.gateway.read', 'account.gateway.update', 'vpn.gateway.update'])).toEqual({
            areas: 1,
            changes: 1,
        });
    });
});

describe('getPermissionTotal', () => {
    const catalog: PermissionCatalogEntry[] = [
        { Permission: 'account.user.read', PermissionFlags: 0 as PERMISSION_FLAGS },
        { Permission: 'account.user.update', PermissionFlags: 0 as PERMISSION_FLAGS },
        { Permission: 'account.gateway.update', PermissionFlags: 0 as PERMISSION_FLAGS },
        { Permission: 'vpn.gateway.update', PermissionFlags: 0 as PERMISSION_FLAGS },
        { Permission: 'account.user.impersonate', PermissionFlags: PERMISSION_FLAGS.CANNOT_ASSIGN_TO_CUSTOM_ROLE },
    ];

    it('counts every permission that changes things, each once, including those custom roles cannot have', () => {
        expect(getPermissionTotal(catalog)).toBe(3);
    });
});
