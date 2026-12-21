import * as bootstrap from '@proton/account/bootstrap';
import type { ApiWithListener } from '@proton/shared/lib/api/createApi';
import type { AuthenticationStore } from '@proton/shared/lib/authentication/createAuthenticationStore';
import { handleInvalidSession } from '@proton/shared/lib/authentication/logout';

import { bootstrapAccount } from './bootstrapAccount';
import config from './config';

vi.mock('@proton/account/bootstrap', () => {
    class InvalidSessionError extends Error {
        extra = { localID: 1 };
    }

    return { InvalidSessionError, loadSession: vi.fn() };
});

vi.mock('@proton/shared/lib/authentication/logout', () => ({ handleInvalidSession: vi.fn() }));

vi.mock('./lib/storage', () => ({ initStorage: vi.fn() }));

const options = {
    config,
    api: {} as ApiWithListener,
    authentication: {} as AuthenticationStore,
};

const settle = async <T>(promise: Promise<T>) =>
    Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve('pending'), 0))]);

describe('bootstrapAccount', () => {
    beforeEach(() => {
        vi.mocked(bootstrap.loadSession).mockRejectedValue(new bootstrap.InvalidSessionError('Set localID', {}));
    });

    afterEach(() => {
        vi.mocked(handleInvalidSession).mockReset();
        vi.mocked(bootstrap.loadSession).mockReset();
        window.history.replaceState(null, '', '/');
    });

    it('sends an account whose session expired back to account', async () => {
        window.history.replaceState(null, '', '/u/1/');
        expect(await settle(bootstrapAccount(options))).toBe('pending');
        expect(handleInvalidSession).toHaveBeenCalledWith(
            expect.objectContaining({ appName: 'proton-translate', extra: { localID: 1 } })
        );
    });

    it('has account send a reader without accounts back to the same page, signed out', async () => {
        window.history.replaceState(null, '', '/u/1/documents?from=menu');
        void bootstrapAccount(options);
        expect(bootstrap.loadSession).toHaveBeenCalledWith(
            expect.objectContaining({ unauthenticatedReturnUrl: '/documents?from=menu' })
        );
    });

    it('runs signed out for a visitor', async () => {
        expect(await bootstrapAccount(options)).toBeUndefined();
        expect(handleInvalidSession).not.toHaveBeenCalled();
    });
});
