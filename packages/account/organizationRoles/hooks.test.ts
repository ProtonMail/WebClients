// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react';

import {
    type OrganizationRole,
    type OrganizationRoleDetail,
    PERMISSION_FLAGS,
    PREDEFINED_ROLE_NAME,
    ROLE_TYPE,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import { useAssignableRoleIDs, useRolesRequireOrgKey } from './hooks';

let mockIsFlagEnabled: boolean;
let mockState: Record<string, { value?: unknown; error?: unknown }>;
const mockDispatch = vi.fn(async () => undefined);

vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => mockIsFlagEnabled }));
vi.mock('../store/hooks', () => ({
    useDispatch: () => mockDispatch,
    useSelector: (selector: (state: unknown) => unknown) => selector(mockState),
}));
vi.mock('../organizationRoleDetails', async () => ({
    ...(await vi.importActual('../organizationRoleDetails')),
    organizationRoleDetailsThunk: () => 'organizationRoleDetailsThunk',
}));
vi.mock('../permissionCatalog', async () => ({
    ...(await vi.importActual('../permissionCatalog')),
    permissionCatalogThunk: () => 'permissionCatalogThunk',
}));

const userAdmin = {
    OrganizationRoleID: '2',
    Type: ROLE_TYPE.PREDEFINED,
    Name: PREDEFINED_ROLE_NAME.USER_ADMIN,
} as OrganizationRole;
const helpdesk = { OrganizationRoleID: '1000', Type: ROLE_TYPE.CUSTOM, Name: 'Helpdesk' } as OrganizationRole;
const details = [
    { Role: userAdmin, Permissions: ['pass.policy.read'] },
    { Role: helpdesk, Permissions: ['account.user.update'] },
] as OrganizationRoleDetail[];
const catalog = [
    { Permission: 'account.user.update', PermissionFlags: PERMISSION_FLAGS.REQUIRES_ORG_KEY },
    { Permission: 'pass.policy.read', PermissionFlags: 0 },
];

beforeEach(() => {
    vi.clearAllMocks();
    mockIsFlagEnabled = true;
    mockState = {
        organizationRoleDetails: { value: details },
        permissionCatalog: { value: catalog },
        userPermissions: { value: { Permissions: ['account.role.assign', 'account.user.update'] } },
    };
});

describe('useRolesRequireOrgKey', () => {
    const run = (roles: OrganizationRole[]) => renderHook(() => useRolesRequireOrgKey(roles)).result.current;

    it('decides by permissions with CustomAdminRoles on, and loads the details and catalog', () => {
        expect(run([userAdmin, helpdesk])).toBe(true);
        expect(run([userAdmin])).toBe(false);
        expect(mockDispatch).toHaveBeenCalledWith('organizationRoleDetailsThunk');
        expect(mockDispatch).toHaveBeenCalledWith('permissionCatalogThunk');
    });

    it('is false until the catalog is loaded', () => {
        mockState = { ...mockState, permissionCatalog: {} };

        expect(run([helpdesk])).toBe(false);
    });

    it('loads nothing without roles', () => {
        expect(run([])).toBe(false);
        expect(mockDispatch).not.toHaveBeenCalled();
    });

    it('decides by predefined name and loads nothing with CustomAdminRoles off', () => {
        mockIsFlagEnabled = false;

        expect(run([userAdmin])).toBe(true);
        expect(run([helpdesk])).toBe(false);
        expect(mockDispatch).not.toHaveBeenCalled();
    });
});

describe('useAssignableRoleIDs', () => {
    const run = (isNeeded = true) => renderHook(() => useAssignableRoleIDs(isNeeded)).result.current;

    it('has the roles whose permissions the user all holds, with account.role.assign', () => {
        expect(run()).toEqual({ assignableRoleIDs: new Set([helpdesk.OrganizationRoleID]), isLoading: false });

        mockState = {
            ...mockState,
            userPermissions: { value: { Permissions: ['account.user.update', 'pass.policy.read'] } },
        };
        expect(run().assignableRoleIDs).toEqual(new Set());
    });

    it('loads until the role details arrive or fail', () => {
        mockState = { ...mockState, organizationRoleDetails: {} };
        expect(run()).toEqual({ assignableRoleIDs: undefined, isLoading: true });

        mockState = { ...mockState, organizationRoleDetails: { error: { message: 'Offline' } } };
        expect(run()).toEqual({ assignableRoleIDs: undefined, isLoading: false });
    });

    it('loads and returns nothing when not needed', () => {
        expect(run(false)).toEqual({ assignableRoleIDs: undefined, isLoading: false });
        expect(mockDispatch).not.toHaveBeenCalled();
    });
});
