import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import { OrganizationKeyError } from '@proton/shared/lib/organization/helper';

import { renameInternalAddressThunk } from './renameInternalAddress';

vi.mock('../organizationKey', () => ({ organizationKeyThunk: vi.fn(() => 'organizationKeyThunk') }));
vi.mock('../organizationKey/actions', () => ({
    getUsableOrganizationKeyThunk: vi.fn(() => 'getUsableOrganizationKeyThunk'),
}));

describe('renameInternalAddressThunk', () => {
    it("tells the admin why the organization key can't be used, without renaming the member's address", async () => {
        const api = vi.fn();
        const dispatch = vi.fn(async (action: unknown) => {
            if (action === 'getUsableOrganizationKeyThunk') {
                throw new OrganizationKeyError('Organization key does not exist.');
            }
            return { Key: {} };
        });

        await expect(
            renameInternalAddressThunk({
                member: { ID: 'member', Self: 0 } as Member,
                address: { ID: 'address', Email: 'Jane@example.com' } as Address,
                newEmail: 'jane@example.com',
                localEmail: 'jane',
                displayName: undefined,
            })(dispatch as any, vi.fn(), { api } as unknown as ProtonThunkArguments)
        ).rejects.toThrow('Organization key does not exist.');

        expect(api).not.toHaveBeenCalled();
    });
});
