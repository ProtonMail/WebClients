import { getProtonSubdomainRejection } from './protonSubdomainErrors';

const apiError = (status: number, Code: number, Error: string) => ({
    status,
    data: { Code, Error, Details: {} },
});

describe('getProtonSubdomainRejection', () => {
    it.each([
        ['an invalid name', 422, 2059, 'Use lowercase letters, numbers, and hyphens.'],
        ['a taken or reserved name', 409, 2500, 'That subdomain is taken. Choose a different one.'],
    ])('maps %s to its inline message', (_case, status, code, message) => {
        expect(getProtonSubdomainRejection(apiError(status, code, 'server message'))).toEqual({
            level: 'name',
            message,
        });
    });

    it.each([
        ['NOT_ALLOWED', 2011, 'Number of domains exceeds limit'],
        ['FEATURE_DISABLED', 2032, 'Proton subdomains are not available for your organization'],
    ])('reports %s at organization level with the server message', (_name, code, message) => {
        expect(getProtonSubdomainRejection(apiError(422, code, message))).toEqual({
            level: 'organization',
            message,
        });
    });

    it.each([
        ['a locked organization', apiError(409, 2502, 'Organization is locked')],
        ['a permission error', apiError(403, 2026, 'Permission denied')],
        ['a rate limit', apiError(429, 2028, 'Too many subdomains tested recently')],
    ])('leaves %s to the standard error handling', (_case, error) => {
        expect(getProtonSubdomainRejection(error)).toBeUndefined();
    });

    it('never reports a transport failure as a refusal', () => {
        expect(getProtonSubdomainRejection(new Error('Network error'))).toBeUndefined();
        expect(getProtonSubdomainRejection({ status: 500, data: undefined })).toBeUndefined();
        expect(getProtonSubdomainRejection(undefined)).toBeUndefined();
    });
});
