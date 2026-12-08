import { APPS } from '../../lib/constants';
import type { Address } from '../../lib/interfaces/Address';
import type { Api } from '../../lib/interfaces/Api';
import type { User } from '../../lib/interfaces/User';
import { handleAddressGeneration } from '../../lib/keys/setupAddress';

describe('handleAddressGeneration', () => {
    it('refuses to set up keys without the login password, before creating anything', async () => {
        const api = vi.fn() as unknown as Api;

        await expect(
            handleAddressGeneration({
                username: 'name',
                domain: 'proton.me',
                setup: { mode: 'ask' },
                preAuthKTVerify: vi.fn(),
                api,
                productParam: APPS.PROTONMAIL,
                user: { Name: '' } as User,
                addresses: [] as Address[],
            })
        ).rejects.toThrow('Login password required to setup keys');
        expect(api).not.toHaveBeenCalled();
    });
});
