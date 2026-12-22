import { EASY_SWITCH_FEATURES, OAUTH_PROVIDER, OAUTH_TOKEN_ERROR } from '../interface';
import { fetchTokensByFeature } from './fetchTokensByFeature';

const params = { Account: 'me@gmail.com', Features: [EASY_SWITCH_FEATURES.BYOE], Provider: OAUTH_PROVIDER.GOOGLE };

describe('fetchTokensByFeature', () => {
    it('returns the tokens of the API', async () => {
        const api = vi.fn().mockResolvedValue({ Tokens: [{ ID: 'token' }] });

        await expect(fetchTokensByFeature(api, params)).resolves.toEqual([{ ID: 'token' }]);
        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                url: 'oauth-token/v1/tokens/features',
                params,
                silence: [OAUTH_TOKEN_ERROR.INSUFFICIENT_SCOPES],
            })
        );
    });

    it('returns no token when the existing token lacks scopes', async () => {
        const api = vi.fn().mockRejectedValue({
            status: 422,
            data: { Code: OAUTH_TOKEN_ERROR.INSUFFICIENT_SCOPES, Error: 'Additional permissions are required' },
        });

        await expect(fetchTokensByFeature(api, params)).resolves.toEqual([]);
    });

    it('rethrows other errors', async () => {
        const error = { status: 422, data: { Code: 2000, Error: 'Unexpected error' } };
        const api = vi.fn().mockRejectedValue(error);

        await expect(fetchTokensByFeature(api, params)).rejects.toBe(error);
    });
});
