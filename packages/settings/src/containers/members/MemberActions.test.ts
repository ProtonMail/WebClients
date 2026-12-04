import { APPS, MEMBER_PRIVATE } from '@proton/shared/lib/constants';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import { MEMBER_STATE } from '@proton/shared/lib/interfaces/Member';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { OrgPermissions } from '@proton/shared/lib/interfaces/UserPermission';
import { type OrganizationKeyInfo, OrganizationKeyState } from '@proton/shared/lib/organization/helper';

import { getMemberPermissions } from './MemberActions';

// A non-private member whose keys the admin still has to set up
const memberWithoutKeys = { PublicKey: '', Keys: [] } as Partial<Member>;

const getPermissions = ({
    impersonationDisabled = false,
    organizationKeyState = OrganizationKeyState.Active,
    member,
    addresses = [{ ID: 'address-id', Email: 'member@example.com' }],
    allowAdditionalAddresses = true,
}: {
    impersonationDisabled?: boolean;
    organizationKeyState?: OrganizationKeyState;
    member?: Partial<Member>;
    addresses?: { ID: string; Email: string }[];
    allowAdditionalAddresses?: boolean;
}) =>
    getMemberPermissions({
        permissions: { 'account.user.update': true } as unknown as OrgPermissions,
        appName: APPS.PROTONACCOUNT,
        user: { isSelf: true, isAdmin: true } as UserModel,
        member: {
            Self: 0,
            State: MEMBER_STATE.STATUS_ENABLED,
            Private: MEMBER_PRIVATE.READABLE,
            PublicKey: 'public-key',
            Keys: [{ ID: 'key-id' }],
            SSO: 0,
            ...member,
        } as Member,
        addresses: addresses as Parameters<typeof getMemberPermissions>[0]['addresses'],
        organization: { RequiresKey: 1, HasKeys: 1 } as Organization,
        organizationKeyInfo: { state: organizationKeyState } as OrganizationKeyInfo,
        disableMemberSignIn: false,
        impersonationDisabled,
        backupPasswordDisabled: false,
        ssoDomainsSet: new Set(),
        isOwner: true,
        allowAdditionalAddresses,
    });

describe('getMemberPermissions', () => {
    it('allows signing in as and changing the password of a non-private member', () => {
        const { canLogin, canChangePassword } = getPermissions({ impersonationDisabled: false });

        expect(canLogin).toBe(true);
        expect(canChangePassword).toBe(true);
    });

    it('hides signing in as and changing the password when the organization disabled impersonation', () => {
        const { canLogin, canChangePassword } = getPermissions({ impersonationDisabled: true });

        expect(canLogin).toBe(false);
        expect(canChangePassword).toBe(false);
    });

    it('allows activating a member without keys', () => {
        expect(getPermissions({ member: memberWithoutKeys }).canSetupMember).toBeTruthy();
    });

    it('adds an address to a member without one, to a non-private member only with a usable organization key', () => {
        expect(getPermissions({ addresses: [] }).canAddAddress).toBeTruthy();
        expect(getPermissions({ addresses: [], member: { SSO: 1 } }).canAddAddress).toBeFalsy();
        expect(
            getPermissions({
                addresses: [],
                organizationKeyState: OrganizationKeyState.Activate,
                member: { Private: MEMBER_PRIVATE.UNREADABLE },
            }).canAddAddress
        ).toBeTruthy();
    });

    it('adds a further address only when the plan allows more addresses', () => {
        expect(getPermissions({}).canAddAddress).toBeTruthy();
        expect(getPermissions({ allowAdditionalAddresses: false }).canAddAddress).toBeFalsy();
        expect(getPermissions({ addresses: [], allowAdditionalAddresses: false }).canAddAddress).toBeTruthy();
    });

    it('adds no address to an invited member, whom the API refuses until they accept', () => {
        const invited = { State: MEMBER_STATE.STATUS_INVITED };

        expect(getPermissions({ member: invited }).canAddAddress).toBeFalsy();
        expect(getPermissions({ member: invited, addresses: [] }).canAddAddress).toBeFalsy();
    });

    it.each([
        OrganizationKeyState.NoKey,
        OrganizationKeyState.Setup,
        OrganizationKeyState.Activate,
        OrganizationKeyState.Inactive,
    ])('hides the actions that need the organization key while it cannot be used (%s)', (state) => {
        const { canLogin, canChangePassword } = getPermissions({ organizationKeyState: state });
        const { canSetupMember } = getPermissions({ organizationKeyState: state, member: memberWithoutKeys });
        const { canAddAddress } = getPermissions({ organizationKeyState: state, addresses: [] });

        expect(canLogin).toBe(false);
        expect(canChangePassword).toBe(false);
        expect(canSetupMember).toBeFalsy();
        expect(canAddAddress).toBeFalsy();
    });
});

describe('getMemberPermissions canChangeSSOEmail', () => {
    const getCanChangeSSOEmail = ({
        sso,
        scim,
        canUpdate,
        self = false,
    }: {
        sso: boolean;
        scim: boolean;
        canUpdate: boolean;
        self?: boolean;
    }) =>
        getMemberPermissions({
            permissions: { 'account.user.update': canUpdate } as OrgPermissions,
            appName: APPS.PROTONACCOUNT,
            user: { isSelf: true } as UserModel,
            member: { SSO: sso ? 1 : 0, Self: self ? 1 : 0 } as Member,
            addresses: [],
            organization: { IsScimEnabled: scim } as Organization,
            organizationKeyInfo: { state: OrganizationKeyState.Active } as OrganizationKeyInfo,
            disableMemberSignIn: false,
            impersonationDisabled: false,
            backupPasswordDisabled: false,
            ssoDomainsSet: new Set(),
            isOwner: true,
            allowAdditionalAddresses: true,
        }).canChangeSSOEmail;

    it('allows changing the email of an SSO member', () => {
        expect(getCanChangeSSOEmail({ sso: true, scim: false, canUpdate: true })).toBe(true);
    });

    it('hides the action for a member who is not SSO', () => {
        expect(getCanChangeSSOEmail({ sso: false, scim: false, canUpdate: true })).toBe(false);
    });

    it('hides the action when SCIM manages the users', () => {
        expect(getCanChangeSSOEmail({ sso: true, scim: true, canUpdate: true })).toBe(false);
    });

    it('hides the action without permission to update users', () => {
        expect(getCanChangeSSOEmail({ sso: true, scim: false, canUpdate: false })).toBe(false);
    });

    it("hides the action on the admin's own account", () => {
        expect(getCanChangeSSOEmail({ sso: true, scim: false, canUpdate: true, self: true })).toBe(false);
    });
});
