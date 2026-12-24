import type { JSX } from 'react';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { editMember } from '@proton/account/members/editMember';
import type * as RoleHelpers from '@proton/account/organizationRoles/helpers';
import { AdminRolesUIState } from '@proton/account/userPermissions/hooks';
import { MEMBER_PRIVATE, MEMBER_ROLE } from '@proton/shared/lib/constants';
import type { EnhancedMember, MemberUnprivatization } from '@proton/shared/lib/interfaces/Member';
import { MemberUnprivatizationState } from '@proton/shared/lib/interfaces/Member';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import type { CachedOrganizationKey } from '@proton/shared/lib/interfaces/OrganizationKey';
import type { OrganizationRole, RoleAssignment } from '@proton/shared/lib/interfaces/OrganizationRole';
import { PREDEFINED_ROLE_NAME, ROLE_SOURCE, ROLE_TYPE } from '@proton/shared/lib/interfaces/OrganizationRole';

import SubUserEditModal from './SubUserEditModal';

vi.mock('@proton/atoms/Portal/Portal', () => import('@proton/atoms/testing/Portal'));

vi.mock('@proton/account/members/editMember', async () => ({
    ...(await vi.importActual('@proton/account/members/editMember')),
    editMember: vi.fn(() => ({ type: 'editMember' })),
}));

vi.mock('@proton/account/members', async () => ({
    ...(await vi.importActual('@proton/account/members')),
    getMemberAddresses: vi.fn(() => ({ type: 'getMemberAddresses' })),
}));

const mockDefaultDispatch = async ({ type }: { type: string }) => {
    if (type === 'editMember') {
        return { member: undefined, diff: false };
    }
};
const { mockDispatch, mockCreateNotification } = vi.hoisted(() => ({
    mockDispatch: vi.fn(),
    mockCreateNotification: vi.fn(),
}));
mockDispatch.mockImplementation(mockDefaultDispatch);
vi.mock('@proton/redux-shared-store/sharedProvider', async () => ({
    ...(await vi.importActual('@proton/redux-shared-store/sharedProvider')),
    useDispatch: () => mockDispatch,
}));

let mockAdminRolesUI = AdminRolesUIState.Enabled;
let mockCanUpdateUsers = true;
let mockActorRoles: OrganizationRole[] = [];
vi.mock('@proton/account/userPermissions/hooks', async () => {
    const actual: any = await vi.importActual('@proton/account/userPermissions/hooks');
    return {
        ...actual,
        useAdminRolesUI: () => [mockAdminRolesUI, false],
        useUserPermissions: () => [
            { Roles: mockActorRoles, permissions: { 'account.user.update': mockCanUpdateUsers } },
        ],
    };
});

const mockOwnerRole: OrganizationRole = {
    OrganizationRoleID: 'owner-role',
    OrganizationID: 'organization',
    Type: ROLE_TYPE.PREDEFINED,
    Name: PREDEFINED_ROLE_NAME.OWNER,
    Description: null,
    Flags: 0,
    CreateTime: 0,
    UpdateTime: 0,
};
const mockUserAdminRole: OrganizationRole = {
    ...mockOwnerRole,
    OrganizationRoleID: 'user-admin-role',
    Type: ROLE_TYPE.PREDEFINED,
    Name: PREDEFINED_ROLE_NAME.USER_ADMIN,
};
vi.mock('@proton/account/organizationRoles/hooks', async () => {
    const { isOrgKeyRequired } = await vi.importActual<typeof RoleHelpers>('@proton/account/organizationRoles/helpers');
    return {
        useOrganizationRoles: () => [[mockOwnerRole, mockUserAdminRole], false],
        useRolesRequireOrgKey: (roles: OrganizationRole[]) => roles.some(isOrgKeyRequired),
        useAssignableRoleIDs: () => ({ assignableRoleIDs: undefined, isLoading: false }),
    };
});

let mockIsSelf = true;
vi.mock('@proton/account/user/hooks', async () => ({
    ...(await vi.importActual('@proton/account/user/hooks')),
    useUser: () => [{ isSelf: mockIsSelf }, false],
}));

const defaultOrganization = { MaxVPN: 0, MaxAI: 0, MaxLumo: 0 } as Organization;
let mockOrganization = defaultOrganization;
vi.mock('@proton/account/organization/hooks', () => ({
    useOrganization: () => [mockOrganization],
}));
let mockOrganizationKey: CachedOrganizationKey | undefined;
vi.mock('@proton/account/organizationKey/hooks', () => ({
    useOrganizationKey: () => [mockOrganizationKey],
}));
const passwordlessOrganizationKey = {
    Key: { Passwordless: true },
    privateKey: {},
    publicKey: {},
} as CachedOrganizationKey;
vi.mock('@proton/features/useFeature', () => ({
    __esModule: true,
    default: () => ({ feature: undefined, loading: false }),
}));
vi.mock('@proton/byoe/src/hooks/useBYOEFeatureStatus', () => ({
    __esModule: true,
    default: () => [false],
}));
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));
vi.mock('@proton/app-context/useSilentApi', () => ({
    useSilentApi: () => vi.fn(),
}));
vi.mock('@proton/components/hooks/useSpotlightOnFeature', () => ({
    __esModule: true,
    default: () => ({ show: false, onDisplayed: vi.fn(), onClose: vi.fn() }),
}));
vi.mock('@proton/organization/members/rolesAndPermissions/AdminRolesSpotlight', () => ({
    __esModule: true,
    default: ({ children }: { children: JSX.Element }) => children,
}));

const getRoleAssignment = (Role: OrganizationRole): RoleAssignment => ({
    OrganizationID: 'organization',
    AssignmentTime: 0,
    Role,
    Source: ROLE_SOURCE.USER,
    SourceID: 'member',
    SourceGroupName: null,
});

const getMember = (member: Partial<EnhancedMember>) =>
    ({
        ID: 'member',
        Name: 'admin',
        Role: MEMBER_ROLE.ORGANIZATION_ADMIN,
        Private: MEMBER_PRIVATE.READABLE,
        MaxSpace: 0,
        MaxVPN: 0,
        NumAI: 0,
        NumLumo: 0,
        Self: 0,
        SSO: 0,
        Unprivatization: null,
        addressState: 'partial',
        roleState: 'full',
        UserOrganizationRoles: [],
        requiresOrgKeyPromotion: false,
        requiresOrgKeyDemotion: false,
        hasScheduledOrgKeyDemotion: false,
        ...member,
    }) as EnhancedMember;

const onClose = vi.fn();

const renderModal = (member: EnhancedMember) => {
    const getModal = (member: EnhancedMember) => (
        <SubUserEditModal
            open
            onClose={onClose}
            member={member}
            aiSeatsRemaining={false}
            lumoSeatsRemaining={false}
            allowLumoConfiguration={false}
        />
    );
    const { rerender } = render(getModal(member));
    return { rerender: (member: EnhancedMember) => rerender(getModal(member)) };
};

const save = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
};

describe('SubUserEditModal', () => {
    afterEach(() => {
        vi.clearAllMocks();
        mockDispatch.mockImplementation(mockDefaultDispatch);
        mockOrganizationKey = undefined;
        mockOrganization = defaultOrganization;
        mockAdminRolesUI = AdminRolesUIState.Enabled;
        mockCanUpdateUsers = true;
        mockActorRoles = [];
        mockIsSelf = true;
    });

    describe('without the AdminRoles entitlement', () => {
        beforeEach(() => {
            mockAdminRolesUI = AdminRolesUIState.Disabled;
        });

        const openRoles = () => fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));

        it('replaces User Admin with Organization Admin in a single save', async () => {
            mockActorRoles = [mockOwnerRole];
            mockOrganizationKey = passwordlessOrganizationKey;
            renderModal(getMember({ UserOrganizationRoles: [getRoleAssignment(mockUserAdminRole)] }));

            openRoles();
            fireEvent.click(screen.getByLabelText('User Admin'));
            fireEvent.click(screen.getByLabelText('Organization Admin'));
            await save();

            expect(editMember).toHaveBeenCalledTimes(1);
            expect(editMember).toHaveBeenCalledWith(expect.objectContaining({ roleIds: new Set(['owner-role']) }));
        });

        it('allows removing a direct role missing from the catalog, but locks new and inherited roles', async () => {
            const customRole = {
                ...mockOwnerRole,
                Type: ROLE_TYPE.CUSTOM,
                Name: 'Support',
                OrganizationRoleID: 'support',
            };
            renderModal(
                getMember({
                    UserOrganizationRoles: [
                        getRoleAssignment(customRole),
                        {
                            ...getRoleAssignment(mockUserAdminRole),
                            Source: ROLE_SOURCE.GROUP,
                            SourceGroupName: 'Staff',
                        },
                    ],
                })
            );

            openRoles();
            expect(screen.getByLabelText(/User Admin/)).toBeDisabled();
            expect(screen.getByLabelText('Organization Admin')).toBeDisabled();
            expect(screen.getByLabelText('Support')).toBeChecked();
            fireEvent.click(screen.getByLabelText('Support'));
            await save();

            expect(editMember).toHaveBeenCalledWith(expect.objectContaining({ roleIds: new Set(['user-admin-role']) }));
        });

        it('skips role changes after undoing a removal', async () => {
            renderModal(getMember({ UserOrganizationRoles: [getRoleAssignment(mockUserAdminRole)] }));
            openRoles();
            fireEvent.click(screen.getByLabelText('User Admin'));
            fireEvent.click(screen.getByLabelText('User Admin'));
            await save();
            expect(editMember).toHaveBeenCalledWith(expect.objectContaining({ roleIds: undefined }));
        });

        it('locks unassigned delegated roles and requires the organization key to grant Owner', () => {
            mockActorRoles = [mockOwnerRole];
            renderModal(getMember({}));
            openRoles();
            expect(screen.getByLabelText('User Admin')).toBeDisabled();
            expect(screen.getByLabelText('Organization Admin')).toBeDisabled();
        });

        it.each([
            { Self: 1, canUpdate: true },
            { Self: 0, canUpdate: false },
        ])('locks all roles for Self=$Self and account.user.update=$canUpdate', ({ Self, canUpdate }) => {
            mockActorRoles = [mockOwnerRole];
            mockOrganizationKey = passwordlessOrganizationKey;
            mockCanUpdateUsers = canUpdate;
            renderModal(getMember({ Self, UserOrganizationRoles: [getRoleAssignment(mockUserAdminRole)] }));
            openRoles();
            expect(screen.getByLabelText('User Admin')).toBeDisabled();
            expect(screen.getByLabelText('Organization Admin')).toBeDisabled();
        });
    });

    it.each([
        { Self: 1, description: 'self' },
        { Self: 0, description: 'another member' },
    ])('does not submit roles that loaded after opening for $description', async ({ Self }) => {
        const { rerender } = renderModal(getMember({ Self, roleState: 'pending' }));
        rerender(getMember({ Self, roleState: 'full', UserOrganizationRoles: [getRoleAssignment(mockOwnerRole)] }));

        await save();

        expect(editMember).toHaveBeenCalledWith(expect.objectContaining({ roleIds: undefined }));
    });

    it('submits an added role together with the existing ones', async () => {
        renderModal(getMember({ UserOrganizationRoles: [getRoleAssignment(mockOwnerRole)] }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));
        fireEvent.click(screen.getByLabelText('User Admin'));
        await save();

        expect(editMember).toHaveBeenCalledWith(
            expect.objectContaining({ roleIds: new Set(['owner-role', 'user-admin-role']) })
        );
    });

    it('disables role selection while the form is being submitted', async () => {
        let finishEditMember = () => {};
        mockDispatch.mockImplementation(({ type }) => {
            if (type === 'editMember') {
                return new Promise((resolve) => {
                    finishEditMember = () => resolve({ member: undefined, diff: true });
                });
            }
            return mockDefaultDispatch({ type });
        });
        renderModal(getMember({ UserOrganizationRoles: [getRoleAssignment(mockOwnerRole)] }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));
        fireEvent.click(screen.getByLabelText('User Admin'));
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));

        await waitFor(() => expect(editMember).toHaveBeenCalled());
        expect(screen.getByLabelText('User Admin')).toBeDisabled();

        finishEditMember();
        await waitFor(() => expect(onClose).toHaveBeenCalled());
    });

    it('disables role selection until the member roles have loaded', () => {
        const { rerender } = renderModal(getMember({ roleState: 'pending' }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));
        expect(screen.getByLabelText('User Admin')).toBeDisabled();

        rerender(getMember({ roleState: 'full' }));
        expect(screen.getByLabelText('User Admin')).toBeEnabled();
    });

    it('explains why a role assigned by a group is disabled', () => {
        const groupRole: RoleAssignment = {
            ...getRoleAssignment(mockUserAdminRole),
            Source: ROLE_SOURCE.GROUP,
            SourceGroupName: 'Engineering',
        };
        renderModal(getMember({ UserOrganizationRoles: [groupRole] }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));

        expect(screen.getByLabelText(/User Admin/)).toBeDisabled();
        expect(
            screen.getByRole('button', {
                name: 'More info: Assigned by a group. Remove the user from the group to change this role',
            })
        ).toBeInTheDocument();
    });

    it('does not explain a role assigned directly', () => {
        renderModal(getMember({ UserOrganizationRoles: [getRoleAssignment(mockUserAdminRole)] }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));

        expect(screen.getByLabelText('User Admin')).toBeEnabled();
        expect(screen.queryByRole('button', { name: /Assigned by a group/ })).not.toBeInTheDocument();
    });

    it('explains that the Organization Admin role is locked while signed in as another user', () => {
        mockIsSelf = false;
        mockActorRoles = [mockOwnerRole];
        renderModal(getMember({ UserOrganizationRoles: [getRoleAssignment(mockOwnerRole)] }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));

        expect(screen.getByLabelText('Organization Admin')).toBeDisabled();
        expect(screen.getByLabelText('User Admin')).toBeEnabled();
        expect(
            screen.getByText(
                "You can't change the Organization Admin role while signed in as another user. Sign in to your own account to change it."
            )
        ).toBeInTheDocument();
    });

    it('does not explain the signed in as another user lock in an own session', () => {
        mockActorRoles = [mockOwnerRole];
        renderModal(getMember({}));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));

        expect(screen.queryByText(/while signed in as another user/)).not.toBeInTheDocument();
    });

    it('does not explain the signed in as another user lock without the Organization Admin role', () => {
        mockIsSelf = false;
        mockActorRoles = [mockUserAdminRole];
        renderModal(getMember({ UserOrganizationRoles: [getRoleAssignment(mockOwnerRole)] }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));

        expect(screen.getByLabelText('Organization Admin')).toBeDisabled();
        expect(screen.queryByText(/while signed in as another user/)).not.toBeInTheDocument();
    });

    it('does not explain the signed in as another user lock when the organization key is loaded', () => {
        mockIsSelf = false;
        mockActorRoles = [mockOwnerRole];
        mockOrganizationKey = passwordlessOrganizationKey;
        renderModal(getMember({ UserOrganizationRoles: [getRoleAssignment(mockOwnerRole)] }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));

        expect(screen.getByLabelText('Organization Admin')).toBeEnabled();
        expect(screen.queryByText(/while signed in as another user/)).not.toBeInTheDocument();
    });

    it('explains the own roles lock to a User Admin editing their own member', () => {
        mockActorRoles = [mockUserAdminRole];
        renderModal(getMember({ Self: 1, UserOrganizationRoles: [getRoleAssignment(mockUserAdminRole)] }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));

        expect(screen.getByLabelText('Organization Admin')).toBeDisabled();
        expect(screen.getByLabelText('User Admin')).toBeDisabled();
        expect(
            screen.getByText("You can't change your own roles. Ask another admin to change them.")
        ).toBeInTheDocument();
    });

    it('explains the own roles lock over the signed in as another user lock when editing self', () => {
        mockIsSelf = false;
        mockActorRoles = [mockOwnerRole];
        renderModal(getMember({ Self: 1, UserOrganizationRoles: [getRoleAssignment(mockOwnerRole)] }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));

        expect(screen.getByLabelText('Organization Admin')).toBeDisabled();
        expect(screen.getByLabelText('User Admin')).toBeDisabled();
        expect(
            screen.getByText("You can't change your own roles. Ask another admin to change them.")
        ).toBeInTheDocument();
        expect(screen.queryByText(/while signed in as another user/)).not.toBeInTheDocument();
    });

    it('disables role selection when the member roles failed to load', () => {
        renderModal(getMember({ roleState: 'rejected' }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));

        expect(screen.getByLabelText('User Admin')).toBeDisabled();
    });

    it('disables save while edited member roles reload, then submits the removal', async () => {
        const roles = [getRoleAssignment(mockOwnerRole), getRoleAssignment(mockUserAdminRole)];
        const { rerender } = renderModal(getMember({ UserOrganizationRoles: roles }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));
        fireEvent.click(screen.getByLabelText('User Admin'));
        rerender(getMember({ roleState: 'initial' }));
        expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();

        rerender(getMember({ UserOrganizationRoles: roles }));
        await save();

        expect(editMember).toHaveBeenCalledWith(
            expect.objectContaining({
                member: expect.objectContaining({ UserOrganizationRoles: roles }),
                roleIds: new Set(['owner-role']),
            })
        );
    });

    it('saves without the edited roles when the member roles fail to reload', async () => {
        const roles = [getRoleAssignment(mockOwnerRole), getRoleAssignment(mockUserAdminRole)];
        const { rerender } = renderModal(getMember({ UserOrganizationRoles: roles }));

        fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));
        fireEvent.click(screen.getByLabelText('User Admin'));
        rerender(getMember({ roleState: 'rejected' }));
        expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();

        await save();

        expect(editMember).toHaveBeenCalledWith(expect.objectContaining({ roleIds: undefined }));
        expect(mockCreateNotification).toHaveBeenCalledWith({
            type: 'error',
            text: "Role changes were not saved because the user's roles could not be loaded.",
        });
    });

    describe('with a passwordless organization key', () => {
        beforeEach(() => {
            mockOrganizationKey = passwordlessOrganizationKey;
        });

        it('explains that an SSO member without keys gets administrator rights at the next sign in', () => {
            renderModal(getMember({ Role: MEMBER_ROLE.ORGANIZATION_MEMBER, SSO: 1 }));

            fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));
            fireEvent.click(screen.getByLabelText('User Admin'));

            expect(
                screen.getByText('This user gets administrator rights the next time they sign in.')
            ).toBeInTheDocument();
        });

        it('explains the next sign in while the admin invitation of an SSO member is pending', () => {
            const pendingAdminInvitation = {
                State: MemberUnprivatizationState.Pending,
                InvitationData: JSON.stringify({ Address: 'user@example.com', Revision: 1, Admin: true }),
            } as MemberUnprivatization;
            renderModal(
                getMember({ Role: MEMBER_ROLE.ORGANIZATION_MEMBER, SSO: 1, Unprivatization: pendingAdminInvitation })
            );

            fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));

            expect(
                screen.getByText('This user gets administrator rights the next time they sign in.')
            ).toBeInTheDocument();
        });

        it('does not explain the next sign in for an SSO member with keys', () => {
            renderModal(getMember({ Role: MEMBER_ROLE.ORGANIZATION_MEMBER, SSO: 1, PublicKey: 'public-key' }));

            fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));
            fireEvent.click(screen.getByLabelText('User Admin'));

            expect(
                screen.queryByText('This user gets administrator rights the next time they sign in.')
            ).not.toBeInTheDocument();
        });

        it('explains the next sign in when the organization disabled the backup password', () => {
            mockOrganization = {
                ...defaultOrganization,
                Settings: { SSOBackupPasswordDisabled: true },
            } as Organization;
            renderModal(getMember({ Role: MEMBER_ROLE.ORGANIZATION_MEMBER, SSO: 1 }));

            fireEvent.click(screen.getByRole('tab', { name: 'Roles and permissions' }));
            fireEvent.click(screen.getByLabelText('User Admin'));

            expect(
                screen.getByText('This user gets administrator rights the next time they sign in.')
            ).toBeInTheDocument();
        });
    });
});
