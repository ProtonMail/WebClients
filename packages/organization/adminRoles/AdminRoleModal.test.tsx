import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { useGroupMembers } from '@proton/account/groupMembers/hooks';
import { useGroups } from '@proton/account/groups/hooks';
import { useMembers } from '@proton/account/members/hooks';
import { useOrganizationKey } from '@proton/account/organizationKey/hooks';
import {
    type SaveRoleResult,
    saveOrganizationRole,
} from '@proton/account/organizationRoleDetails/saveOrganizationRole';
import { usePermissionCatalog } from '@proton/account/permissionCatalog/hooks';
import { useUserPermissions } from '@proton/account/userPermissions/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import {
    type OrganizationRoleDetail,
    PERMISSION_FLAGS,
    type PermissionCatalogEntry,
    PREDEFINED_ROLE_NAME,
    ROLE_SOURCE,
    ROLE_TYPE,
    type RoleHolder,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import AdminRoleModal from './AdminRoleModal';
import { AdminRoleModalTab } from './adminRoleModalTab';
import { getAllRoleHolders } from './helpers';

const { handleError } = vi.hoisted(() => ({ handleError: vi.fn() }));

vi.mock('@proton/account/organizationRoleDetails', () => ({
    organizationRoleDetailsThunk: vi.fn(() => ({ type: 'fetch' })),
}));
vi.mock('@proton/account/organizationRoleDetails/saveOrganizationRole', () => ({
    saveOrganizationRole: vi.fn((args) => ({ type: 'save', args })),
}));
vi.mock('@proton/account/groups/hooks', () => ({ useGroups: vi.fn() }));
vi.mock('@proton/account/members/hooks', () => ({ useMembers: vi.fn() }));
vi.mock('@proton/account/organizationKey/hooks', () => ({ useOrganizationKey: vi.fn() }));
vi.mock('@proton/account/groupMembers/hooks', () => ({ useGroupMembers: vi.fn() }));
vi.mock('./helpers', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getAllRoleHolders: vi.fn(),
}));
vi.mock('@proton/account/permissionCatalog/hooks', () => ({ usePermissionCatalog: vi.fn() }));
vi.mock('@proton/account/userPermissions/hooks', () => ({ useUserPermissions: vi.fn() }));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({ useDispatch: vi.fn() }));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: vi.fn() }));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ __esModule: true, default: () => handleError }));

const createNotification = vi.fn();
const onClose = vi.fn();

const buildDetail = (id: string, name: string, type = ROLE_TYPE.CUSTOM): OrganizationRoleDetail => ({
    Role: {
        OrganizationRoleID: id,
        OrganizationID: type === ROLE_TYPE.CUSTOM ? 'org' : null,
        Type: type,
        Name: name,
        Description: type === ROLE_TYPE.CUSTOM ? 'Resets passwords' : null,
        Flags: 0,
        CreateTime: 0,
        UpdateTime: 0,
    },
    AssignmentUserCount: 0,
    AssignmentGroupCount: 0,
    Permissions: ['account.user.read'],
});

const helpdesk = buildDetail('helpdesk', 'Helpdesk');

const catalog: PermissionCatalogEntry[] = [
    { Permission: 'account.user.read', PermissionFlags: 0 as PERMISSION_FLAGS },
    { Permission: 'account.user.update', PermissionFlags: PERMISSION_FLAGS.REQUIRES_ORG_KEY },
    { Permission: 'account.group.read', PermissionFlags: 0 as PERMISSION_FLAGS },
    { Permission: 'account.user_key.update', PermissionFlags: PERMISSION_FLAGS.REQUIRES_ORG_KEY },
];
const allPermissions = catalog.map(({ Permission }) => Permission);

const group = (ID: string, Name: string, MemberCount: number) =>
    ({ ID, Name, Address: { Email: `${Name.toLowerCase().replace(' ', '.')}@example.com` }, MemberCount }) as any;
const itTeam = group('it', 'IT team', 2);
const passTeam = group('pass', 'Pass team', 12);

const groupHolder = ({ ID, Name, MemberCount }: { ID: string; Name: string; MemberCount: number }): RoleHolder => ({
    Source: ROLE_SOURCE.GROUP,
    SourceID: ID,
    SourceDisplayName: Name,
    SourceEmail: null,
    SourceGroupMemberCount: MemberCount,
});
const owner = buildDetail('owner', PREDEFINED_ROLE_NAME.OWNER, ROLE_TYPE.PREDEFINED);

const noChanges = { add: [], remove: [], keep: [] };

/** What the modal asked to save */
const getSaved = () => vi.mocked(saveOrganizationRole).mock.calls.at(-1)?.[0];

const member = (ID: string, Name: string, Email: string, extra = {}) =>
    ({ ID, Name, Addresses: [{ Email }], ...extra }) as any;
const me = member('me', 'Me Admin', 'me@example.com', { Self: 1 });
const aaron = member('aaron', 'Aaron Johnson', 'aaron@example.com');
const bella = member('bella', 'Bella White', 'bella@example.com');
const ethan = member('ethan', 'Ethan Lee', 'ethan@example.com');
// Invited by magic link and not set up yet
const dana = member('dana', 'Dana Invited', 'dana@example.com', { Unprivatization: { State: 0 } });

const allMembers = [me, aaron, bella, ethan, dana];

const userHolder = ({
    ID,
    Name,
    Addresses,
}: {
    ID: string;
    Name: string;
    Addresses: { Email: string }[];
}): RoleHolder => ({
    Source: ROLE_SOURCE.USER,
    SourceID: ID,
    SourceDisplayName: Name,
    SourceEmail: Addresses[0].Email,
    SourceGroupMemberCount: null,
});

let rerenderModal: () => void;
let unmountModal: () => void;

/** `dispatch` answers the role list for fetches and `onSave` for the save. */
const renderModal = ({
    detail,
    canEdit = true,
    canAssign = true,
    holders = [],
    actorRoles = [],
    list = [owner, helpdesk],
    onSave = () => Promise.resolve({ status: 'saved', failedIDs: [], errors: [] }),
    roleCatalog = catalog,
    membersLoaded = true,
    groupMembersLoaded = true,
    initialTab,
}: {
    detail?: OrganizationRoleDetail;
    canEdit?: boolean;
    canAssign?: boolean;
    holders?: RoleHolder[];
    actorRoles?: unknown[];
    list?: OrganizationRoleDetail[];
    onSave?: () => Promise<SaveRoleResult>;
    roleCatalog?: PermissionCatalogEntry[];
    membersLoaded?: boolean;
    groupMembersLoaded?: boolean;
    initialTab?: AdminRoleModalTab;
}) => {
    vi.mocked(useMembers).mockReturnValue(membersLoaded ? [allMembers, false] : [undefined, true]);
    vi.mocked(useOrganizationKey).mockReturnValue([{ privateKey: {} } as any, false]);
    // IT team: Ethan, and Aaron who also holds the role directly
    vi.mocked(useGroupMembers).mockReturnValue([
        groupMembersLoaded
            ? ({
                  g1: { ID: 'g1', Email: 'ethan@example.com', Type: 0 },
                  g2: { ID: 'g2', Email: 'aaron@example.com', Type: 0 },
              } as any)
            : undefined,
        !groupMembersLoaded,
    ]);
    vi.mocked(useGroups).mockReturnValue([[itTeam, passTeam], false]);
    vi.mocked(getAllRoleHolders).mockResolvedValue(holders);
    vi.mocked(usePermissionCatalog).mockReturnValue([roleCatalog, false]);
    vi.mocked(useUserPermissions).mockReturnValue([{ Permissions: allPermissions, Roles: actorRoles } as any, false]);
    const dispatch = vi.fn((action: any): any => {
        if (typeof action === 'function') {
            return action(dispatch, vi.fn(), { api: vi.fn() });
        }
        return action.type === 'fetch' ? Promise.resolve(list) : onSave();
    });
    vi.mocked(useDispatch).mockReturnValue(dispatch as any);
    vi.mocked(useNotifications).mockReturnValue({ createNotification } as any);
    const getModal = () => (
        <AdminRoleModal
            detail={detail}
            canEdit={canEdit}
            canAssign={canAssign}
            initialTab={initialTab}
            open
            onClose={onClose}
            onExit={vi.fn()}
        />
    );
    const { rerender, unmount } = render(getModal());
    unmountModal = unmount;
    rerenderModal = () => rerender(getModal());
    return dispatch;
};

const getNameInput = () => screen.getByLabelText('Role name');

const getAreaSwitch = (area: string) => screen.getByRole('checkbox', { name: area });

/** Areas share the labels of their permissions, so each is found in its area. */
const getPermission = (area: string, label: string) =>
    within(screen.getByRole('group', { name: area })).getByRole('checkbox', { name: label });

const inviteGroup = async (search: string, name: string) => {
    const input = await screen.findByLabelText('Invite groups');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: search } });
    fireEvent.click(await screen.findByText(name));
};

beforeAll(() => {
    // jsdom has no scrollIntoView, which an invalid form submit calls to show the first error
    Element.prototype.scrollIntoView = vi.fn();
});

beforeEach(() => {
    vi.clearAllMocks();
});

describe('AdminRoleModal', () => {
    it('creates a role and closes', async () => {
        renderModal({});

        expect(screen.getByText('Create admin role')).toBeInTheDocument();
        fireEvent.change(getNameInput(), { target: { value: ' Pass Admin ' } });
        fireEvent.change(screen.getByLabelText('Role description'), { target: { value: 'Runs Pass' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(getSaved()).toEqual({
            current: undefined,
            canEdit: true,
            fields: { name: ' Pass Admin ', description: 'Runs Pass', permissions: [] },
            groups: noChanges,
            users: noChanges,
            catalog,
        });
        expect(createNotification).toHaveBeenCalledWith({ text: 'Role created' });
    });

    it('loads the members and groups only for their tabs', async () => {
        renderModal({ detail: helpdesk });

        await waitFor(() => expect(getNameInput()).toHaveValue('Helpdesk'));
        expect(useMembers).not.toHaveBeenCalled();
        expect(useGroups).not.toHaveBeenCalled();
    });

    it('requires a name', async () => {
        const dispatch = renderModal({});

        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('This field is required')).toBeInTheDocument();
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('rejects names the backend refuses', async () => {
        const dispatch = renderModal({});

        fireEvent.change(getNameInput(), { target: { value: 'Pass-Admin' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('Use only letters, digits and single spaces between words')).toBeInTheDocument();
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('shows a name that is taken on the field and stays open', async () => {
        renderModal({ onSave: () => Promise.resolve({ status: 'nameTaken', removed: false }) });

        fireEvent.change(getNameInput(), { target: { value: 'helpdesk' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        expect(await screen.findByText('Role name already taken')).toBeInTheDocument();
        expect(handleError).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('shows the error of a role that could not be saved and stays open', async () => {
        const error = new Error('Offline');
        renderModal({ onSave: () => Promise.resolve({ status: 'failed', removed: false, error }) });

        fireEvent.change(getNameInput(), { target: { value: 'Pass Admin' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(handleError).toHaveBeenCalledWith(error));
        expect(onClose).not.toHaveBeenCalled();
    });

    it('edits the role as it is now, keeping its permissions', async () => {
        const fresh = { ...helpdesk, Permissions: ['account.user.read', 'account.user.update'] };
        renderModal({ detail: helpdesk, list: [owner, fresh] });

        expect(screen.getByText('Edit admin role')).toBeInTheDocument();
        await waitFor(() => expect(getNameInput()).toHaveValue('Helpdesk'));
        expect(screen.getByLabelText('Role description')).toHaveValue('Resets passwords');

        fireEvent.change(screen.getByLabelText('Role description'), { target: { value: 'Resets passwords and keys' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(getSaved()).toMatchObject({
            current: fresh,
            fields: {
                name: 'Helpdesk',
                description: 'Resets passwords and keys',
                permissions: ['account.user.read', 'account.user.update'],
            },
        });
        expect(createNotification).toHaveBeenCalledWith({ text: 'Role updated' });
    });

    it.each([true, false])('says who keeps the role, whether the user may assign it or not (%s)', async (canAssign) => {
        renderModal({ detail: helpdesk, canAssign, holders: [groupHolder(itTeam)] });

        await waitFor(() => expect(getNameInput()).toHaveValue('Helpdesk'));
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(getSaved()).toMatchObject({ groups: { add: [], remove: [], keep: ['it'] }, users: noChanges });
    });

    it('closes when the role no longer exists', async () => {
        renderModal({ detail: helpdesk, list: [owner] });

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(createNotification).toHaveBeenCalledWith({ type: 'error', text: 'This role no longer exists' });
    });

    it('ignores a load that fails after the modal is gone, so it does not close the next one', async () => {
        renderModal({ detail: helpdesk, list: [] });
        unmountModal();
        await act(async () => {});

        expect(onClose).not.toHaveBeenCalled();
        expect(createNotification).not.toHaveBeenCalled();
    });

    it('stays open while saving', async () => {
        let finishSave: (result: SaveRoleResult) => void = () => {};
        renderModal({
            onSave: () =>
                new Promise((resolve) => {
                    finishSave = resolve;
                }),
        });

        fireEvent.change(getNameInput(), { target: { value: 'Pass Admin' } });
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(saveOrganizationRole).toHaveBeenCalled());
        fireEvent.click(screen.getByTestId('modal:close'));
        expect(onClose).not.toHaveBeenCalled();

        await act(async () => finishSave({ status: 'saved', failedIDs: [], errors: [] }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('shows a role the user may not edit read-only', async () => {
        renderModal({ detail: owner, canEdit: false, canAssign: false });

        await waitFor(() => expect(getNameInput()).toHaveValue('Organization Admin'));
        expect(getNameInput()).toBeDisabled();
        expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
        expect(screen.getByLabelText('Role description')).toBeDisabled();
    });

    describe('Permissions tab', () => {
        const openUserManagement = async () => {
            fireEvent.click(await screen.findByText('User management'));
        };

        it('opens on the tab asked for and saves the ticked permissions', async () => {
            renderModal({ detail: helpdesk, initialTab: AdminRoleModalTab.Permissions });
            await openUserManagement();

            expect(getAreaSwitch('Users')).toBeChecked();
            fireEvent.click(getAreaSwitch('Groups'));
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));

            await waitFor(() => expect(onClose).toHaveBeenCalled());
            expect(getSaved()?.fields.permissions).toEqual(['account.user.read', 'account.group.read']);
        });

        it('greys out the actions of an area until its switch is on, also for areas without read', async () => {
            renderModal({ detail: helpdesk, initialTab: AdminRoleModalTab.Permissions });
            await openUserManagement();

            // User keys only has update: its switch turns that on, and the checkbox waits for the switch
            const userKeysUpdate = getPermission('User keys', 'update');
            expect(userKeysUpdate).toBeDisabled();
            fireEvent.click(getAreaSwitch('User keys'));
            expect(userKeysUpdate).toBeEnabled();
            expect(userKeysUpdate).toBeChecked();
            // Groups has read: its update isn't in this catalog, so check Users, whose switch is on
            expect(getPermission('Users', 'update')).toBeEnabled();
        });

        it('warns when the edit adds a sensitive permission', async () => {
            renderModal({ detail: helpdesk, initialTab: AdminRoleModalTab.Permissions });
            await openUserManagement();

            expect(screen.queryByText('This role will have access to sensitive permissions.')).not.toBeInTheDocument();
            fireEvent.click(getPermission('Users', 'update'));
            expect(screen.getByText('This role will have access to sensitive permissions.')).toBeInTheDocument();
        });

        it('keeps the permissions read-only without the catalog', async () => {
            renderModal({ detail: helpdesk, initialTab: AdminRoleModalTab.Permissions, roleCatalog: [] });
            await openUserManagement();

            expect(getAreaSwitch('Users')).toBeDisabled();
        });

        it('shows the matching areas when searching', async () => {
            renderModal({ detail: helpdesk, initialTab: AdminRoleModalTab.Permissions });
            await screen.findByText('User management');

            fireEvent.change(screen.getByPlaceholderText('Search permissions'), { target: { value: 'groups' } });

            // The search is debounced, then opens the sections that match
            expect(await screen.findByRole('group', { name: 'Groups' })).toBeInTheDocument();
            expect(screen.queryByRole('group', { name: 'Users' })).not.toBeInTheDocument();
        });
    });

    describe('Groups tab', () => {
        const userAdmin = buildDetail('user-admin', PREDEFINED_ROLE_NAME.USER_ADMIN, ROLE_TYPE.PREDEFINED);

        it('lists the groups holding the role and saves the added and removed ones', async () => {
            renderModal({ detail: helpdesk, initialTab: AdminRoleModalTab.Groups, holders: [groupHolder(itTeam)] });

            expect(await screen.findByText('IT team')).toBeInTheDocument();
            expect(screen.getByText('2 members')).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'Remove IT team' }));
            await inviteGroup('pass', 'Pass team');
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));

            await waitFor(() => expect(onClose).toHaveBeenCalled());
            expect(getSaved()).toMatchObject({ groups: { add: ['pass'], remove: ['it'] }, users: noChanges });
            expect(createNotification).toHaveBeenCalledWith({ text: 'Role updated' });
        });

        it('names the groups that could not lose the role', async () => {
            renderModal({
                detail: helpdesk,
                initialTab: AdminRoleModalTab.Groups,
                holders: [groupHolder(itTeam)],
                onSave: () =>
                    Promise.resolve({ status: 'removalFailed', failedIDs: ['it'], errors: [new Error('Failed')] }),
            });

            fireEvent.click(await screen.findByRole('button', { name: 'Remove IT team' }));
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));

            await waitFor(() =>
                expect(createNotification).toHaveBeenCalledWith({
                    type: 'error',
                    text: 'The role could not be removed from IT team',
                })
            );
            expect(onClose).toHaveBeenCalled();
        });

        it('does not remove the groups again when a retry follows their removal', async () => {
            const onSave = vi
                .fn<() => Promise<SaveRoleResult>>()
                .mockResolvedValueOnce({ status: 'failed', removed: true, error: new Error('Offline') })
                .mockResolvedValueOnce({ status: 'saved', failedIDs: [], errors: [] });
            renderModal({
                detail: helpdesk,
                initialTab: AdminRoleModalTab.Groups,
                holders: [groupHolder(itTeam)],
                onSave,
            });

            fireEvent.click(await screen.findByRole('button', { name: 'Remove IT team' }));
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
            await waitFor(() => expect(handleError).toHaveBeenCalled());
            expect(getSaved()?.groups).toEqual({ add: [], remove: ['it'], keep: [] });

            await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));
            await waitFor(() => expect(onClose).toHaveBeenCalled());
            expect(getSaved()?.groups).toEqual(noChanges);
        });

        it('names the groups that could not get the role', async () => {
            renderModal({
                detail: helpdesk,
                initialTab: AdminRoleModalTab.Groups,
                onSave: () => Promise.resolve({ status: 'saved', failedIDs: ['pass'], errors: [new Error('Failed')] }),
            });

            await inviteGroup('pass', 'Pass team');
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));

            await waitFor(() =>
                expect(createNotification).toHaveBeenCalledWith({
                    type: 'error',
                    text: 'The role could not be updated for Pass team',
                })
            );
        });

        it('assigns a predefined role to groups without editing the role', async () => {
            renderModal({ detail: userAdmin, list: [userAdmin], canEdit: false, initialTab: AdminRoleModalTab.Groups });

            await inviteGroup('IT', 'IT team');
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));

            await waitFor(() => expect(onClose).toHaveBeenCalled());
            expect(getSaved()).toMatchObject({ canEdit: false, groups: { add: ['it'], remove: [] } });
        });

        it('has no Groups tab for Organization Admin, so nothing to save for those who may not assign it', async () => {
            // The assign permission alone isn't enough to assign Organization Admin to users
            renderModal({ detail: owner, canEdit: false, canAssign: true });

            await waitFor(() => expect(getNameInput()).toHaveValue('Organization Admin'));
            expect(screen.queryByText('Groups')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
        });

        it('shows the groups read-only without the assign permission', async () => {
            renderModal({
                detail: helpdesk,
                canAssign: false,
                initialTab: AdminRoleModalTab.Groups,
                holders: [groupHolder(itTeam)],
            });

            expect(await screen.findByText('IT team')).toBeInTheDocument();
            expect(screen.queryByLabelText('Invite groups')).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Remove IT team' })).not.toBeInTheDocument();
        });
    });

    describe('Users tab', () => {
        const inviteUser = async (search: string, name: string) => {
            const input = await screen.findByLabelText('Invite people');
            fireEvent.focus(input);
            fireEvent.change(input, { target: { value: search } });
            fireEvent.click(await screen.findByText(name));
        };

        it('lists direct holders, with the current user not removable', async () => {
            renderModal({
                detail: helpdesk,
                initialTab: AdminRoleModalTab.Users,
                holders: [userHolder(me), userHolder(aaron)],
            });

            expect(await screen.findByText('Aaron Johnson')).toBeInTheDocument();
            expect(screen.getByText('Me Admin')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Remove Aaron Johnson' })).toBeEnabled();
            expect(screen.queryByRole('button', { name: 'Remove Me Admin' })).not.toBeInTheDocument();
        });

        it('saves the added and removed users', async () => {
            renderModal({ detail: helpdesk, initialTab: AdminRoleModalTab.Users, holders: [userHolder(aaron)] });

            fireEvent.click(await screen.findByRole('button', { name: 'Remove Aaron Johnson' }));
            await inviteUser('bella', 'Bella White');
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));

            await waitFor(() => expect(onClose).toHaveBeenCalled());
            expect(getSaved()).toMatchObject({ groups: noChanges, users: { add: ['bella'], remove: ['aaron'] } });
        });

        it('never offers the current user', async () => {
            renderModal({ detail: helpdesk, initialTab: AdminRoleModalTab.Users });

            const input = await screen.findByLabelText('Invite people');
            fireEvent.focus(input);
            fireEvent.change(input, { target: { value: 'admin' } });

            await waitFor(() => expect(screen.queryByText('Me Admin')).not.toBeInTheDocument());
        });

        it('never offers a user whose invitation is still pending', async () => {
            renderModal({ detail: helpdesk, initialTab: AdminRoleModalTab.Users });

            const input = await screen.findByLabelText('Invite people');
            fireEvent.focus(input);
            fireEvent.change(input, { target: { value: 'a' } });

            expect(await screen.findByText('Aaron Johnson')).toBeInTheDocument();
            expect(screen.queryByText('Dana Invited')).not.toBeInTheDocument();
        });

        it('shows the members of its groups, who hold the role through them', async () => {
            renderModal({
                detail: helpdesk,
                initialTab: AdminRoleModalTab.Users,
                holders: [userHolder(aaron), groupHolder(itTeam)],
            });

            // The group opens on its members
            fireEvent.click(await screen.findByText('IT team'));
            expect(await screen.findByText('Ethan Lee')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Ethan Lee has this role through IT team' })).toBeDisabled();
            // Aaron holds it directly too, so only shows once
            expect(screen.getAllByText('Aaron Johnson')).toHaveLength(1);
        });

        it('shows a group once the organization members load after its own', async () => {
            renderModal({
                detail: helpdesk,
                initialTab: AdminRoleModalTab.Users,
                holders: [groupHolder(itTeam)],
                membersLoaded: false,
            });
            await waitFor(() => expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled());
            expect(screen.queryByLabelText('Invite people')).not.toBeInTheDocument();

            vi.mocked(useMembers).mockReturnValue([allMembers, false]);
            rerenderModal();

            fireEvent.click(await screen.findByText('IT team'));
            expect(screen.getByText('Ethan Lee')).toBeInTheDocument();
        });

        it('still lists a group whose members are not available', async () => {
            renderModal({
                detail: helpdesk,
                initialTab: AdminRoleModalTab.Users,
                holders: [groupHolder(itTeam)],
                groupMembersLoaded: false,
            });

            expect((await screen.findByText('IT team')).closest('button')).toBeDisabled();
            expect(screen.getByText('2 members')).toBeInTheDocument();
        });

        it('names the users that could not get the role', async () => {
            renderModal({
                detail: helpdesk,
                initialTab: AdminRoleModalTab.Users,
                onSave: () => Promise.resolve({ status: 'saved', failedIDs: ['bella'], errors: [new Error('Failed')] }),
            });

            await inviteUser('bella', 'Bella White');
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));

            await waitFor(() =>
                expect(createNotification).toHaveBeenCalledWith({
                    type: 'error',
                    text: 'The role could not be updated for Bella White',
                })
            );
        });

        it('lets only an Organization Admin with the organization key assign Organization Admin', async () => {
            renderModal({
                detail: owner,
                list: [owner],
                canEdit: false,
                initialTab: AdminRoleModalTab.Users,
                holders: [userHolder(me)],
            });
            expect(await screen.findByText('Me Admin')).toBeInTheDocument();
            expect(screen.queryByLabelText('Invite people')).not.toBeInTheDocument();
        });

        it('assigns Organization Admin when the current user may', async () => {
            renderModal({
                detail: owner,
                list: [owner],
                canEdit: false,
                initialTab: AdminRoleModalTab.Users,
                actorRoles: [owner.Role],
            });

            await inviteUser('bella', 'Bella White');
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));

            await waitFor(() => expect(onClose).toHaveBeenCalled());
            expect(getSaved()).toMatchObject({ current: owner, users: { add: ['bella'], remove: [] } });
        });
    });
});
