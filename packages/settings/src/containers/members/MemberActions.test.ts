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
}: {
    impersonationDisabled?: boolean;
    organizationKeyState?: OrganizationKeyState;
    member?: Partial<Member>;
    addresses?: { ID: string; Email: string }[];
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
        expect(getPermissions({ addresses: [] }).canAddFirstAddress).toBeTruthy();
        expect(getPermissions({ addresses: [], member: { SSO: 1 } }).canAddFirstAddress).toBeFalsy();
        expect(
            getPermissions({
                addresses: [],
                organizationKeyState: OrganizationKeyState.Activate,
                member: { Private: MEMBER_PRIVATE.UNREADABLE },
            }).canAddFirstAddress
        ).toBeTruthy();
    });

    it.each([
        OrganizationKeyState.NoKey,
        OrganizationKeyState.Setup,
        OrganizationKeyState.Activate,
        OrganizationKeyState.Inactive,
    ])('hides the actions that need the organization key while it cannot be used (%s)', (state) => {
        const { canLogin, canChangePassword } = getPermissions({ organizationKeyState: state });
        const { canSetupMember } = getPermissions({ organizationKeyState: state, member: memberWithoutKeys });
        const { canAddFirstAddress } = getPermissions({ organizationKeyState: state, addresses: [] });

        expect(canLogin).toBe(false);
        expect(canChangePassword).toBe(false);
        expect(canSetupMember).toBeFalsy();
        expect(canAddFirstAddress).toBeFalsy();
    });
});
