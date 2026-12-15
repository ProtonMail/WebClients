import { fireEvent, render, screen } from '@testing-library/react';

import { useOrganizationRoleDetails } from '@proton/account/organizationRoleDetails/hooks';
import { usePermissionCatalog } from '@proton/account/permissionCatalog/hooks';
import {
    type OrganizationRoleDetail,
    PERMISSION_FLAGS,
    PREDEFINED_ROLE_NAME,
    ROLE_SOURCE,
    ROLE_TYPE,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import AdminRolesSection from './AdminRolesSection';

vi.mock('@proton/account/organizationRoleDetails/hooks', () => ({ useOrganizationRoleDetails: vi.fn() }));
vi.mock('@proton/account/permissionCatalog/hooks', () => ({ usePermissionCatalog: vi.fn() }));
vi.mock('./RoleHoldersList', () => ({
    __esModule: true,
    default: ({ roleID, source }: { roleID: string; source: ROLE_SOURCE }) => (
        <div>{`Holders of ${roleID} (${source})`}</div>
    ),
}));

const buildDetail = ({
    id,
    name,
    type = ROLE_TYPE.CUSTOM,
    description = null,
    users = 0,
    groups = 0,
    permissions = [],
}: {
    id: string;
    name: string;
    type?: ROLE_TYPE;
    description?: string | null;
    users?: number;
    groups?: number;
    permissions?: string[];
}): OrganizationRoleDetail => ({
    Role: {
        OrganizationRoleID: id,
        OrganizationID: type === ROLE_TYPE.CUSTOM ? 'org' : null,
        Type: type,
        Name: name,
        Description: description,
        Flags: 0,
        CreateTime: 0,
        UpdateTime: 0,
    },
    AssignmentUserCount: users,
    AssignmentGroupCount: groups,
    Permissions: permissions,
});

const owner = buildDetail({
    id: 'owner',
    name: PREDEFINED_ROLE_NAME.OWNER,
    type: ROLE_TYPE.PREDEFINED,
    users: 1,
});
const userAdmin = buildDetail({
    id: 'user-admin',
    name: PREDEFINED_ROLE_NAME.USER_ADMIN,
    type: ROLE_TYPE.PREDEFINED,
});
const helpdesk = buildDetail({
    id: 'helpdesk',
    name: 'Helpdesk',
    description: 'Resets passwords',
    users: 2,
    groups: 1,
    permissions: ['account.user.read', 'account.user.update', 'account.group.read'],
});

const renderSection = (details: OrganizationRoleDetail[] | undefined, loading = false) => {
    vi.mocked(useOrganizationRoleDetails).mockReturnValue([details, loading]);
    vi.mocked(usePermissionCatalog).mockReturnValue([[], false]);
    return render(<AdminRolesSection />);
};

describe('AdminRolesSection', () => {
    it('shows a loader while the roles load', () => {
        renderSection(undefined, true);

        expect(screen.queryByText('Helpdesk')).not.toBeInTheDocument();
    });

    it('lists each role with its translated name, description and counts', () => {
        renderSection([owner, helpdesk]);

        expect(screen.getByText('Organization Admin')).toBeInTheDocument();
        expect(screen.getByText('Helpdesk')).toBeInTheDocument();
        expect(screen.getByText('Resets passwords')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '2 page access' })).toHaveTextContent('2');
        expect(screen.getByRole('button', { name: '1 permission' })).toHaveTextContent('1');
        expect(screen.getByRole('button', { name: '2 users' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '1 group' })).toBeInTheDocument();
    });

    it('locks the predefined roles, not the custom ones', () => {
        renderSection([owner, userAdmin, helpdesk]);

        expect(screen.getAllByText("This role can't be edited")).toHaveLength(2);
    });

    it('greys out a permission count that is zero, without a dropdown', () => {
        renderSection([owner]);

        expect(screen.getByTitle('0 page access')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: '0 page access' })).not.toBeInTheDocument();
    });

    it('leaves out a holder count that is zero', () => {
        renderSection([owner]);

        expect(screen.getByRole('button', { name: '1 user' })).toBeInTheDocument();
        expect(screen.queryByText('0 groups')).not.toBeInTheDocument();
    });

    it('leaves the Assigned to cell empty when nobody holds the role', () => {
        renderSection([userAdmin]);

        expect(screen.queryByText('0 users')).not.toBeInTheDocument();
        expect(screen.queryByText('0 groups')).not.toBeInTheDocument();
    });

    it('lists the permissions by section when a permission count is clicked', () => {
        renderSection([helpdesk]);

        fireEvent.click(screen.getByRole('button', { name: '2 page access' }));

        expect(screen.getByText('User management')).toBeInTheDocument();
        expect(screen.getByText('Users:')).toBeInTheDocument();
        expect(screen.getByText('read, update', { exact: false })).toBeInTheDocument();
    });

    it('lists the holders of the clicked count', () => {
        renderSection([helpdesk]);

        fireEvent.click(screen.getByRole('button', { name: '1 group' }));

        expect(screen.getByText(`Holders of helpdesk (${ROLE_SOURCE.GROUP})`)).toBeInTheDocument();
    });

    it('pages the roles ten at a time', () => {
        const roles = Array.from({ length: 11 }, (_, index) => buildDetail({ id: `${index}`, name: `Role ${index}` }));

        renderSection(roles);

        expect(screen.getByText('Role 9')).toBeInTheDocument();
        expect(screen.queryByText('Role 10')).not.toBeInTheDocument();
    });

    it('shows the permission count out of the catalog total once the catalog is there', () => {
        vi.mocked(useOrganizationRoleDetails).mockReturnValue([[helpdesk], false]);
        vi.mocked(usePermissionCatalog).mockReturnValue([
            [
                { Permission: 'account.user.read', PermissionFlags: 0 as PERMISSION_FLAGS },
                { Permission: 'account.user.update', PermissionFlags: 0 as PERMISSION_FLAGS },
                { Permission: 'account.group.update', PermissionFlags: 0 as PERMISSION_FLAGS },
                { Permission: 'account.role.update', PermissionFlags: PERMISSION_FLAGS.CANNOT_ASSIGN_TO_CUSTOM_ROLE },
            ],
            false,
        ]);

        render(<AdminRolesSection />);

        expect(screen.getByRole('button', { name: '1/3 permissions' })).toHaveTextContent('1/3');
    });
});
