import { render, screen } from '@testing-library/react';

import { AdminRolesUIState } from '@proton/account/userPermissions/hooks';
import {
    type OrganizationRole,
    PREDEFINED_ROLE_NAME,
    ROLE_SOURCE,
    ROLE_TYPE,
    type RoleAssignment,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import RolesAndPermissionsTab from './RolesAndPermissionsTab';

const role = (OrganizationRoleID: string, Type: ROLE_TYPE, Name: string, Description: string | null = null) =>
    ({ OrganizationRoleID, Type, Name, Description }) as OrganizationRole;

const owner = role('1', ROLE_TYPE.PREDEFINED, PREDEFINED_ROLE_NAME.OWNER);
const userAdmin = role('2', ROLE_TYPE.PREDEFINED, PREDEFINED_ROLE_NAME.USER_ADMIN);
const securityAdmin = role('3', ROLE_TYPE.PREDEFINED, PREDEFINED_ROLE_NAME.SECURITY_ADMIN);
const zeta = role('1000', ROLE_TYPE.CUSTOM, 'Zeta helpers', 'Reads users');
const alpha = role('1001', ROLE_TYPE.CUSTOM, 'alpha support');

let mockIsFlagEnabled: boolean;
let mockAssignable: { assignableRoleIDs: Set<string> | undefined; isLoading: boolean };

vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => mockIsFlagEnabled }));
vi.mock('@proton/account/organizationRoles/hooks', () => ({
    useOrganizationRoles: () => [[owner, userAdmin, securityAdmin, zeta, alpha], false],
    useAssignableRoleIDs: (isNeeded: boolean) =>
        isNeeded ? mockAssignable : { assignableRoleIDs: undefined, isLoading: false },
}));
let mockAdminRolesUI: AdminRolesUIState;

vi.mock('@proton/account/userPermissions/hooks', async () => ({
    ...(await vi.importActual('@proton/account/userPermissions/hooks')),
    useAdminRolesUI: () => [mockAdminRolesUI, false],
    useUserPermissions: () => [{ Roles: [userAdmin] }],
}));
vi.mock('@proton/account/organizationKey/hooks', () => ({ useOrganizationKey: () => [{ privateKey: {} }] }));

const renderTab = (props: Partial<Parameters<typeof RolesAndPermissionsTab>[0]> = {}) =>
    render(<RolesAndPermissionsTab selectedRoles={new Set()} onChange={vi.fn()} {...props} />);

describe('RolesAndPermissionsTab', () => {
    beforeEach(() => {
        mockIsFlagEnabled = true;
        mockAdminRolesUI = AdminRolesUIState.Enabled;
        mockAssignable = {
            assignableRoleIDs: new Set(
                [owner, userAdmin, zeta, alpha].map(({ OrganizationRoleID }) => OrganizationRoleID)
            ),
            isLoading: false,
        };
    });

    it('lists predefined roles first, then custom roles by name', () => {
        renderTab();

        const names = ['Organization Admin', 'User Admin', 'Security Admin', 'alpha support', 'Zeta helpers'];
        const checkboxes = screen.getAllByRole('checkbox');
        expect(names.map((name) => checkboxes.indexOf(screen.getByLabelText(name)))).toEqual([0, 1, 2, 3, 4]);
    });

    it('shows the description of a custom role and links help only for predefined roles', () => {
        renderTab();

        expect(screen.getByText('Reads users')).toBeInTheDocument();
        expect(screen.getAllByRole('link', { name: 'Details' })).toHaveLength(3);
    });

    it('locks the roles the viewer cannot assign, and explains why', () => {
        renderTab();

        expect(screen.getByLabelText('User Admin')).toBeEnabled();
        expect(screen.getByLabelText('Zeta helpers')).toBeEnabled();
        expect(screen.getByLabelText('Security Admin')).toBeDisabled();
        expect(
            screen.getByRole('button', { name: "More info: You don't have permission to assign this role" })
        ).toBeInTheDocument();
    });

    it('locks every role when none can be assigned, Organization Admin included, and explains why', () => {
        mockAssignable = { assignableRoleIDs: new Set(), isLoading: false };

        renderTab();

        expect(screen.getByLabelText('User Admin')).toBeDisabled();
        expect(screen.getByLabelText('alpha support')).toBeDisabled();
        expect(
            screen.getAllByRole('button', { name: "More info: You don't have permission to assign this role" })
        ).toHaveLength(5);
    });

    it('is read-only when the role details could not be loaded', () => {
        mockAssignable = { assignableRoleIDs: undefined, isLoading: false };

        renderTab();

        screen.getAllByRole('checkbox').forEach((checkbox) => expect(checkbox).toBeDisabled());
        expect(screen.queryByRole('button', { name: /assign this role/ })).not.toBeInTheDocument();
    });

    it('waits for the role details', () => {
        mockAssignable = { assignableRoleIDs: undefined, isLoading: true };

        renderTab();

        expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    });

    it('does not check assignment with CustomAdminRoles off or after a downgrade', () => {
        mockAssignable = { assignableRoleIDs: new Set(), isLoading: false };
        mockIsFlagEnabled = false;
        const { unmount } = renderTab();
        expect(screen.getByLabelText('Security Admin')).toBeEnabled();
        unmount();

        mockIsFlagEnabled = true;
        mockAdminRolesUI = AdminRolesUIState.Disabled;
        renderTab({
            restrictAssignments: true,
            assignments: [{ Role: securityAdmin, Source: ROLE_SOURCE.USER } as RoleAssignment],
            selectedRoles: new Set([securityAdmin.OrganizationRoleID]),
        });
        expect(screen.getByLabelText('Security Admin')).toBeEnabled();
    });

    it('does not check assignment unless the admin roles UI is Enabled, whatever the caller passes', () => {
        mockAssignable = { assignableRoleIDs: new Set(), isLoading: false };
        mockAdminRolesUI = AdminRolesUIState.Disabled;

        renderTab();

        expect(screen.getByLabelText('Security Admin')).toBeEnabled();
    });

    it('hides custom roles with CustomAdminRoles off, except those already assigned', () => {
        mockIsFlagEnabled = false;

        renderTab({ assignments: [{ Role: zeta, Source: ROLE_SOURCE.USER } as RoleAssignment] });

        expect(screen.getByLabelText('Zeta helpers')).toBeInTheDocument();
        expect(screen.queryByLabelText('alpha support')).not.toBeInTheDocument();
        expect(screen.getAllByRole('checkbox')).toHaveLength(4);
    });

    it('keeps Organization Admin out of groups', () => {
        renderTab({ isGroupContext: true });

        expect(screen.queryByLabelText('Organization Admin')).not.toBeInTheDocument();
        expect(screen.getAllByRole('checkbox')).toHaveLength(4);
    });
});
