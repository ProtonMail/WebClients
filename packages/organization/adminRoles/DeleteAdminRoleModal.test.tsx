import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useGetGroupMembers } from '@proton/account/groupMembers/hooks';
import { useMembers } from '@proton/account/members/hooks';
import type { GroupMember } from '@proton/shared/lib/interfaces/GroupMember';
import {
    type OrganizationRoleDetail,
    ROLE_SOURCE,
    ROLE_TYPE,
    type RoleHolder,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import DeleteAdminRoleModal from './DeleteAdminRoleModal';
import { getAllRoleHolders } from './helpers';

vi.mock('@proton/app-context/useApi', () => ({ useApi: () => vi.fn() }));
vi.mock('@proton/account/groupMembers/hooks', () => ({ useGetGroupMembers: vi.fn() }));
vi.mock('@proton/account/members/hooks', () => ({ useMembers: vi.fn() }));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ __esModule: true, default: () => vi.fn() }));
vi.mock('./helpers', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getAllRoleHolders: vi.fn(),
}));

const buildDetail = (users: number, groups: number): OrganizationRoleDetail => ({
    Role: {
        OrganizationRoleID: 'helpdesk',
        OrganizationID: 'org',
        Type: ROLE_TYPE.CUSTOM,
        Name: 'Helpdesk',
        Description: null,
        Flags: 0,
        CreateTime: 0,
        UpdateTime: 0,
    },
    AssignmentUserCount: users,
    AssignmentGroupCount: groups,
    Permissions: [],
});

const user = (id: string, name: string, email: string): RoleHolder => ({
    Source: ROLE_SOURCE.USER,
    SourceID: id,
    SourceDisplayName: name,
    SourceEmail: email,
    SourceGroupMemberCount: null,
});

const group = (id: string, name: string, count: number): RoleHolder => ({
    Source: ROLE_SOURCE.GROUP,
    SourceID: id,
    SourceDisplayName: name,
    SourceEmail: null,
    SourceGroupMemberCount: count,
});

const groupMember = (id: string, addressID: string, email: string) =>
    ({ ID: id, AddressID: addressID, Email: email }) as GroupMember;

const renderModal = (detail: OrganizationRoleDetail, onDelete = vi.fn().mockResolvedValue(undefined)) => {
    const onClose = vi.fn();
    render(<DeleteAdminRoleModal detail={detail} onDelete={onDelete} open onClose={onClose} onExit={vi.fn()} />);
    return { onClose, onDelete };
};

beforeEach(() => {
    vi.mocked(getAllRoleHolders).mockReset();
    vi.mocked(useMembers).mockReturnValue([
        [{ Name: 'Charlotte Brown', Addresses: [{ ID: 'address-charlotte' }] }] as any,
        false,
    ]);
});

describe('DeleteAdminRoleModal', () => {
    it('asks for a plain confirmation when nobody holds the role', async () => {
        vi.mocked(useGetGroupMembers).mockReturnValue(vi.fn());
        const { onDelete, onClose } = renderModal(buildDetail(0, 0));

        expect(screen.getByText('Delete admin role?')).toBeInTheDocument();
        expect(getAllRoleHolders).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(onDelete).toHaveBeenCalled();
    });

    it('lists the users and the groups with their members, counting each user once', async () => {
        vi.mocked(getAllRoleHolders).mockResolvedValue([
            user('aaron', 'Aaron Johnson', 'aaron@example.com'),
            group('it', 'IT team', 2),
            group('support', 'Support', 1),
        ]);
        const charlotte = groupMember('m1', 'address-charlotte', 'charlotte@example.com');
        vi.mocked(useGetGroupMembers).mockReturnValue(
            vi.fn(async (groupID?: string) =>
                groupID === 'it'
                    ? { m1: charlotte, m2: groupMember('m2', 'address-ethan', 'ethan@example.com') }
                    : { m3: { ...charlotte, ID: 'm3' } }
            ) as any
        );

        renderModal(buildDetail(1, 2));

        // Sections start closed, as in the prototype
        expect(await screen.findByText('Assigned directly')).toBeInTheDocument();
        expect(screen.getByText('Aaron Johnson').closest('[aria-hidden="true"]')).not.toBeNull();

        fireEvent.click(screen.getByText('Assigned directly'));
        fireEvent.click(screen.getByText('2 groups'));
        fireEvent.click(screen.getByText('IT team'));
        fireEvent.click(screen.getByText('Support'));

        expect(screen.getByText('Aaron Johnson').closest('[aria-hidden="true"]')).toBeNull();
        expect(screen.getByText('aaron@example.com')).toBeInTheDocument();
        expect(screen.getByText('2 groups')).toBeInTheDocument();
        expect(screen.getByText('With 2 users assigned to the role via a group')).toBeInTheDocument();
        expect(screen.getByText('IT team')).toBeInTheDocument();
        expect(screen.getAllByText('Charlotte Brown')).toHaveLength(2);
        // A member without an organization account shows its email only
        expect(screen.getByText('ethan@example.com')).toBeInTheDocument();
    });

    it('keeps Delete disabled while the holders load', async () => {
        vi.mocked(getAllRoleHolders).mockReturnValue(new Promise(() => {}));
        vi.mocked(useGetGroupMembers).mockReturnValue(vi.fn());

        renderModal(buildDetail(1, 0));

        expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    });

    it('stays open when the deletion fails', async () => {
        vi.mocked(useGetGroupMembers).mockReturnValue(vi.fn());
        const { onClose, onDelete } = renderModal(buildDetail(0, 0), vi.fn().mockRejectedValue(new Error('failed')));

        fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

        await waitFor(() => expect(onDelete).toHaveBeenCalled());
        expect(onClose).not.toHaveBeenCalled();
    });
});
