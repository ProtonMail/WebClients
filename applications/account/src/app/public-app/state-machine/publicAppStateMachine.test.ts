// @vitest-environment jsdom
import { createActor, fromCallback, fromPromise, waitFor } from 'xstate';

import type { PersistedSession } from '@proton/shared/lib/authentication/SessionInterface';
import { getToAppName } from '@proton/shared/lib/authentication/apps';
import { InvalidPersistentSessionError } from '@proton/shared/lib/authentication/error';
import type {
    ActiveSession,
    GetActiveSessionsResult,
    ResumedSessionResult,
} from '@proton/shared/lib/authentication/persistedSessionHelper';
import { APPS, CLIENT_TYPES } from '@proton/shared/lib/constants';

import { ACCOUNT_PATHS } from '../../accountPaths';
import { type ProduceForkData, SSOType } from '../actions/forkInterface';
import type { ForkSignIn, LoginLocationState, LoginOutcome, LoginResult, LoginStep } from '../actions/interface';
import type { AuthSession } from '../authSession';
import { ExternalSSOFlow } from '../fork/ExternalSSOConsumer';
import { AuthType } from '../sign-in/auth/interface';
import type { ResolvedSession } from './publicAppActors';
import {
    type ConsentState,
    getPublicAppPaths,
    publicAppStateMachine,
    selectBlocking,
    selectClientType,
    selectIsSignInForAnotherApp,
    selectLoggingIn,
    selectSessionsFailed,
    selectSignInPath,
    selectSigningInLocalID,
    selectToAppName,
    selectToOAuthName,
} from './publicAppStateMachine';
import { requireCrypto, runLogin, runLoginRequest } from './runLogin';

const getActiveSession = (LocalID: number, persisted: Partial<PersistedSession> = {}) =>
    ({ remote: { LocalID }, persisted }) as unknown as ActiveSession;

/** What went wrong in a machine a test started, whatever the test checks. */
const machineProblems: string[] = [];

afterEach(() => {
    expect(machineProblems.splice(0)).toEqual([]);
});

const start = ({
    pathname,
    initialSessionsLength = 1,
    initialSessions = Array.from({ length: initialSessionsLength }, (_, localID) => ({ localID }) as PersistedSession),
    forkState = null,
    resolve = () => Promise.reject(new Error('unexpected resolve')),
    login = () => Promise.reject(new Error('unexpected login')),
    fetchSessions = () => Promise.reject(new Error('unexpected sessions request')),
    resumeSession = () => Promise.reject(new Error('unexpected resume')),
    signOut = () => Promise.reject(new Error('unexpected sign-out')),
    produceFork = () => Promise.reject(new Error('unexpected fork')),
    loadCrypto = () => Promise.resolve(),
    startFlags = () => Promise.resolve(),
}: {
    pathname: string;
    initialSessionsLength?: number;
    initialSessions?: PersistedSession[];
    forkState?: ProduceForkData | null;
    resolve?: () => Promise<ResolvedSession>;
    login?: (input: { session: AuthSession }) => Promise<LoginStep>;
    fetchSessions?: () => Promise<GetActiveSessionsResult>;
    resumeSession?: (localID: number) => Promise<ResumedSessionResult>;
    signOut?: (input: { sessions: ActiveSession[]; clearDeviceRecovery: boolean }) => Promise<void>;
    produceFork?: (input: ForkSignIn) => Promise<LoginResult>;
    loadCrypto?: () => Promise<void>;
    startFlags?: () => Promise<void>;
}) => {
    const followLoginResult = vi.fn();
    const replaceLocation = vi.fn();
    const pushLocation = vi.fn();
    const saveFork = vi.fn();
    const forgetFork = vi.fn();
    const reportLogin = vi.fn();
    /** As the actors do: a step that signs in to a fork produces it, up to its first page. */
    const getOutcome = async (step: LoginStep): Promise<LoginOutcome> => {
        if (step.type === 'load-app-switcher') {
            throw new Error('unexpected app switcher');
        }
        if (step.type !== 'produce-fork') {
            return { loginResult: step };
        }
        const forkSignIn = { ...step.payload, completedInterruptions: [] };
        return { loginResult: await produceFork(forkSignIn), forkSignIn };
    };
    const actor = createActor(
        publicAppStateMachine.provide({
            actors: {
                resolve: fromPromise(resolve),
                login: fromPromise(async ({ input }) => getOutcome(await login(input))),
                fetchSessions: fromPromise(fetchSessions),
                resumeSession: fromPromise(({ input }) => resumeSession(input)),
                signOut: fromPromise(({ input }) => signOut(input)),
                produceFork: fromPromise(async ({ input: { forkSignIn } }) => ({
                    loginResult: await produceFork(forkSignIn),
                    forkSignIn,
                })),
                watchLanguage: fromCallback(() => {}),
                loadCrypto: fromPromise(loadCrypto),
                startFlags: fromPromise(startFlags),
            },
            actions: {
                followLoginResult: (_, { result }) => followLoginResult(result),
                replaceLocation: (_, { path }) => replaceLocation(path),
                pushLocation: (_, { path }) => pushLocation(path),
                saveFork: (_, { fork, interruptions }) => saveFork(fork, interruptions),
                forgetFork,
                reportLogin,
            },
        }),
        {
            input: {
                location: { pathname, search: '', hash: '', state: undefined, localePrefix: '' },
                initialSessions,
                savedFork: forkState && { fork: forkState, interruptions: undefined },
            },
        }
    ).start();
    actor.subscribe({
        next: (snapshot) => {
            const awaitingAnswer = snapshot.matches({ page: { ready: { fork: 'awaitingAnswer' } } });
            const hasForkSignIn = snapshot.context.forkSignIn !== undefined;
            if (snapshot.matches({ page: 'ready' }) && awaitingAnswer !== hasForkSignIn) {
                machineProblems.push(`awaiting a fork's answer: ${awaitingAnswer}, with its sign-in: ${hasForkSignIn}`);
            }
        },
        error: (error) => machineProblems.push(`stopped: ${error}`),
    });
    return { actor, followLoginResult, replaceLocation, pushLocation, saveFork, forgetFork, reportLogin };
};

describe('publicAppStateMachine', () => {
    it('is ready right away without persisted sessions', () => {
        const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0 });
        expect(actor.getSnapshot().matches({ page: 'ready' })).toBe(true);
        expect(selectBlocking(actor.getSnapshot())).toBe(false);
    });

    it('resumes the sessions on a sign-in route and keeps a result that needs input', async () => {
        const loginResult: LoginResult = { type: 'sessions-switcher', location: ACCOUNT_PATHS.SWITCH, payload: null };
        const { actor, followLoginResult, reportLogin } = start({
            pathname: ACCOUNT_PATHS.LOGIN,
            resolve: async () => ({ forkState: null, sessions: [], loginResult }),
        });
        await waitFor(actor, (state) => state.matches({ page: 'ready' }));
        expect(actor.getSnapshot().context).toMatchObject({ activeSessions: [], locationState: loginResult });
        expect(followLoginResult).toHaveBeenCalledWith(loginResult);
        expect(reportLogin).not.toHaveBeenCalled();
    });

    it('keeps loading while a finished login redirects', async () => {
        const loginResult: LoginResult = { type: 'done', payload: { url: new URL('https://mail.proton.me') } };
        const { actor, followLoginResult, reportLogin, replaceLocation } = start({
            pathname: '/',
            resolve: async () => ({ forkState: null, sessions: [], loginResult }),
        });
        await waitFor(actor, (state) => state.matches({ page: 'redirecting' }));
        expect(selectBlocking(actor.getSnapshot())).toBe(true);
        expect(actor.getSnapshot().context.locationState).toBeNull();
        expect(followLoginResult).toHaveBeenCalledWith(loginResult);
        expect(reportLogin).toHaveBeenCalledTimes(1);

        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        expect(actor.getSnapshot().matches({ page: 'ready' })).toBe(true);
        expect(selectBlocking(actor.getSnapshot())).toBe(false);
        // Rather than the page it left, which the login is done with
        expect(replaceLocation).toHaveBeenCalledWith(expect.stringMatching(/\/switch$/));
    });

    it('shows the error of a failed fork, and forgets the saved fork so a reload does not fail again', async () => {
        const { actor, forgetFork } = start({
            pathname: ACCOUNT_PATHS.DESKTOP_SIGN_IN,
            resolve: () => Promise.reject(new Error('Invalid app specified')),
        });
        await waitFor(actor, (state) => state.matches({ page: 'failed' }));
        expect(actor.getSnapshot().context.errorMessage).toBe('Invalid app specified');
        expect(forgetFork).toHaveBeenCalledTimes(1);
    });

    it('keeps the saved fork when the page fails to open on a connection issue, so a reload can try again', async () => {
        const error = Object.assign(new Error('Servers are unreachable'), { name: 'OfflineError' });
        const { actor, forgetFork } = start({
            pathname: ACCOUNT_PATHS.DESKTOP_SIGN_IN,
            resolve: () => Promise.reject(error),
        });
        await waitFor(actor, (state) => state.matches({ page: 'failed' }));
        expect(forgetFork).not.toHaveBeenCalled();
    });

    it('updates the sessions, and signs out of the ones the user picks', () => {
        const signOut = vi.fn(async () => {});
        const { actor, replaceLocation } = start({ pathname: ACCOUNT_PATHS.SIGNUP, initialSessionsLength: 0, signOut });
        const sessions = [1, 2].map((LocalID) => getActiveSession(LocalID));
        actor.send({ type: 'sessions.updated', sessions });
        expect(actor.getSnapshot().context.activeSessions).toEqual(sessions);
        actor.send({ type: 'sessions.signedOut', sessions: [sessions[0]], clearDeviceRecovery: true });
        expect(actor.getSnapshot().context.activeSessions).toEqual([sessions[1]]);
        expect(signOut).toHaveBeenCalledWith({ sessions: [sessions[0]], clearDeviceRecovery: true });
        expect(replaceLocation).not.toHaveBeenCalled();
    });

    it('never lists the ephemeral session of a sign-in for another app in the account switcher', async () => {
        const session = {
            data: {
                localID: 3,
                UID: 'uid-3',
                User: { ID: 'user-3', Name: 'other-app', Email: 'other-app@proton.me' },
                persistedSession: { ephemeral: true },
            },
        } as unknown as AuthSession;
        const result = {
            type: 'desktop-fork-consent',
            location: ACCOUNT_PATHS.AUTH_DESKTOP_CONSENT,
            payload: { session },
        } as unknown as LoginResult;
        const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0, login: async () => result });
        const sessions = [getActiveSession(1), getActiveSession(2, { ephemeral: true })];
        actor.send({ type: 'sessions.updated', sessions });
        expect(actor.getSnapshot().context.activeSessions).toEqual([sessions[0]]);

        // Nor once the desktop consent comes with it
        await runLogin(actor, session);
        expect(actor.getSnapshot().context.locationState).toBe(result);
        expect(actor.getSnapshot().context.activeSessions).toEqual([sessions[0]]);
    });

    it('reads the sessions the account switcher asks for, and lets it retry after a failure', async () => {
        const sessions = [getActiveSession(1)];
        const fetchSessions = vi
            .fn()
            .mockRejectedValueOnce(new Error('Servers are unreachable'))
            .mockResolvedValueOnce({ sessions });
        const { actor } = start({ pathname: ACCOUNT_PATHS.SWITCH, initialSessionsLength: 0, fetchSessions });

        actor.send({ type: 'switch.opened' });
        await waitFor(actor, selectSessionsFailed);

        actor.send({ type: 'switch.opened' });
        expect(selectSessionsFailed(actor.getSnapshot())).toBe(false);
        expect(actor.getSnapshot().matches({ page: { ready: { sessions: 'loadingSessions' } } })).toBe(true);
        await waitFor(actor, (state) => state.matches({ page: { ready: { sessions: 'idle' } } }));
        expect(actor.getSnapshot().context.activeSessions).toEqual(sessions);
    });

    it('signs out nothing and stays on the account switcher while its sessions load', () => {
        const { actor, replaceLocation } = start({
            pathname: ACCOUNT_PATHS.SWITCH,
            fetchSessions: () => new Promise(() => {}),
            signOut: async () => {},
        });
        actor.send({ type: 'switch.opened' });
        actor.send({ type: 'sessions.signedOut', sessions: [], clearDeviceRecovery: false });
        expect(actor.getSnapshot().context.activeSessions).toBeUndefined();
        expect(replaceLocation).not.toHaveBeenCalled();
    });

    describe('an account switcher with nothing to show sends the user to sign in', () => {
        const sessions = [1].map((LocalID) => getActiveSession(LocalID));

        it('when the browser has no sessions', async () => {
            const { actor, replaceLocation } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                fetchSessions: async () => ({ sessions: [] }) as unknown as GetActiveSessionsResult,
            });
            actor.send({ type: 'switch.opened' });
            await waitFor(actor, (state) => state.matches({ page: { ready: { sessions: 'idle' } } }));
            expect(replaceLocation).toHaveBeenCalledWith(expect.stringContaining(ACCOUNT_PATHS.LOGIN));
        });

        it('when it opens with an empty list', () => {
            const { actor, replaceLocation } = start({ pathname: ACCOUNT_PATHS.SWITCH, initialSessionsLength: 0 });
            actor.send({ type: 'sessions.updated', sessions: [] });
            actor.send({ type: 'switch.opened' });
            expect(replaceLocation).toHaveBeenCalledWith(expect.stringContaining(ACCOUNT_PATHS.LOGIN));
        });

        it('when the user signs out of the last session', () => {
            const { actor, replaceLocation } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                signOut: async () => {},
            });
            actor.send({ type: 'sessions.updated', sessions });
            actor.send({ type: 'sessions.signedOut', sessions, clearDeviceRecovery: false });
            expect(replaceLocation).toHaveBeenCalledWith(expect.stringContaining(ACCOUNT_PATHS.LOGIN));
        });

        it('when the last session expired', async () => {
            const { actor, replaceLocation } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                resumeSession: () => Promise.reject(new InvalidPersistentSessionError('Session invalid')),
            });
            actor.send({ type: 'sessions.updated', sessions });
            actor.send({ type: 'session.picked', localID: 1 });
            await waitFor(actor, (state) => state.matches({ page: 'ready' }));
            expect(replaceLocation).toHaveBeenCalledWith(expect.stringContaining(ACCOUNT_PATHS.LOGIN));
        });
    });

    describe('a page that sends the user to sign in', () => {
        it('opens the account switcher when the browser has sessions', () => {
            const { actor, replaceLocation } = start({ pathname: ACCOUNT_PATHS.JOIN_MAGIC_LINK });
            actor.send({ type: 'signIn.requested' });
            expect(replaceLocation).toHaveBeenCalledWith(expect.stringMatching(/\/switch$/));
        });

        it('opens the login page when the sessions it read are gone', () => {
            const { actor, replaceLocation } = start({ pathname: ACCOUNT_PATHS.JOIN_MAGIC_LINK });
            actor.send({ type: 'sessions.updated', sessions: [] });
            actor.send({ type: 'signIn.requested' });
            expect(replaceLocation).toHaveBeenCalledWith(expect.stringMatching(/\/login$/));
        });

        it('keeps the language prefix', () => {
            const { actor, replaceLocation } = start({ pathname: ACCOUNT_PATHS.JOIN_MAGIC_LINK });
            actor.send({ type: 'language.changed', localePrefix: 'fr' });
            actor.send({ type: 'signIn.requested' });
            expect(replaceLocation).toHaveBeenCalledWith(`/fr${ACCOUNT_PATHS.SWITCH}`);
        });
    });

    it('opens the account switcher the user asks for, even when no session was there when the page opened', () => {
        const { actor, pushLocation, replaceLocation } = start({
            pathname: ACCOUNT_PATHS.APP_SWITCHER,
            initialSessionsLength: 0,
        });
        actor.send({ type: 'language.changed', localePrefix: 'fr' });
        actor.send({ type: 'switch.requested' });
        expect(pushLocation).toHaveBeenCalledWith(`/fr${ACCOUNT_PATHS.SWITCH}`);
        expect(replaceLocation).not.toHaveBeenCalled();
    });

    describe('what the user signs in to', () => {
        const contextOf = (pathname: string) =>
            start({ pathname, initialSessionsLength: 0 }).actor.getSnapshot().context;
        const oauthFork = {
            type: SSOType.OAuth,
            payload: { oauthData: { clientInfo: { Name: 'Zapier' } } },
        } as unknown as ProduceForkData;

        it('names the OAuth client of the fork', () => {
            const context = { ...contextOf(ACCOUNT_PATHS.LOGIN), forkState: oauthFork };
            expect(selectToOAuthName({ context })).toBe('Zapier');
            expect(selectToAppName({ context })).toBe('Zapier');
        });

        it('names the OAuth client of the consent screen', () => {
            const locationState = {
                type: 'oauth-consent',
                payload: { data: oauthFork },
            } as unknown as LoginLocationState;
            const context = { ...contextOf(ACCOUNT_PATHS.LOGIN), locationState };
            expect(selectToAppName({ context })).toBe('Zapier');
        });

        it('names the app and picks its client type', () => {
            const vpn = contextOf(ACCOUNT_PATHS.VPN_SIGN_IN);
            expect(selectToOAuthName({ context: vpn })).toBeUndefined();
            expect(selectToAppName({ context: vpn })).toBe(getToAppName(APPS.PROTONVPN_SETTINGS));
            expect(selectClientType({ context: vpn })).toBe(CLIENT_TYPES.VPN);
            expect(selectClientType({ context: contextOf(ACCOUNT_PATHS.PASS_SIGN_IN) })).toBe(CLIENT_TYPES.PASS);
            expect(selectClientType({ context: contextOf(ACCOUNT_PATHS.LOGIN) })).toBe(CLIENT_TYPES.MAIL);
        });

        it('gives Translate its own sign-in page, with Lumo as client type', () => {
            const translate = contextOf(ACCOUNT_PATHS.TRANSLATE_SIGN_IN);
            expect(selectToAppName({ context: translate })).toBe(getToAppName(APPS.PROTONTRANSLATE));
            expect(selectClientType({ context: translate })).toBe(CLIENT_TYPES.LUMO);
            expect(selectSignInPath({ context: translate })).toBe(ACCOUNT_PATHS.TRANSLATE_SIGN_IN);
        });
    });

    describe('flows that end on the sign-in page', () => {
        const startReplacing = () => {
            const replaceLocation = vi.fn();
            const actor = createActor(
                publicAppStateMachine.provide({
                    actors: { watchLanguage: fromCallback(() => {}) },
                    actions: {
                        followLoginResult: () => {},
                        replaceLocation: (_, params) => replaceLocation(params),
                    },
                }),
                {
                    input: {
                        location: {
                            pathname: ACCOUNT_PATHS.LOGIN,
                            search: '',
                            hash: '',
                            state: undefined,
                            localePrefix: '',
                        },
                        initialSessions: [],
                        savedFork: null,
                    },
                }
            ).start();
            return { actor, replaceLocation };
        };

        it('signs in with the Proton account a partner account already is', () => {
            const { actor, replaceLocation } = startReplacing();
            const sessions = [getActiveSession(1)];
            actor.send({ type: 'oauthPartners.credentialsRequested', email: 'user@proton.me', sessions });
            expect(actor.getSnapshot().context.activeSessions).toEqual(sessions);
            expect(replaceLocation).toHaveBeenCalledWith({
                path: expect.stringContaining(ACCOUNT_PATHS.LOGIN),
                state: { username: 'user@proton.me' },
            });
        });

        it('signs in with the token an identity provider hands back', () => {
            const { actor, replaceLocation } = startReplacing();
            actor.send({
                type: 'externalSSO.tokenReceived',
                username: 'user@company.com',
                token: 'token',
                flow: ExternalSSOFlow.Redirect,
                persistent: true,
            });
            expect(replaceLocation).toHaveBeenCalledWith({
                path: expect.stringContaining(ACCOUNT_PATHS.LOGIN),
                state: {
                    authTypeData: { type: AuthType.ExternalSSO },
                    externalSSO: { token: 'token', flow: ExternalSSOFlow.Redirect, persistent: true },
                    username: 'user@company.com',
                },
            });
        });
    });

    it('finishes a partner sign-in on its page', () => {
        const { actor, followLoginResult } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0 });
        actor.send({ type: 'externalSSO.partnerSignedIn', token: 'token', uid: 'uid' });
        const result = {
            type: 'oauth-partners',
            payload: { type: 'callback', payload: { token: 'token', uid: 'uid' } },
            location: ACCOUNT_PATHS.OAUTH_PARTNERS,
        };
        expect(actor.getSnapshot().context.locationState).toEqual(result);
        expect(followLoginResult).toHaveBeenCalledWith(result);
    });

    it('builds the paths in the language the user picks', () => {
        const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0 });
        actor.send({ type: 'language.changed', localePrefix: 'fr' });
        expect(getPublicAppPaths(actor.getSnapshot().context).login).toBe(`/fr${ACCOUNT_PATHS.LOGIN}`);
    });

    const session = { data: { localID: 1, UID: 'uid', persistedSession: { UID: 'uid' } } } as unknown as AuthSession;
    const doneResult: LoginResult = { type: 'done', payload: { url: new URL('https://mail.proton.me') } };
    const inputResult: LoginResult = { type: 'sessions-switcher', location: ACCOUNT_PATHS.SWITCH, payload: null };

    const protonFork = { type: SSOType.Proton, payload: { forkParameters: {} } } as unknown as ProduceForkData;
    /** A login that signs in to the fork, which goes on to the fork's first page */
    const forkStep: LoginStep = { type: 'produce-fork', payload: { session, data: protonFork } };

    describe('consent', () => {
        const consent: ConsentState = {
            type: 'fork-redirect-consent',
            location: '/authorize/consent',
            payload: { session, redirectUrl: 'https://example.com' },
        };

        it('goes on with the fork past a confirmed consent, without signing in again', async () => {
            const login = vi.fn(async () => forkStep);
            const produceFork = vi.fn().mockResolvedValueOnce(consent).mockResolvedValueOnce(doneResult);
            const { actor, followLoginResult, reportLogin } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                forkState: protonFork,
                login,
                produceFork,
            });
            await expect(runLogin(actor, session)).resolves.toEqual({ state: 'input' });
            expect(actor.getSnapshot().context.locationState).toBe(consent);
            // Not a finished login yet
            expect(reportLogin).not.toHaveBeenCalled();

            actor.send({ type: 'consent.confirmed', consent });
            expect(actor.getSnapshot().matches({ page: { loggingIn: 'producing' } })).toBe(true);
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));
            expect(produceFork).toHaveBeenLastCalledWith(
                expect.objectContaining({ session, completedInterruptions: ['fork-redirect-consent'] })
            );
            expect(login).toHaveBeenCalledTimes(1);
            expect(followLoginResult).toHaveBeenCalledWith(doneResult);
            expect(reportLogin).toHaveBeenCalledTimes(1);
        });

        it('reports a fork that failed after the consent, which can be confirmed again', async () => {
            const error = new Error('Servers are unreachable');
            const produceFork = vi
                .fn()
                .mockResolvedValueOnce(consent)
                .mockRejectedValueOnce(error)
                .mockResolvedValueOnce(doneResult);
            const { actor } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                forkState: protonFork,
                login: async () => forkStep,
                produceFork,
            });
            const onFailed = vi.fn();
            actor.on('login.failed', onFailed);
            await runLogin(actor, session);

            actor.send({ type: 'consent.confirmed', consent });
            await waitFor(actor, (state) => state.matches({ page: 'ready' }));
            expect(onFailed).toHaveBeenCalledWith({ type: 'login.failed', requestId: undefined, error });
            expect(actor.getSnapshot().context.locationState).toBe(consent);

            actor.send({ type: 'consent.confirmed', consent });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));
        });

        it('stops the fork waiting on a consent the user cancels', async () => {
            const { actor } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                forkState: protonFork,
                login: async () => forkStep,
                produceFork: async () => consent,
            });
            await runLogin(actor, session);
            expect(actor.getSnapshot().context.forkSignIn).toMatchObject({ session });

            actor.send({ type: 'consent.cancelled', consent });
            expect(actor.getSnapshot().context.forkSignIn).toBeUndefined();
        });

        it('ignores a confirmation for a consent the page does not show', () => {
            const login = vi.fn(async () => doneResult);
            const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0, login });
            actor.send({ type: 'consent.confirmed', consent });
            expect(actor.getSnapshot().matches({ page: 'ready' })).toBe(true);
            expect(login).not.toHaveBeenCalled();
        });

        const oauthFork = {
            type: SSOType.OAuth,
            payload: { oauthData: { clientInfo: { Name: 'Zapier' } } },
        } as unknown as ProduceForkData;

        it.each([
            {
                name: 'an OAuth consent',
                forkState: oauthFork,
                cancelled: {
                    type: 'oauth-consent',
                    location: ACCOUNT_PATHS.OAUTH_AUTHORIZE_CONSENT,
                    payload: { session, data: oauthFork },
                } as unknown as ConsentState,
            },
            { name: 'a redirect consent', forkState: protonFork, cancelled: consent },
        ])(
            'stops the fork on $name the user cancels, so an account picked next does not continue it',
            async ({ forkState, cancelled }) => {
                const resumed = { localID: 2 } as unknown as ResumedSessionResult;
                const login = vi.fn().mockResolvedValueOnce(forkStep).mockResolvedValueOnce(inputResult);
                const { actor, replaceLocation, forgetFork } = start({
                    pathname: ACCOUNT_PATHS.SIGNUP,
                    forkState,
                    resumeSession: async () => resumed,
                    login,
                    produceFork: async () => cancelled,
                });
                await runLogin(actor, session);
                actor.send({ type: 'consent.cancelled', consent: cancelled });
                expect(actor.getSnapshot().context).toMatchObject({ forkState: null, locationState: null });
                // A reload doesn't bring it back either
                expect(forgetFork).toHaveBeenCalled();
                expect(replaceLocation).toHaveBeenCalledWith(expect.stringMatching(/\/switch$/));

                actor.send({ type: 'session.picked', localID: 2 });
                await waitFor(actor, (state) => state.matches({ page: 'ready' }));
                expect(login).toHaveBeenCalledWith({
                    context: expect.objectContaining({ forkState: null }),
                    session: { data: resumed, flow: 'switch' },
                    completedInterruptions: [],
                });
            }
        );

        it('opens the account switcher on a cancelled consent after a first sign-up, before any session list loaded', async () => {
            const { actor, replaceLocation } = start({
                pathname: ACCOUNT_PATHS.SIGNUP,
                initialSessionsLength: 0,
                forkState: protonFork,
                login: async () => forkStep,
                produceFork: async () => consent,
            });
            await runLogin(actor, session);
            actor.send({ type: 'consent.cancelled', consent });
            expect(replaceLocation).toHaveBeenCalledWith(ACCOUNT_PATHS.SWITCH);
        });

        it('keeps the desktop fork on a cancelled desktop consent, so another account can be picked', async () => {
            const desktopConsent = {
                type: 'desktop-fork-consent',
                location: '/auth-desktop/confirm',
                payload: { session },
            } as unknown as ConsentState;
            const { actor, replaceLocation, forgetFork } = start({
                pathname: ACCOUNT_PATHS.SIGNUP,
                forkState: protonFork,
                login: async () => forkStep,
                produceFork: async () => desktopConsent,
            });
            await runLogin(actor, session);
            actor.send({ type: 'consent.cancelled', consent: desktopConsent });
            expect(actor.getSnapshot().context).toMatchObject({
                forkState: protonFork,
                locationState: null,
                forkSignIn: undefined,
            });
            expect(forgetFork).not.toHaveBeenCalled();
            expect(replaceLocation).toHaveBeenCalledWith(expect.stringMatching(/\/switch$/));
        });

        it("drops the fork's page and its sign-in for a partner's sign-in", async () => {
            const { actor } = start({
                pathname: ACCOUNT_PATHS.SIGNUP,
                forkState: protonFork,
                login: async () => forkStep,
                produceFork: async () => consent,
            });
            await runLogin(actor, session);
            expect(actor.getSnapshot().matches({ page: { ready: { fork: 'awaitingAnswer' } } })).toBe(true);

            actor.send({ type: 'externalSSO.partnerSignedIn', token: 'token', uid: 'uid' });
            expect(actor.getSnapshot().matches({ page: { ready: { fork: 'none' } } })).toBe(true);
            expect(actor.getSnapshot().context).toMatchObject({
                locationState: { type: 'oauth-partners' },
                forkSignIn: undefined,
            });
        });

        it('ignores a cancel for a consent the page does not show', () => {
            const forkState = { type: SSOType.Proton, payload: { forkParameters: {} } } as unknown as ProduceForkData;
            const { actor, replaceLocation } = start({ pathname: ACCOUNT_PATHS.SIGNUP, forkState });
            expect(actor.getSnapshot().matches({ page: 'ready' })).toBe(true);
            actor.send({ type: 'consent.cancelled', consent });
            expect(actor.getSnapshot().context.forkState).toBe(forkState);
            expect(replaceLocation).not.toHaveBeenCalled();
        });
    });

    it.each([
        { name: 'an independent session, whatever the app', independent: true, ephemeral: true },
        { name: 'a session that shares the browser session', independent: false, ephemeral: false },
    ])('asks the API for an ephemeral session for a fork that asks for $name', ({ independent, ephemeral }) => {
        const forkState = {
            type: SSOType.Proton,
            payload: { forkParameters: { app: APPS.PROTONMAIL, independent }, delivery: { type: 'page' } },
        } as unknown as ProduceForkData;
        const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0, forkState });
        expect(selectIsSignInForAnotherApp(actor.getSnapshot())).toBe(ephemeral);
    });

    describe('the ephemeral sessions of sign-ins for another app', () => {
        const kept = { localID: 1, UID: 'kept' } as PersistedSession;
        const leftover = { localID: 2, UID: 'leftover', ephemeral: true } as PersistedSession;
        const passFork = {
            type: SSOType.Proton,
            payload: { forkParameters: { app: APPS.PROTONPASS } },
        } as unknown as ProduceForkData;

        it('are not counted, so a page without other sessions starts right away', () => {
            const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessions: [leftover] });
            expect(actor.getSnapshot().matches({ page: 'ready' })).toBe(true);
            expect(actor.getSnapshot().context.initialSessionsLength).toBe(0);
        });

        it.each([
            { name: 'counted for the saved sign-in the page continues', pathname: ACCOUNT_PATHS.LOGIN, length: 2 },
            {
                name: 'not counted on a page that does not continue it',
                pathname: ACCOUNT_PATHS.MAIL_SIGN_IN,
                length: 1,
            },
        ])('are $name', ({ pathname, length }) => {
            const { actor } = start({
                pathname,
                initialSessions: [kept, leftover],
                forkState: passFork,
                resolve: () => new Promise(() => {}),
            });
            expect(actor.getSnapshot().context.initialSessionsLength).toBe(length);
        });
    });

    describe('login', () => {
        it.each([
            { name: 'leaves for the app', result: doneResult, forgotten: true },
            {
                name: 'ends on the desktop result',
                result: {
                    type: 'auth-desktop',
                    location: '/auth-desktop',
                    payload: { result: { type: 'success' } },
                } as unknown as LoginResult,
                forgotten: true,
            },
            {
                name: 'fails to reach the desktop app',
                result: {
                    type: 'auth-desktop',
                    location: '/auth-desktop',
                    payload: { result: { type: 'error', errorMessage: 'Network error' } },
                } as unknown as LoginResult,
                forgotten: false,
            },
            {
                name: 'ends on the app being unsupported',
                result: {
                    type: 'app-switcher',
                    location: '/apps',
                    payload: { error: { type: 'unsupported-app', app: 'proton-pass' } },
                } as unknown as LoginResult,
                forgotten: true,
            },
            {
                name: 'stops at the session limit',
                result: { type: 'session-limit', location: '/session-limit', payload: {} } as unknown as LoginResult,
                forgotten: false,
            },
            {
                name: 'ends on the app switcher without an error',
                result: { type: 'app-switcher', location: '/apps', payload: {} } as unknown as LoginResult,
                forgotten: false,
            },
        ])('forgets the saved fork when a login $name only once it ended it', async ({ result, forgotten }) => {
            const forkState = { type: SSOType.Proton, payload: { forkParameters: {} } } as unknown as ProduceForkData;
            const { actor, forgetFork } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                forkState,
                login: async () => result,
            });
            actor.send({ type: 'login.requested', session });
            await waitFor(actor, (state) => !state.matches({ page: 'loggingIn' }));
            expect(forgetFork).toHaveBeenCalledTimes(forgotten ? 1 : 0);
        });

        it('saves the fork from the fork URL once it resolves, and not a fork restored on a reload', async () => {
            const forkState = { type: SSOType.Proton, payload: { forkParameters: {} } } as unknown as ProduceForkData;
            const sessionLimit = {
                type: 'session-limit',
                location: '/session-limit',
                payload: {},
            } as unknown as LoginResult;
            const resolve = async () => ({ forkState, loginResult: sessionLimit });

            const fromUrl = start({ pathname: ACCOUNT_PATHS.AUTHORIZE, resolve });
            await waitFor(fromUrl.actor, (state) => state.matches({ page: 'ready' }));
            expect(fromUrl.saveFork.mock.calls.map(([fork]) => fork)).toContain(forkState);

            const restored = start({ pathname: ACCOUNT_PATHS.LOGIN, forkState, resolve });
            await waitFor(restored.actor, (state) => state.matches({ page: 'ready' }));
            expect(restored.saveFork.mock.calls.map(([fork]) => fork)).not.toContain(forkState);
        });

        it('saves the fork again when the page leaves for the upgrade, with what its session went through', async () => {
            const reAuth = { type: 'reauth', location: '/reauth', payload: {} } as unknown as LoginResult;
            const desktopConsent = {
                type: 'desktop-fork-consent',
                location: '/auth-desktop/confirm',
                payload: { session },
            } as unknown as ConsentState;
            const sessionLimit = { type: 'session-limit', location: '/session-limit', payload: {} } as LoginResult;
            const produceFork = vi
                .fn()
                .mockResolvedValueOnce(reAuth)
                .mockResolvedValueOnce(desktopConsent)
                .mockResolvedValueOnce(sessionLimit)
                .mockResolvedValueOnce(doneResult);
            const { actor, saveFork } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                forkState: protonFork,
                login: async () => forkStep,
                produceFork,
            });
            await runLogin(actor, session);
            await runLoginRequest(actor, { type: 'reauth.completed', session });
            actor.send({ type: 'consent.confirmed', consent: desktopConsent });
            await waitFor(actor, (state) => state.context.locationState === sessionLimit);

            actor.send({ type: 'upgrade.started' });
            expect(saveFork).toHaveBeenLastCalledWith(protonFork, {
                UID: 'uid',
                interruptions: ['reauth', 'desktop-fork-consent'],
            });

            // Or the user signs out of other sessions and tries again, without the re-auth and the consent
            await expect(runLoginRequest(actor, { type: 'fork.retried' })).resolves.toEqual({ state: 'complete' });
            expect(produceFork).toHaveBeenLastCalledWith(
                expect.objectContaining({ completedInterruptions: ['reauth', 'desktop-fork-consent'] })
            );
        });

        // Only a fork shows them, but a page without the fork's sign-in would otherwise stop the machine
        it.each([
            {
                name: 'a retry',
                page: { type: 'session-limit', location: ACCOUNT_PATHS.SESSION_LIMIT, payload: { session } },
            },
            {
                name: 'a consent',
                page: {
                    type: 'fork-redirect-consent',
                    location: '/c',
                    payload: { session, redirectUrl: 'https://a.b' },
                },
            },
        ])("ignores $name on a fork's page without the fork's sign-in", async ({ page }) => {
            const produceFork = vi.fn();
            const { actor } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                login: async () => page as LoginResult,
                produceFork,
            });
            await runLogin(actor, session);
            const consent = actor.getSnapshot().context.locationState as ConsentState;

            await expect(runLoginRequest(actor, { type: 'fork.retried' })).rejects.toThrow();
            actor.send({ type: 'consent.confirmed', consent });
            actor.send({ type: 'consent.cancelled', consent });

            expect(actor.getSnapshot().status).toBe('active');
            expect(actor.getSnapshot().context.locationState).toBe(page);
            expect(produceFork).not.toHaveBeenCalled();
        });

        it('ignores a re-auth or a retry for a page the fork does not show', () => {
            const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0, forkState: protonFork });
            actor.send({ type: 'reauth.completed', session });
            actor.send({ type: 'address.created', session });
            actor.send({ type: 'fork.retried' });
            expect(actor.getSnapshot().matches({ page: 'ready' })).toBe(true);
        });

        it("goes on with the fork after the address created on its page, keeping the fork's re-auth", async () => {
            const reAuth = { type: 'reauth', location: '/reauth', payload: {} } as unknown as LoginResult;
            const setupAddress = {
                type: 'setup-address',
                location: '/setup-proton-address',
                payload: {},
            } as LoginResult;
            const reAuthenticated = { ...session, loginPassword: 'password' };
            // Refetched with the address
            const withAddress = { ...reAuthenticated, data: { ...session.data, localID: 2 } };
            const produceFork = vi
                .fn()
                .mockResolvedValueOnce(reAuth)
                .mockResolvedValueOnce(setupAddress)
                .mockResolvedValueOnce(doneResult);
            const login = vi.fn(async () => forkStep);
            const { actor } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                forkState: protonFork,
                login,
                produceFork,
            });
            await runLogin(actor, session);
            await runLoginRequest(actor, { type: 'reauth.completed', session: reAuthenticated });
            expect(actor.getSnapshot().context.locationState).toBe(setupAddress);

            await expect(runLoginRequest(actor, { type: 'address.created', session: withAddress })).resolves.toEqual({
                state: 'complete',
            });
            expect(produceFork).toHaveBeenLastCalledWith(
                expect.objectContaining({ session: withAddress, completedInterruptions: ['reauth'] })
            );
            expect(login).toHaveBeenCalledTimes(1);
        });

        it("does not go on with a fork from a page of the next login, which isn't the fork's", async () => {
            const reAuth = { type: 'reauth', location: '/reauth', payload: {} } as unknown as LoginResult;
            const otherReAuth = { type: 'reauth', location: '/reauth', payload: {} } as unknown as LoginResult;
            const produceFork = vi.fn(async () => reAuth);
            const login = vi
                .fn()
                .mockResolvedValueOnce(forkStep)
                .mockResolvedValueOnce(otherReAuth)
                .mockResolvedValueOnce(doneResult);
            const { actor } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                forkState: protonFork,
                login,
                produceFork,
            });
            await runLogin(actor, session);
            // Such as another account, picked from the fork's page, signing in to another app
            await runLogin(actor, session);
            expect(actor.getSnapshot().context.locationState).toBe(otherReAuth);

            await runLoginRequest(actor, { type: 'reauth.completed', session });
            expect(login).toHaveBeenCalledTimes(3);
            expect(login).toHaveBeenLastCalledWith(expect.objectContaining({ completedInterruptions: ['reauth'] }));
            expect(produceFork).toHaveBeenCalledTimes(1);
        });

        it('signs in again after the reauth and the address setup of a sign-in without a fork', async () => {
            const reAuth = { type: 'reauth', location: '/reauth', payload: {} } as unknown as LoginResult;
            const setupAddress = {
                type: 'setup-address',
                location: '/setup-proton-address',
                payload: {},
            } as LoginResult;
            const withAddress = { ...session, loginPassword: 'password' };
            const login = vi
                .fn()
                .mockResolvedValueOnce(reAuth)
                .mockResolvedValueOnce(setupAddress)
                .mockResolvedValueOnce(doneResult);
            const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0, login });
            await runLogin(actor, session);

            // So the address setup doesn't ask for it again, when the reauth left no password
            await runLoginRequest(actor, { type: 'reauth.completed', session });
            expect(login).toHaveBeenLastCalledWith(
                expect.objectContaining({ session, completedInterruptions: ['reauth'] })
            );

            await runLoginRequest(actor, { type: 'address.created', session: withAddress });
            expect(login).toHaveBeenLastCalledWith(
                expect.objectContaining({ session: withAddress, completedInterruptions: [] })
            );
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));
        });

        it('continues the fork saved before the page reloaded', async () => {
            const forkState = { type: SSOType.Proton, payload: { forkParameters: {} } } as unknown as ProduceForkData;
            const login = vi.fn(async () => doneResult);
            const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0, forkState, login });
            actor.send({ type: 'login.requested', session });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));
            expect(login).toHaveBeenCalledWith(
                expect.objectContaining({ context: expect.objectContaining({ forkState }) })
            );
        });

        it.each([
            // Pages opened after leaving a Pass sign-in: an app's settings, the account's own pages, another
            // product's sign-in or signup, the VPN TV sign-in
            { pathname: '/pass/dashboard', resumed: false },
            { pathname: '/u/1/mail/dashboard', resumed: false },
            { pathname: '/dashboard', resumed: false },
            { pathname: '/u/1/subscription', resumed: false },
            { pathname: ACCOUNT_PATHS.MAIL_SIGN_IN, resumed: false },
            { pathname: ACCOUNT_PATHS.MAIL_SIGNUP, resumed: false },
            { pathname: '/tv', resumed: false },
            // The sign-in's own pages, reloaded or come back to
            { pathname: '/', resumed: true },
            { pathname: ACCOUNT_PATHS.LOGIN, resumed: true },
            { pathname: ACCOUNT_PATHS.SWITCH, resumed: true },
            { pathname: ACCOUNT_PATHS.PASS_SIGN_IN, resumed: true },
            { pathname: ACCOUNT_PATHS.PASS_SIGNUP, resumed: true },
            { pathname: ACCOUNT_PATHS.RESET_PASSWORD, resumed: true },
            { pathname: ACCOUNT_PATHS.OAUTH_PARTNERS, resumed: true },
            { pathname: ACCOUNT_PATHS.AUTH_DESKTOP_CONSENT, resumed: true },
            { pathname: ACCOUNT_PATHS.AUTHORIZE_REDIRECT_CONSENT, resumed: true },
            { pathname: ACCOUNT_PATHS.SESSION_LIMIT, resumed: true },
        ])('resumes a saved Pass fork on $pathname: $resumed', ({ pathname, resumed }) => {
            const forkState = {
                type: SSOType.Proton,
                payload: { forkParameters: { app: APPS.PROTONPASS } },
            } as unknown as ProduceForkData;
            const { actor } = start({ pathname, initialSessionsLength: 0, forkState });
            expect(actor.getSnapshot().context.forkState).toBe(resumed ? forkState : null);
        });

        it.each([
            { pathname: ACCOUNT_PATHS.TRANSLATE_SIGN_IN, resumed: true },
            { pathname: ACCOUNT_PATHS.TRANSLATE_SIGNUP, resumed: true },
            { pathname: ACCOUNT_PATHS.LUMO_SIGN_IN, resumed: false },
        ])('resumes a saved Translate fork on $pathname: $resumed', ({ pathname, resumed }) => {
            const forkState = {
                type: SSOType.Proton,
                payload: { forkParameters: { app: APPS.PROTONTRANSLATE } },
            } as unknown as ProduceForkData;
            const { actor } = start({ pathname, initialSessionsLength: 0, forkState });
            expect(actor.getSnapshot().context.forkState).toBe(resumed ? forkState : null);
        });

        it("resumes the sessions on a reloaded sign-in's page, to show it again", () => {
            const { actor } = start({
                pathname: ACCOUNT_PATHS.AUTH_DESKTOP_CONSENT,
                resolve: () => new Promise(() => {}),
            });
            expect(actor.getSnapshot().matches({ page: 'opening' })).toBe(true);
        });

        it("reports no login when the page hands a session that was already signed in to the fork's app", async () => {
            const forkState = { type: SSOType.Proton, payload: { forkParameters: {} } } as unknown as ProduceForkData;
            const { actor, followLoginResult, forgetFork, reportLogin } = start({
                pathname: ACCOUNT_PATHS.AUTHORIZE,
                resolve: async () => ({
                    forkState,
                    loginResult: doneResult,
                    forkSignIn: { session, data: forkState, completedInterruptions: [] },
                }),
            });
            await waitFor(actor, (state) => state.matches({ page: 'redirecting' }));
            expect(followLoginResult).toHaveBeenCalledWith(doneResult);
            expect(forgetFork).toHaveBeenCalledTimes(1);
            expect(reportLogin).not.toHaveBeenCalled();
        });

        it("reports a login that signs in on the page and goes on to the fork's app", async () => {
            const forkState = { type: SSOType.Proton, payload: { forkParameters: {} } } as unknown as ProduceForkData;
            const { actor, reportLogin } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                forkState,
                login: async () => ({ type: 'produce-fork', payload: { session, data: forkState } }),
                produceFork: async () => doneResult,
            });
            actor.send({ type: 'login.requested', session });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));
            expect(reportLogin).toHaveBeenCalledTimes(1);
        });

        it('keeps the screen loading while a finished login leaves the page', async () => {
            const { actor } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                login: async () => doneResult,
            });
            actor.send({ type: 'login.requested', session });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));
            expect(selectLoggingIn(actor.getSnapshot())).toBe(true);
        });

        it('takes another login while the page still waits to leave, and follows that one instead', async () => {
            // An app picked on the app switcher, then an account added before the app loads
            const otherDoneResult = { ...doneResult, payload: { url: new URL('https://drive.proton.me/u/1') } };
            const login = vi.fn().mockResolvedValueOnce(doneResult).mockResolvedValueOnce(otherDoneResult);
            const { actor, followLoginResult } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                login,
            });
            actor.send({ type: 'login.requested', session });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));

            actor.send({ type: 'login.requested', session, requestId: 'b' });
            await waitFor(actor, () => followLoginResult.mock.calls.length === 2);
            expect(login).toHaveBeenCalledTimes(2);
            expect(followLoginResult).toHaveBeenLastCalledWith(otherDoneResult);
            expect(actor.getSnapshot().matches({ page: { ready: { redirect: 'pending' } } })).toBe(true);
            expect(actor.getSnapshot().context.loginRequestId).toBe('b');
        });

        it('opens the account switcher once the browser restores the page a login left, without its fork', async () => {
            const { actor, replaceLocation } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                forkState: protonFork,
                login: async () => forkStep,
                produceFork: async () => doneResult,
            });
            await runLogin(actor, session);
            expect(actor.getSnapshot().matches({ page: { ready: { redirect: 'pending' } } })).toBe(true);

            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
            expect(actor.getSnapshot().matches({ page: { ready: { redirect: 'pending' } } })).toBe(true);
            expect(replaceLocation).not.toHaveBeenCalled();

            window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
            expect(actor.getSnapshot().matches({ page: { ready: { redirect: 'none' } } })).toBe(true);
            expect(selectLoggingIn(actor.getSnapshot())).toBe(false);
            expect(replaceLocation).toHaveBeenCalledWith(expect.stringMatching(/\/switch$/));
            // It went to the app: picking an account doesn't sign in to it again
            expect(actor.getSnapshot().context.forkState).toBeNull();
        });

        it('stops loading when a history move cancels the redirect of a finished login', async () => {
            const login = vi.fn(async () => doneResult);
            const { actor, replaceLocation } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                login,
            });
            actor.send({ type: 'login.requested', session });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));

            window.dispatchEvent(new PopStateEvent('popstate'));
            expect(actor.getSnapshot().matches({ page: { ready: { redirect: 'none' } } })).toBe(true);
            expect(selectLoggingIn(actor.getSnapshot())).toBe(false);
            expect(replaceLocation).toHaveBeenCalledWith(expect.stringMatching(/\/switch$/));
        });

        it.each([
            {
                name: 'the browser restores the page',
                event: () => new PageTransitionEvent('pageshow', { persisted: true }),
            },
            { name: 'a history move cancels the redirect', event: () => new PopStateEvent('popstate') },
        ])('shows the app switcher again, no longer loading, when $name of an app picked on it', async ({ event }) => {
            const appSwitcher = { type: 'app-switcher', location: '/apps', payload: {} } as unknown as LoginResult;
            const login = vi.fn().mockResolvedValueOnce(appSwitcher).mockResolvedValueOnce(doneResult);
            const { actor, replaceLocation } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                login,
            });
            await runLogin(actor, session);
            actor.send({ type: 'login.requested', session });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));

            window.dispatchEvent(event());
            expect(actor.getSnapshot().matches({ page: { ready: { redirect: 'none' } } })).toBe(true);
            expect(selectLoggingIn(actor.getSnapshot())).toBe(false);
            expect(replaceLocation).toHaveBeenLastCalledWith(expect.stringMatching(/\/apps$/));
            expect(actor.getSnapshot().context.locationState).toBe(appSwitcher);
        });

        it('adds the session of a finished login to a loaded list, which the page shows if it stays', async () => {
            const newSession = {
                data: {
                    localID: 1,
                    UID: 'uid-1',
                    User: { ID: 'user-1', Name: 'new', Email: 'new@proton.me' },
                    persistedSession: {},
                },
            } as unknown as AuthSession;
            const { actor } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                login: async () => ({
                    type: 'done',
                    payload: { session: newSession, url: new URL('https://mail.proton.me') },
                }),
            });
            actor.send({
                type: 'sessions.updated',
                sessions: [getActiveSession(0)],
            });
            actor.send({ type: 'login.requested', session: newSession });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));
            expect(actor.getSnapshot().context.activeSessions?.map(({ remote }) => remote.LocalID)).toEqual([0, 1]);
        });

        it('applies the result and hands it to whoever asked', async () => {
            const { actor, followLoginResult } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                login: async () => inputResult,
            });
            const onCompleted = vi.fn();
            actor.on('login.completed', onCompleted);
            actor.send({ type: 'login.requested', session, requestId: 'a' });
            await waitFor(actor, (state) => state.matches({ page: 'ready' }));
            expect(actor.getSnapshot().context.locationState).toEqual(inputResult);
            expect(followLoginResult).toHaveBeenCalledWith(inputResult);
            expect(onCompleted).toHaveBeenCalledWith({ type: 'login.completed', requestId: 'a', result: inputResult });
        });

        it('takes no second login while one runs', () => {
            const { actor } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                login: () => new Promise(() => {}),
            });
            actor.send({ type: 'login.requested', session, requestId: 'a' });
            actor.send({ type: 'login.requested', session, requestId: 'b' });
            expect(actor.getSnapshot().context.loginRequestId).toBe('a');
        });

        it('takes a login while the sessions still load, and stops loading them', async () => {
            const { actor, followLoginResult } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                resolve: () => new Promise(() => {}),
                login: async () => inputResult,
            });
            expect(actor.getSnapshot().matches({ page: 'opening' })).toBe(true);
            actor.send({ type: 'login.requested', session, requestId: 'a' });
            await waitFor(actor, (state) => state.matches({ page: 'ready' }));
            expect(followLoginResult).toHaveBeenCalledWith(inputResult);
        });
    });

    describe('account switcher', () => {
        const resumed = { localID: 2 } as unknown as ResumedSessionResult;

        it('signs in with the picked session, keeping it loading', async () => {
            const login = vi.fn(async () => doneResult);
            const { actor } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                resumeSession: async () => resumed,
                login,
            });
            actor.send({ type: 'session.picked', localID: 2 });
            expect(actor.getSnapshot().matches({ page: 'resumingSession' })).toBe(true);
            expect(selectSigningInLocalID(actor.getSnapshot())).toBe(2);
            expect(selectLoggingIn(actor.getSnapshot())).toBe(false);
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));
            expect(selectSigningInLocalID(actor.getSnapshot())).toBe(2);
            expect(selectLoggingIn(actor.getSnapshot())).toBe(true);
            expect(login).toHaveBeenCalledWith(expect.objectContaining({ session: { data: resumed, flow: 'switch' } }));
        });

        it('shows no picked session loading while the redirect of another login is pending', async () => {
            // An account picked in the switcher, then another one added, which leaves for an app
            const login = vi.fn().mockResolvedValueOnce(inputResult).mockResolvedValueOnce(doneResult);
            const { actor } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                resumeSession: async () => resumed,
                login,
            });
            actor.send({ type: 'session.picked', localID: 2 });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'none' } } }));

            actor.send({ type: 'login.requested', session });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));
            expect(selectSigningInLocalID(actor.getSnapshot())).toBeUndefined();
        });

        it('signs in with a session picked while the page still waits to leave after another login', async () => {
            // An app picked on the app switcher, then another account picked before the app loads
            const login = vi.fn(async () => doneResult);
            const { actor, followLoginResult } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                resumeSession: async () => resumed,
                login,
            });
            actor.send({ type: 'login.requested', session });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));

            actor.send({ type: 'session.picked', localID: 2 });
            expect(actor.getSnapshot().matches({ page: 'resumingSession' })).toBe(true);
            await waitFor(actor, () => followLoginResult.mock.calls.length === 2);
            expect(login).toHaveBeenLastCalledWith(
                expect.objectContaining({ session: { data: resumed, flow: 'switch' } })
            );
        });

        it('reads its sessions while the page still waits to leave after another login', async () => {
            const sessions = [getActiveSession(1)];
            const { actor } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                login: async () => doneResult,
                fetchSessions: async () => ({ sessions }) as GetActiveSessionsResult,
            });
            actor.send({ type: 'login.requested', session });
            await waitFor(actor, (state) => state.matches({ page: { ready: { redirect: 'pending' } } }));

            actor.send({ type: 'switch.opened' });
            await waitFor(actor, (state) => state.context.activeSessions !== undefined);
            expect(actor.getSnapshot().context.activeSessions).toEqual(sessions);
            expect(actor.getSnapshot().matches({ page: { ready: { redirect: 'pending' } } })).toBe(true);
        });

        it('removes an expired session and tells the user', async () => {
            const sessions = [2, 3].map((LocalID) => getActiveSession(LocalID));
            const { actor } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                resumeSession: () => Promise.reject(new InvalidPersistentSessionError('Session invalid')),
            });
            const onExpired = vi.fn();
            actor.on('session.expired', onExpired);
            actor.send({ type: 'sessions.updated', sessions });
            actor.send({ type: 'session.picked', localID: 2 });
            await waitFor(actor, (state) => state.matches({ page: 'ready' }));
            expect(actor.getSnapshot().context.activeSessions).toEqual([sessions[1]]);
            expect(onExpired).toHaveBeenCalled();
        });

        it('shows any other error on the page', async () => {
            const error = new Error('Servers are unreachable');
            const { actor } = start({
                pathname: ACCOUNT_PATHS.SWITCH,
                initialSessionsLength: 0,
                resumeSession: () => Promise.reject(error),
            });
            const onFailed = vi.fn();
            actor.on('login.failed', onFailed);
            actor.send({ type: 'session.picked', localID: 2 });
            await waitFor(actor, (state) => state.matches({ page: 'ready' }));
            expect(selectSigningInLocalID(actor.getSnapshot())).toBeUndefined();
            expect(onFailed).toHaveBeenCalledWith({ type: 'login.failed', requestId: undefined, error });
        });
    });

    describe('runLogin', () => {
        it('resolves with whether the page leaves once its login finishes', async () => {
            const leaving = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                login: async () => doneResult,
            });
            await expect(runLogin(leaving.actor, session)).resolves.toEqual({ state: 'complete' });
            const staying = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                login: async () => inputResult,
            });
            await expect(runLogin(staying.actor, session)).resolves.toEqual({ state: 'input' });
        });

        it('rejects with the error of its login', async () => {
            const error = new Error('Incorrect login credentials');
            const { actor } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                login: () => Promise.reject(error),
            });
            await expect(runLogin(actor, session)).rejects.toBe(error);
        });

        it('signs in while the page still waits to leave after another login', async () => {
            const { actor } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                login: async () => doneResult,
            });
            await runLogin(actor, session);
            expect(actor.getSnapshot().matches({ page: { ready: { redirect: 'pending' } } })).toBe(true);
            await expect(runLogin(actor, session)).resolves.toEqual({ state: 'complete' });
        });

        it('rejects while another login runs', async () => {
            const { actor } = start({
                pathname: ACCOUNT_PATHS.LOGIN,
                initialSessionsLength: 0,
                login: () => new Promise(() => {}),
            });
            void runLogin(actor, session);
            await expect(runLogin(actor, session)).rejects.toThrow('Another sign in is in progress');
        });
    });

    describe('crypto worker', () => {
        it('loads it once, however many pages ask', async () => {
            const loadCrypto = vi.fn(() => Promise.resolve());
            const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0, loadCrypto });
            actor.send({ type: 'crypto.requested' });
            actor.send({ type: 'crypto.requested' });
            await requireCrypto(actor);
            await requireCrypto(actor);
            expect(loadCrypto).toHaveBeenCalledTimes(1);
            expect(actor.getSnapshot().matches({ crypto: 'ready' })).toBe(true);
        });

        it('rejects a submit when it fails to load, and loads it again on the next one', async () => {
            const error = new Error('Worker failed');
            const loadCrypto = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(undefined);
            const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0, loadCrypto });
            await expect(requireCrypto(actor)).rejects.toBe(error);
            await expect(requireCrypto(actor)).resolves.toBeUndefined();
            expect(loadCrypto).toHaveBeenCalledTimes(2);
        });
    });

    it('starts the feature flags once', () => {
        const startFlags = vi.fn(() => Promise.resolve());
        const { actor } = start({ pathname: ACCOUNT_PATHS.LOGIN, initialSessionsLength: 0, startFlags });
        actor.send({ type: 'flags.requested' });
        actor.send({ type: 'flags.requested' });
        expect(startFlags).toHaveBeenCalledTimes(1);
    });
});
