import type { Member } from '@proton/shared/lib/interfaces/Member';

import { accessMemberThunk } from './memberAccessAction';

vi.mock('./actions', () => ({ getUsableOrganizationKeyThunk: vi.fn(), getOrganizationTokenThunk: vi.fn() }));

describe('accessMemberThunk', () => {
    it('does not unprivatize or sign in as the member while the organization key cannot be used', async () => {
        const api = vi.fn();
        const dispatch = vi.fn(async () => {
            throw new Error('The organization key must be activated first.');
        });

        await expect(
            accessMemberThunk({ member: { ID: 'member-id' } as Member })(dispatch as any, vi.fn(), { api } as any)
        ).rejects.toThrow('The organization key must be activated first.');

        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(api).not.toHaveBeenCalled();
    });
});
