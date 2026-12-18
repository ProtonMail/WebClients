import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { Member } from '@proton/shared/lib/interfaces/Member';

import { changeMemberPassword } from './memberPasswordAction';

vi.mock('./actions', () => ({ getUsableOrganizationKeyThunk: vi.fn() }));

describe('changeMemberPassword', () => {
    it('does not unprivatize or change the member while the organization key cannot be used', async () => {
        const api = vi.fn() as unknown as Api;
        const dispatch = vi.fn(async () => {
            throw new Error('The organization key must be activated first.');
        });

        await expect(
            changeMemberPassword({
                member: { ID: 'member-id' } as Member,
                memberUID: 'member-uid',
                password: 'new-password',
                api,
            })(dispatch as any, vi.fn(), {} as any)
        ).rejects.toThrow('The organization key must be activated first.');

        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(api).not.toHaveBeenCalled();
    });
});
