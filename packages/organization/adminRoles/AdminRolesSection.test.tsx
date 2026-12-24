import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { duplicateOrganizationRole } from '@proton/account/organizationRoleDetails/actions';
import { useOrganizationRoleDetails } from '@proton/account/organizationRoleDetails/hooks';
import { usePermissionCatalog } from '@proton/account/permissionCatalog/hooks';
import { AdminRolesUIState, useAdminRolesUI, useUserPermissions } from '@proton/account/userPermissions/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import {
    type OrganizationRoleDetail,
    PERMISSION_FLAGS,
    type PermissionCatalogEntry,
    PREDEFINED_ROLE_NAME,
    ROLE_SOURCE,
    ROLE_TYPE,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import AdminRolesSection from './AdminRolesSection';

vi.mock('@proton/account/organizationRoleDetails/hooks', () => ({ useOrganizationRoleDetails: vi.fn() }));
vi.mock('@proton/account/permissionCatalog/hooks', () => ({ usePermissionCatalog: vi.fn() }));
vi.mock('@proton/account/userPermissions/hooks', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useUserPermissions: vi.fn(),
    useAdminRolesUI: vi.fn(),
}));
vi.mock('@proton/account/organizationRoleDetails/actions', () => ({
    duplicateOrganizationRole: vi.fn((args) => ({ type: 'duplicate', args })),
    deleteOrganizationRole: vi.fn((roleID) => ({ type: 'delete', roleID })),
}));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({ useDispatch: vi.fn() }));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: vi.fn() }));
vi.mock('./DeleteAdminRoleModal', () => ({
    __esModule: true,
    default: ({ detail, onDelete }: { detail: OrganizationRoleDetail; onDelete: () => Promise<void> }) => (
        <button type="button" onClick={onDelete}>{`Confirm delete of ${detail.Role.Name}`}</button>
    ),
}));
vi.mock('./AdminRoleModal', () => ({
    __esModule: true,
    default: ({
        detail,
        canEdit,
        initialTab,
    }: {
        detail?: OrganizationRoleDetail;
        canEdit: boolean;
        initialTab: string;
    }) => (
        <div>{`Modal for ${detail?.Role.Name ?? 'a new role'} on ${initialTab}${canEdit ? '' : ' (read-only)'}`}</div>
    ),
}));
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

const roleManager = ['account.role.create', 'account.role.delete'];

const dispatch = vi.fn();
const createNotification = vi.fn();

const catalog: PermissionCatalogEntry[] = [
    { Permission: 'account.user.read', PermissionFlags: 0 as PERMISSION_FLAGS },
    { Permission: 'account.user.update', PermissionFlags: 0 as PERMISSION_FLAGS },
    { Permission: 'account.group.update', PermissionFlags: 0 as PERMISSION_FLAGS },
    { Permission: 'account.role.update', PermissionFlags: PERMISSION_FLAGS.CANNOT_ASSIGN_TO_CUSTOM_ROLE },
];

const renderSection = (
    details: OrganizationRoleDetail[] | undefined,
    loading = false,
    {
        catalog,
        actorPermissions = [],
        adminRolesUIState = AdminRolesUIState.Enabled,
    }: {
        catalog?: PermissionCatalogEntry[];
        actorPermissions?: string[];
        adminRolesUIState?: AdminRolesUIState;
    } = {}
) => {
    vi.mocked(useOrganizationRoleDetails).mockReturnValue([details, loading]);
    vi.mocked(usePermissionCatalog).mockReturnValue([catalog ?? [], false]);
    vi.mocked(useUserPermissions).mockReturnValue([{ Permissions: actorPermissions } as any, false]);
    vi.mocked(useAdminRolesUI).mockReturnValue([adminRolesUIState, false]);
    vi.mocked(useDispatch).mockReturnValue(dispatch);
    vi.mocked(useNotifications).mockReturnValue({ createNotification } as any);
    return render(<AdminRolesSection />);
};

// The notification text is JSX, with the role name in bold
const getNotificationText = () => {
    const [notification] = createNotification.mock.calls.at(-1) ?? [];
    return notification && render(notification.text).container.textContent;
};

beforeEach(() => {
    dispatch.mockReset();
    createNotification.mockReset();
});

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
        renderSection([helpdesk], false, { catalog });

        expect(screen.getByRole('button', { name: '1/3 permissions' })).toHaveTextContent('1/3');
    });

    describe('opening the role modal', () => {
        it('offers Add admin role to admins who may create roles', () => {
            const { unmount } = renderSection([helpdesk], false, { actorPermissions: ['account.role.create'] });
            fireEvent.click(screen.getByRole('button', { name: 'Add admin role' }));
            expect(screen.getByText('Modal for a new role on name')).toBeInTheDocument();
            unmount();

            renderSection([helpdesk], false, { actorPermissions: [] });
            expect(screen.queryByRole('button', { name: 'Add admin role' })).not.toBeInTheDocument();
        });

        it('opens any role from its name, read-only when the user may not edit it', () => {
            renderSection([owner, helpdesk], false, {
                actorPermissions: ['account.role.update', ...helpdesk.Permissions],
            });

            fireEvent.click(screen.getByRole('button', { name: 'Organization Admin' }));
            expect(screen.getByText('Modal for Owner on name (read-only)')).toBeInTheDocument();
        });

        it('opens a custom role from Edit in its menu', () => {
            renderSection([helpdesk], false, { actorPermissions: ['account.role.update', ...helpdesk.Permissions] });

            fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
            fireEvent.click(screen.getByText('Edit'));

            expect(screen.getByText('Modal for Helpdesk on name')).toBeInTheDocument();
        });

        it('opens a role on its groups from Assign groups', () => {
            renderSection([userAdmin], false, { actorPermissions: ['account.role.assign'] });

            fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
            fireEvent.click(screen.getByText('Assign groups'));

            expect(screen.getByText('Modal for User Admin on groups (read-only)')).toBeInTheDocument();
        });

        it('offers only Assign users on Organization Admin, which groups cannot hold', () => {
            renderSection([owner], false, { actorPermissions: ['account.role.assign'] });

            fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
            expect(screen.queryByText('Assign groups')).not.toBeInTheDocument();
            fireEvent.click(screen.getByText('Assign users'));

            expect(screen.getByText('Modal for Owner on users (read-only)')).toBeInTheDocument();
        });

        it('opens a custom role on its permissions from Set permission', () => {
            renderSection([helpdesk], false, { actorPermissions: ['account.role.update', ...helpdesk.Permissions] });

            fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
            fireEvent.click(screen.getByText('Set permission'));

            expect(screen.getByText('Modal for Helpdesk on permissions')).toBeInTheDocument();
        });
    });

    describe('row menu', () => {
        const allPermissions = [...roleManager, ...helpdesk.Permissions];

        const openMenu = (index = 0) => fireEvent.click(screen.getAllByRole('button', { name: 'Actions' })[index]);

        it('offers Duplicate and a greyed out Delete on predefined roles, the owner role included', () => {
            for (const role of [owner, userAdmin]) {
                const { unmount } = renderSection([role], false, { catalog, actorPermissions: allPermissions });

                openMenu();
                expect(screen.getByText('Duplicate')).toBeInTheDocument();
                const deleteItem = screen.getByText('Delete').closest('button')!;
                expect(deleteItem).toHaveAttribute('aria-disabled', 'true');

                fireEvent.click(deleteItem);
                expect(screen.queryByText(/Confirm delete of/)).not.toBeInTheDocument();
                unmount();
            }
        });

        it('offers Duplicate and Delete on custom roles', () => {
            renderSection([helpdesk], false, { catalog, actorPermissions: allPermissions });

            openMenu();
            expect(screen.getByText('Duplicate')).toBeInTheDocument();
            expect(screen.getByText('Delete').closest('button')).not.toHaveAttribute('aria-disabled');
        });

        it('hides Duplicate without the catalog', () => {
            renderSection([helpdesk], false, { actorPermissions: allPermissions });

            openMenu();
            expect(screen.queryByText('Duplicate')).not.toBeInTheDocument();
            expect(screen.getByText('Delete')).toBeInTheDocument();
        });

        it('shows no menu without the permissions or when admin roles are disabled', () => {
            const { unmount } = renderSection([helpdesk], false, { catalog, actorPermissions: roleManager });
            expect(screen.queryByRole('button', { name: 'Actions' })).not.toBeInTheDocument();
            unmount();

            renderSection([helpdesk], false, {
                catalog,
                actorPermissions: allPermissions,
                adminRolesUIState: AdminRolesUIState.Disabled,
            });
            expect(screen.queryByRole('button', { name: 'Actions' })).not.toBeInTheDocument();
        });

        it('duplicates the role and names the copy in a notification', async () => {
            dispatch.mockResolvedValue('Copy of Helpdesk');
            renderSection([helpdesk], false, { catalog, actorPermissions: allPermissions });

            openMenu();
            fireEvent.click(screen.getByText('Duplicate'));

            await waitFor(() => expect(getNotificationText()).toBe('Role created'));
            expect(duplicateOrganizationRole).toHaveBeenCalledWith({ detail: helpdesk, catalog });
        });

        it('asks for confirmation before deleting', async () => {
            dispatch.mockResolvedValue(undefined);
            renderSection([helpdesk], false, { catalog, actorPermissions: allPermissions });

            openMenu();
            fireEvent.click(screen.getByText('Delete'));
            fireEvent.click(screen.getByText('Confirm delete of Helpdesk'));

            await waitFor(() => expect(getNotificationText()).toBe('Role deleted'));
            expect(dispatch).toHaveBeenCalledWith({ type: 'delete', roleID: 'helpdesk' });
        });
    });
});
