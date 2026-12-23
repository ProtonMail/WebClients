import {
    clearOAuthSession,
    readOAuthCallback,
    readOAuthRedirectState,
    readOAuthSession,
    removeOAuthCallbackParams,
    settleOAuthCallback,
    storeOAuthRedirectState,
} from './useOAuthRedirectFlow.helpers';

const STORAGE_KEY = 'proton:oauth-redirect-state';

describe('useOAuthRedirectFlow helpers', () => {
    beforeEach(() => {
        sessionStorage.clear();
    });

    describe('readOAuthRedirectState', () => {
        it('should return undefined when nothing is stored', () => {
            expect(readOAuthRedirectState()).toBeUndefined();
        });

        it('should return the stored state', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true, redirect: 'proton://done' });

            expect(readOAuthRedirectState()).toEqual({
                uid: 'abc',
                importEmails: true,
                redirect: 'proton://done',
                autoConnect: undefined,
            });
        });

        it('should keep the expected email address of a reconnection', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: false, reconnectAddressID: 'address-id' });

            expect(readOAuthRedirectState()?.reconnectAddressID).toBe('address-id');
        });

        it('should drop an expected email address that is not a string', () => {
            sessionStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({ uid: 'abc', importEmails: false, reconnectAddressID: 42 })
            );

            expect(readOAuthRedirectState()?.reconnectAddressID).toBeUndefined();
        });

        it('should keep the auto connect flag', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true, autoConnect: true });

            expect(readOAuthRedirectState()?.autoConnect).toBe(true);
        });

        it('should drop an auto connect flag that is not a boolean', () => {
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ uid: 'abc', importEmails: true, autoConnect: 'yes' }));

            expect(readOAuthRedirectState()?.autoConnect).toBeUndefined();
        });

        it('should drop a redirect that is not a string', () => {
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ uid: 'abc', importEmails: false, redirect: 42 }));

            expect(readOAuthRedirectState()).toEqual({
                uid: 'abc',
                importEmails: false,
                redirect: undefined,
                autoConnect: undefined,
            });
        });

        it.each([
            ['invalid JSON', '{not json'],
            ['a missing uid', JSON.stringify({ importEmails: true })],
            ['a non-string uid', JSON.stringify({ uid: 1, importEmails: true })],
            ['a non-boolean importEmails', JSON.stringify({ uid: 'abc', importEmails: 'yes' })],
            ['null', 'null'],
        ])('should return undefined for %s', (_, raw) => {
            sessionStorage.setItem(STORAGE_KEY, raw);

            expect(readOAuthRedirectState()).toBeUndefined();
        });
    });

    describe('creationStartedAt', () => {
        it('should be stored and read back', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true, creationStartedAt: 1234 });

            expect(readOAuthRedirectState()?.creationStartedAt).toBe(1234);
        });

        it('should be dropped when it is not a number', () => {
            sessionStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({ uid: 'abc', importEmails: true, creationStartedAt: '1234' })
            );

            expect(readOAuthRedirectState()?.creationStartedAt).toBeUndefined();
        });
    });

    describe('readOAuthCallback', () => {
        it('should return none and keep the stored state on an ordinary page load', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true });

            expect(readOAuthCallback(new URLSearchParams('action=byoe-mobile'))).toEqual({ type: 'none' });
            expect(sessionStorage.getItem(STORAGE_KEY)).not.toBeNull();
        });

        it('should return the code and stored state when state matches', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true, redirect: 'proton://done' });

            expect(readOAuthCallback(new URLSearchParams('code=123&state=abc'))).toEqual({
                type: 'code',
                code: '123',
                state: { uid: 'abc', importEmails: true, redirect: 'proton://done' },
            });
        });

        it('should return error when the user declined', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true });

            expect(readOAuthCallback(new URLSearchParams('error=access_denied&state=abc'))).toEqual({
                type: 'error',
                state: { uid: 'abc', importEmails: true, redirect: undefined, creationStartedAt: undefined },
            });
        });

        it('should return error when state does not match', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true });

            expect(readOAuthCallback(new URLSearchParams('code=123&state=other'))).toEqual({ type: 'error' });
        });

        it('should return error when no state was stored', () => {
            expect(readOAuthCallback(new URLSearchParams('code=123&state=abc'))).toEqual({ type: 'error' });
        });

        it('should return error when state is missing from the callback', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true });

            expect(readOAuthCallback(new URLSearchParams('code=123'))).toEqual({ type: 'error' });
        });

        it('should make the stored state single use', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true });
            const params = new URLSearchParams('code=123&state=abc');

            expect(readOAuthCallback(params).type).toBe('code');
            expect(readOAuthCallback(params)).toEqual({ type: 'error' });
        });

        it('should clear the stored state even when the callback is rejected', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true });

            readOAuthCallback(new URLSearchParams('code=123&state=other'));

            expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
        });

        describe('when the page is loaded again after a callback with a session', () => {
            const state = {
                uid: 'abc',
                importEmails: true,
                autoConnect: true,
                sessionUID: 'session',
                sessionLocalID: 0,
                knownAddressIDs: ['address-1'],
            };
            const readCode = () => {
                storeOAuthRedirectState(state);
                return readOAuthCallback(new URLSearchParams('code=123&state=abc'));
            };

            afterEach(() => {
                vi.useRealTimers();
            });

            it('should resume the connection on a reload, without returning the code again', () => {
                expect(readCode().type).toBe('code');

                expect(readOAuthCallback(new URLSearchParams('action=byoe-mobile'))).toEqual({
                    type: 'resumed',
                    state,
                });
            });

            it('should resume the connection when the same callback is opened again, without using its code', () => {
                readCode();

                expect(readOAuthCallback(new URLSearchParams('code=123&state=abc'))).toEqual({
                    type: 'resumed',
                    state,
                });
            });

            it('keeps the original choices on a repeat callback, without resuming the settled connection', () => {
                readCode();
                settleOAuthCallback();

                expect(readOAuthCallback(new URLSearchParams('action=byoe-mobile'))).toEqual({ type: 'none' });
                expect(readOAuthCallback(new URLSearchParams('code=123&state=abc'))).toEqual({
                    type: 'replayed',
                    state,
                });
            });

            it('should ignore a new code for a used state without consuming a fresh attempt', () => {
                readCode();
                settleOAuthCallback();
                storeOAuthRedirectState({ ...state, uid: 'fresh' });

                expect(readOAuthCallback(new URLSearchParams('code=second-account&state=abc'))).toEqual({
                    type: 'replayed',
                    state,
                });
                expect(readOAuthCallback(new URLSearchParams('code=fresh-code&state=fresh'))).toMatchObject({
                    type: 'code',
                    code: 'fresh-code',
                });
            });

            it('should not resume a connection interrupted more than 30 minutes ago', () => {
                vi.useFakeTimers();
                readCode();
                vi.advanceTimersByTime(30 * 60 * 1000 + 1);

                expect(readOAuthCallback(new URLSearchParams('action=byoe-mobile'))).toEqual({ type: 'none' });
            });

            it('does not restore the choices from an old repeat callback', () => {
                vi.useFakeTimers();
                readCode();
                settleOAuthCallback();
                vi.advanceTimersByTime(30 * 60 * 1000 + 1);

                expect(readOAuthCallback(new URLSearchParams('code=123&state=abc'))).toEqual({ type: 'none' });
            });

            it('should not resume after the user declined, since no connection started', () => {
                storeOAuthRedirectState(state);
                readOAuthCallback(new URLSearchParams('error=access_denied&state=abc'));

                expect(readOAuthCallback(new URLSearchParams('action=byoe-mobile'))).toEqual({ type: 'none' });
            });

            it('should still reject a callback with another state', () => {
                readCode();

                expect(readOAuthCallback(new URLSearchParams('code=456&state=other'))).toEqual({ type: 'error' });
            });

            it('should not resume once the kept session is cleared', () => {
                readCode();
                clearOAuthSession();

                expect(readOAuthCallback(new URLSearchParams('action=byoe-mobile'))).toEqual({ type: 'none' });
            });

            it('should not keep a callback without a session', () => {
                storeOAuthRedirectState({ uid: 'abc', importEmails: true });
                readOAuthCallback(new URLSearchParams('code=123&state=abc'));

                expect(readOAuthCallback(new URLSearchParams('action=byoe-mobile'))).toEqual({ type: 'none' });
            });

            it('should drop known address IDs that are not all strings', () => {
                sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...state, knownAddressIDs: ['address-1', 2] }));
                readOAuthCallback(new URLSearchParams('code=123&state=abc'));

                const resumed = readOAuthCallback(new URLSearchParams('action=byoe-mobile'));
                expect(resumed.type === 'resumed' && resumed.state.knownAddressIDs).toBeUndefined();
            });
        });
    });

    describe('removeOAuthCallbackParams', () => {
        it('should remove the provider params and keep the others', () => {
            const url = new URL(
                'https://account.proton.me/lite?action=byoe-mobile&code=1&state=a&scope=s&authuser=0&prompt=consent&hd=x.com&error=e'
            );

            expect(removeOAuthCallbackParams(url).toString()).toBe('https://account.proton.me/lite?action=byoe-mobile');
        });

        it('should not mutate the given URL', () => {
            const url = new URL('https://account.proton.me/lite?code=1');

            removeOAuthCallbackParams(url);

            expect(url.searchParams.get('code')).toBe('1');
        });
    });

    describe('readOAuthSession', () => {
        it('should return the session when state matches, without consuming it', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true, sessionUID: 'session', sessionLocalID: 3 });

            expect(readOAuthSession(new URLSearchParams('code=1&state=abc'))).toEqual({ UID: 'session', localID: 3 });
            expect(sessionStorage.getItem(STORAGE_KEY)).not.toBeNull();
        });

        it('should keep a local ID of 0', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true, sessionUID: 'session', sessionLocalID: 0 });

            expect(readOAuthSession(new URLSearchParams('code=1&state=abc'))).toEqual({ UID: 'session', localID: 0 });
        });

        it.each([
            ['missing', undefined],
            ['a string', '3'],
            ['not an integer', 1.5],
        ])('should return the UID without a local ID when it is %s', (_, sessionLocalID) => {
            sessionStorage.setItem(
                STORAGE_KEY,
                JSON.stringify({ uid: 'abc', importEmails: true, sessionUID: 'session', sessionLocalID })
            );

            expect(readOAuthSession(new URLSearchParams('code=1&state=abc'))).toEqual({
                UID: 'session',
                localID: undefined,
            });
        });

        it.each([
            ['state mismatch', 'code=1&state=other'],
            ['no state', 'action=byoe-mobile'],
        ])('should return undefined on %s', (_, query) => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true, sessionUID: 'session', sessionLocalID: 3 });

            expect(readOAuthSession(new URLSearchParams(query))).toBeUndefined();
        });

        describe('when the page is reloaded after the callback was read', () => {
            const reloadParams = new URLSearchParams('action=byoe-mobile');
            const storeState = () =>
                storeOAuthRedirectState({ uid: 'abc', importEmails: true, sessionUID: 'session', sessionLocalID: 0 });

            it.each([
                ['a code', 'code=1&state=abc'],
                ['an error', 'error=access_denied&state=abc'],
            ])('should return the session after %s, on every reload', (_, query) => {
                storeState();
                readOAuthCallback(new URLSearchParams(query));

                expect(readOAuthSession(reloadParams)).toEqual({ UID: 'session', localID: 0 });
                expect(readOAuthSession(reloadParams)).toEqual({ UID: 'session', localID: 0 });
            });

            it('should not keep the session of a rejected callback', () => {
                storeState();
                readOAuthCallback(new URLSearchParams('code=1&state=other'));

                expect(readOAuthSession(reloadParams)).toBeUndefined();
            });

            it.each(['code=1', 'code=1&state=other', 'error=access_denied'])(
                'should not return the kept session for the callback %s',
                (query) => {
                    storeState();
                    readOAuthCallback(new URLSearchParams('code=1&state=abc'));

                    expect(readOAuthSession(new URLSearchParams(query))).toBeUndefined();
                }
            );

            it('should return the kept session when the same callback is opened again', () => {
                storeState();
                readOAuthCallback(new URLSearchParams('code=1&state=abc'));

                expect(readOAuthSession(new URLSearchParams('code=1&state=abc'))).toEqual({
                    UID: 'session',
                    localID: 0,
                });
            });

            it('should keep the session for later reloads once the connection settled', () => {
                storeState();
                readOAuthCallback(new URLSearchParams('code=1&state=abc'));
                settleOAuthCallback();

                expect(readOAuthSession(reloadParams)).toEqual({ UID: 'session', localID: 0 });
            });

            it('should return undefined once the session is cleared', () => {
                storeState();
                readOAuthCallback(new URLSearchParams('code=1&state=abc'));
                clearOAuthSession();

                expect(readOAuthSession(reloadParams)).toBeUndefined();
            });

            it.each(['{not json', 'null', JSON.stringify({ UID: 1 })])(
                'should ignore the malformed session %s',
                (raw) => {
                    sessionStorage.setItem('proton:oauth-session', raw);

                    expect(readOAuthSession(reloadParams)).toBeUndefined();
                }
            );
        });

        it('should return undefined when no session was stored', () => {
            storeOAuthRedirectState({ uid: 'abc', importEmails: true });

            expect(readOAuthSession(new URLSearchParams('code=1&state=abc'))).toBeUndefined();
        });
    });
});
