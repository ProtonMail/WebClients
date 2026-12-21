import { PERMISSION_FLAGS, type PermissionCatalogEntry } from '@proton/shared/lib/interfaces/OrganizationRole';

import {
    type EditorRow,
    filterEditorSections,
    getAddedSensitivePermissions,
    getEditorSectionCounts,
    getPermissionEditorSections,
    isActionChecked,
    isRowChecked,
    isRowDisabled,
    setActionChecked,
    setRowChecked,
} from './permissionEditor';

const entry = (Permission: string, PermissionFlags = 0): PermissionCatalogEntry => ({ Permission, PermissionFlags });

const catalog = [
    entry('account.user.read'),
    entry('account.user.update', PERMISSION_FLAGS.REQUIRES_ORG_KEY),
    entry('account.user.delete', PERMISSION_FLAGS.REQUIRES_ORG_KEY),
    entry(
        'account.user.impersonate',
        PERMISSION_FLAGS.CANNOT_ASSIGN_TO_CUSTOM_ROLE | PERMISSION_FLAGS.REQUIRES_ORG_KEY
    ),
    entry('account.group.read'),
    entry('pass.pause_list.create'),
    entry('pass.pause_list.update'),
    entry('pass.pause_list.delete'),
    entry('account.gateway.read'),
    entry('vpn.gateway.read'),
    entry('vpn.gateway.update'),
    entry('acme.widget.read'),
];

const allPermissions = catalog.map(({ Permission }) => Permission);

const getSections = (actorPermissions = allPermissions, rolePermissions: string[] = []) =>
    getPermissionEditorSections({ catalog, actorPermissions, rolePermissions });

const getRow = (id: string, sections = getSections()): EditorRow => {
    const row = sections.flatMap(({ rows }) => rows).find((row) => row.id === id);
    if (!row) {
        throw new Error(`No row ${id}`);
    }
    return row;
};

describe('getPermissionEditorSections', () => {
    it('groups the assignable permissions by section and area, in the order of the known areas', () => {
        const sections = getSections();
        expect(sections.map(({ id, rows }) => [id, rows.map((row) => row.id)])).toEqual([
            ['user-management', ['users', 'groups']],
            ['vpn', ['gateways']],
            ['pass', ['pause-list']],
            ['other', ['acme.widget']],
        ]);
        expect(getRow('users', sections)).toMatchObject({
            label: 'Users',
            description: 'Manage users of your organization',
            read: { action: 'read', permissions: ['account.user.read'], disabled: false },
            actions: [
                { action: 'update', label: 'update', permissions: ['account.user.update'] },
                { action: 'delete', label: 'delete', permissions: ['account.user.delete'] },
            ],
        });
    });

    it('hides permissions a custom role cannot hold, unless the role has them', () => {
        expect(getRow('users').actions.map(({ action }) => action)).not.toContain('impersonate');
        expect(
            getRow('users', getSections(allPermissions, ['account.user.impersonate'])).actions.map(
                ({ action }) => action
            )
        ).toContain('impersonate');
    });

    it('merges a deprecated alias into its area, granting both permissions', () => {
        expect(getRow('gateways').read?.permissions).toEqual(['account.gateway.read', 'vpn.gateway.read']);
    });

    it('lists an area without read with only actions', () => {
        const row = getRow('pause-list');
        expect(row.read).toBeUndefined();
        expect(row.actions.map(({ action }) => action)).toEqual(['update', 'create', 'delete']);
    });

    it('shows an unknown area under Other with its key', () => {
        expect(getRow('acme.widget')).toMatchObject({ label: 'acme.widget', description: '' });
    });

    it('disables what the current user does not hold', () => {
        const sections = getSections(['account.user.read', 'vpn.gateway.read', 'pass.pause_list.update']);
        const users = getRow('users', sections);
        expect(users.read?.disabled).toBe(false);
        expect(users.actions.every(({ disabled }) => disabled)).toBe(true);
        expect(isRowDisabled(users)).toBe(false);
        // Holding only one of the two alias permissions isn't enough
        expect(isRowDisabled(getRow('gateways', sections))).toBe(true);
        expect(isRowDisabled(getRow('pause-list', sections))).toBe(false);
        expect(isRowDisabled(getRow('groups', sections))).toBe(true);
    });
});

describe('isActionChecked', () => {
    it('is on when the role holds any of its permissions, like one half of an alias pair', () => {
        const read = getRow('gateways').read!;
        expect(isActionChecked(read, new Set(['vpn.gateway.read']))).toBe(true);
        expect(isActionChecked(read, new Set(['account.user.read']))).toBe(false);
    });
});

describe('setRowChecked', () => {
    it('ticks the read of an area', () => {
        const result = setRowChecked({ row: getRow('users'), permissions: [], parked: {}, checked: true });
        expect(result).toEqual({ permissions: ['account.user.read'], parked: {} });
    });

    it('parks the actions when unticking, and restores them when ticking again', () => {
        const row = getRow('users');
        const unticked = setRowChecked({
            row,
            permissions: ['account.user.read', 'account.user.delete', 'account.group.read'],
            parked: {},
            checked: false,
        });
        expect(unticked).toEqual({ permissions: ['account.group.read'], parked: { users: ['account.user.delete'] } });

        const ticked = setRowChecked({ row, ...unticked, checked: true });
        expect(ticked).toEqual({
            permissions: ['account.group.read', 'account.user.read', 'account.user.delete'],
            parked: {},
        });
    });

    it('ticks every action the user may grant for an area without read', () => {
        const row = getRow('pause-list', getSections(['pass.pause_list.update', 'pass.pause_list.delete']));
        expect(setRowChecked({ row, permissions: [], parked: {}, checked: true }).permissions).toEqual([
            'pass.pause_list.update',
            'pass.pause_list.delete',
        ]);
    });

    it('ticks both permissions of an alias area', () => {
        expect(
            setRowChecked({ row: getRow('gateways'), permissions: [], parked: {}, checked: true }).permissions
        ).toEqual(['account.gateway.read', 'vpn.gateway.read']);
    });
});

describe('setActionChecked', () => {
    it('adds the read of the area with an action', () => {
        const row = getRow('users');
        expect(setActionChecked({ row, action: row.actions[0], permissions: [], checked: true })).toEqual([
            'account.user.read',
            'account.user.update',
        ]);
    });

    it('removes only the action', () => {
        const row = getRow('users');
        expect(
            setActionChecked({
                row,
                action: row.actions[0],
                permissions: ['account.user.read', 'account.user.update'],
                checked: false,
            })
        ).toEqual(['account.user.read']);
    });

    it('unticks an area without read with its last action', () => {
        const row = getRow('pause-list');
        const permissions = setActionChecked({
            row,
            action: row.actions[0],
            permissions: ['pass.pause_list.update'],
            checked: false,
        });
        expect(isRowChecked(row, new Set(permissions))).toBe(false);
    });
});

describe('getEditorSectionCounts', () => {
    it('counts ticked areas and actions out of all the actions, those the user may not grant included', () => {
        const sections = getSections(['account.user.read', 'account.user.update', 'account.group.read']);
        const userManagement = sections[0];
        expect(getEditorSectionCounts(userManagement, new Set(['account.user.read', 'account.user.update']))).toEqual({
            areas: 1,
            actions: 1,
            totalActions: 2,
        });
    });

    it('never counts more ticked actions than the total when the role holds actions the user does not', () => {
        const rolePermissions = ['account.user.read', 'account.user.update', 'account.user.delete'];
        const [userManagement] = getSections(['account.user.read'], rolePermissions);
        expect(getEditorSectionCounts(userManagement, new Set(rolePermissions))).toEqual({
            areas: 1,
            actions: 2,
            totalActions: 2,
        });
    });
});

describe('filterEditorSections', () => {
    it('keeps the rows whose name or description matches, ignoring case', () => {
        const filtered = filterEditorSections(getSections(), '  AUTOFILL ');
        expect(filtered.map(({ rows }) => rows.map(({ id }) => id))).toEqual([['pause-list']]);
    });

    it('returns everything for an empty search', () => {
        const sections = getSections();
        expect(filterEditorSections(sections, ' ')).toBe(sections);
    });
});

describe('getAddedSensitivePermissions', () => {
    it('returns the sensitive permissions the saved role does not have', () => {
        expect(
            getAddedSensitivePermissions({
                saved: ['account.user.update'],
                draft: ['account.user.read', 'account.user.update', 'account.user.delete'],
                catalog,
            })
        ).toEqual(['account.user.delete']);
    });
});
