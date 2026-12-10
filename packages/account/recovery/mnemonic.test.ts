import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import { MNEMONIC_STATUS, type User } from '@proton/shared/lib/interfaces/User';

import { selectMnemonicData } from './mnemonic';

const migratedAddresses = [{ Keys: [{ Token: 'token', Signature: 'signature' }] }] as Address[];

const getIsMnemonicAvailable = ({
    Private,
    adminOptional,
    sso = false,
}: {
    Private: 0 | 1;
    adminOptional: boolean | undefined;
    sso?: boolean;
}) => {
    const user = { Private, MnemonicStatus: MNEMONIC_STATUS.ENABLED, Flags: { sso } } as User;
    const organization = (
        adminOptional === undefined ? undefined : { Settings: { AdminOptionalForPasswordChange: adminOptional } }
    ) as OrganizationExtended | undefined;
    const state = {
        user: { value: user },
        userSettings: { value: undefined },
        addresses: { value: migratedAddresses },
        organization: { value: organization },
    } as unknown as Parameters<typeof selectMnemonicData>[0];

    return selectMnemonicData(state).isMnemonicAvailable;
};

describe('selectMnemonicData', () => {
    it('offers the phrase to a private user', () => {
        expect(getIsMnemonicAvailable({ Private: 1, adminOptional: undefined })).toBe(true);
    });

    it('offers the phrase to a member whose organization lets members recover without an administrator', () => {
        expect(getIsMnemonicAvailable({ Private: 0, adminOptional: true })).toBe(true);
    });

    it('doesn’t offer the phrase to a member whose organization requires an administrator', () => {
        expect(getIsMnemonicAvailable({ Private: 0, adminOptional: false })).toBe(false);
        expect(getIsMnemonicAvailable({ Private: 0, adminOptional: undefined })).toBe(false);
    });

    it('doesn’t offer the phrase to an SSO member, who signs in with their identity provider', () => {
        expect(getIsMnemonicAvailable({ Private: 0, adminOptional: true, sso: true })).toBe(false);
    });
});
