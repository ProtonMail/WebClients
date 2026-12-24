import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { buildAddress } from '@proton/account/testing/buildAddress';
import { AdminRolesUIState } from '@proton/account/userPermissions/hooks';
import type { EnhancedGroup } from '@proton/shared/lib/interfaces/Group';
import {
    PREDEFINED_ROLE_NAME,
    ROLE_SOURCE,
    ROLE_TYPE,
    type OrganizationRole,
    type RoleAssignment,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import EditGroupModal from './EditGroupModal';
import { useGroupsManagement, withGroupsManagementContext } from './context/GroupsManagementContext';
import { GROUPS_STATE } from './types';

const owner = {
    OrganizationRoleID: 'owner',
    Name: PREDEFINED_ROLE_NAME.OWNER,
    Type: ROLE_TYPE.PREDEFINED,
} as OrganizationRole;
const userAdmin = { ...owner, OrganizationRoleID: 'user-admin', Name: PREDEFINED_ROLE_NAME.USER_ADMIN };
const securityAdmin = { ...owner, OrganizationRoleID: 'security-admin', Name: PREDEFINED_ROLE_NAME.SECURITY_ADMIN };
const roles = [owner, userAdmin, securityAdmin];
const assignment = { Role: userAdmin, Source: ROLE_SOURCE.GROUP } as RoleAssignment;
const group: EnhancedGroup = {
    ID: 'team',
    Name: 'Team',
    Description: '',
    Address: buildAddress({ Email: 'team@example.com', Keys: [] }),
    requiresOrgKeyPromotion: false,
    roleState: 'full',
    GroupOrganizationRoles: [assignment],
};

let mockGroup: EnhancedGroup;
let mockState: AdminRolesUIState;
let mockCanUpdate: boolean;
const mockEditGroup = vi.fn(() => () => mockGroup);
const mockApi = vi.fn(async () => ({ RoleAssignments: [], RequiresOrgKeyPromotion: false }));
// No unleashClient in the thunk arguments: CustomAdminRoles is off
const mockDispatch = (action: unknown) =>
    typeof action === 'function' ? action(mockDispatch, () => ({}), {}) : action;

vi.mock('@proton/atoms/Portal/Portal', () => import('@proton/atoms/testing/Portal'));
vi.mock('@proton/account/userPermissions/hooks', async () => ({
    ...(await vi.importActual('@proton/account/userPermissions/hooks')),
    useAdminRolesUI: () => [mockState, false],
    useUserPermissions: () => [{ Roles: [owner], permissions: { 'account.user.update': mockCanUpdate } }],
}));
vi.mock('@proton/account/organizationRoles/hooks', () => ({
    useOrganizationRoles: () => [roles, false],
    useAssignableRoleIDs: () => ({ assignableRoleIDs: undefined, isLoading: false }),
    useGetOrganizationRoles: () => async () => roles,
}));
vi.mock('@proton/account/groups/hooks', () => ({ useGroups: () => [[mockGroup], false] }));
vi.mock('@proton/account/groups/useGroupRoles', () => ({ useGroupRoles: () => ({ value: {} }) }));
vi.mock('@proton/account/groups', async () => ({
    ...(await vi.importActual('@proton/account/groups')),
    getGroupRoles: () => () => mockGroup.GroupOrganizationRoles,
}));
vi.mock('@proton/account/groups/actions', () => ({ editGroup: () => mockEditGroup() }));
vi.mock('@proton/account/groupMembers/hooks', () => ({
    useGetGroupMembers: () => vi.fn(),
    useGroupMembers: () => [{}, false],
}));
vi.mock('@proton/account/groupMemberships/hooks', () => ({ useGroupMemberships: () => [[], false] }));
vi.mock('@proton/account/members/hooks', () => ({ useMembers: () => [[]], useGetMembers: () => async () => [] }));
vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: () => [{}] }));
vi.mock('@proton/account/organizationKey/hooks', () => ({ useOrganizationKey: () => [{ privateKey: {} }] }));
vi.mock('@proton/account/user/hooks', () => ({ useUser: () => [{ isAdmin: true }, false] }));
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementChecksForOrgAndUser: () => [{ hasGroups: true, hasGroupMail: false }, false],
}));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => mockApi }));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification: vi.fn() }) }));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ default: () => vi.fn() }));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({ useDispatch: () => mockDispatch }));
vi.mock('./useGroupKeys', () => ({ default: () => ({}) }));
vi.mock('./useGroupsProtonMeDomain', () => ({ default: () => ['example.com'] }));
vi.mock('./hooks/useGroupAvailableAddressDomains', () => ({
    default: () => ({ primarySuggestion: { domain: 'example.com' }, loading: false }),
}));

const Editor = withGroupsManagementContext(() => {
    const { actions, uiState } = useGroupsManagement();
    return uiState === GROUPS_STATE.EDIT ? (
        <EditGroupModal />
    ) : (
        <button
            onClick={() => {
                actions.onViewGroup(mockGroup);
                actions.onEditGroup(mockGroup);
            }}
        >
            Edit group
        </button>
    );
});

const openRoles = () => {
    const view = render(<Editor />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit group' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));
    return view;
};

const save = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit group' })).toBeInTheDocument());
};

describe('EditGroupModal role assignments', () => {
    beforeEach(() => {
        mockGroup = group;
        mockState = AdminRolesUIState.Enabled;
        mockCanUpdate = true;
    });

    it('allows only existing roles to be removed after downgrade', async () => {
        mockState = AdminRolesUIState.Disabled;
        openRoles();
        expect(screen.queryByLabelText('Organization Admin')).not.toBeInTheDocument();
        expect(screen.getByLabelText('Security Admin')).toBeDisabled();
        expect(screen.getByLabelText('User Admin')).toBeChecked();
        fireEvent.click(screen.getByLabelText('User Admin'));
        await save();
        expect(mockEditGroup).not.toHaveBeenCalled();
        expect(mockApi).toHaveBeenCalledExactlyOnceWith({
            method: 'put',
            url: 'permissions/v1/groups/team/roles',
            data: { Add: [], Remove: ['user-admin'] },
        });
    });

    it('requires permission to update users', () => {
        mockState = AdminRolesUIState.Disabled;
        mockCanUpdate = false;
        openRoles();
        expect(screen.getByLabelText('User Admin')).toBeDisabled();
    });

    it('still grants delegated roles with AdminRoles', async () => {
        openRoles();
        fireEvent.click(screen.getByLabelText('Security Admin'));
        await save();
        expect(mockApi).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({
                data: { Add: ['security-admin'], Remove: [] },
            })
        );
    });
});
