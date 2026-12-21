import { listPersonalAccessTokensRequest } from './personalAccessToken';

describe('listPersonalAccessTokensRequest', () => {
    it('lists only Lumo keys, expired ones included', () => {
        expect(listPersonalAccessTokensRequest().params).toEqual({ Product: 'lumo', IncludeExpired: 1 });
    });
});
