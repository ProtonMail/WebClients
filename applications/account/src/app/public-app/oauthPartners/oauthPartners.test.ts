import type { UnauthenticatedApi } from '@proton/shared/lib/unauthApi/unAuthenticatedApi';

import { type OAuthPartnersCallbackState, handleOAuthPartners } from './oauthPartners';

const mockPersistSession = vi.fn();
vi.mock('@proton/shared/lib/authentication/persistedSessionHelper', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    maybeResumeSessionByUser: async () => undefined,
    persistSession: (...args: unknown[]) => mockPersistSession(...args),
}));
vi.mock('@proton/shared/lib/authentication/getUser', () => ({ getUser: async () => ({ ID: 'user' }) }));

const state: OAuthPartnersCallbackState = { type: 'callback', payload: { token: 'token', uid: 'uid' } };

const signIn = async (ephemeral: boolean) => {
    // Saved when the flow left for the partner
    window.sessionStorage.setItem('oauth-partners', JSON.stringify({ uid: 'uid' }));
    const apiCallback = vi.fn(async () => ({ UID: 'uid' }));
    mockPersistSession.mockResolvedValue({});
    await handleOAuthPartners({
        state,
        unauthenticatedApi: { apiCallback } as unknown as UnauthenticatedApi,
        ephemeral,
    });
    return apiCallback;
};

describe('handleOAuthPartners callback', () => {
    it('asks the API for an ephemeral session, and saves it as one, when the sign-in hands a session to another app', async () => {
        const apiCallback = await signIn(true);
        expect(apiCallback).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.objectContaining({ SSOResponseToken: 'token', Ephemeral: 1 }) })
        );
        expect(mockPersistSession).toHaveBeenCalledWith(expect.objectContaining({ ephemeral: true }));
    });

    it('asks for a normal session otherwise', async () => {
        const apiCallback = await signIn(false);
        expect(apiCallback).toHaveBeenCalledWith(
            expect.objectContaining({ data: expect.not.objectContaining({ Ephemeral: expect.anything() }) })
        );
        expect(mockPersistSession).toHaveBeenCalledWith(expect.objectContaining({ ephemeral: false }));
    });
});
