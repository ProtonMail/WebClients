import type { MockedFunction } from 'vitest';

import { queryAvailableAppsWithTiers } from '@proton/account/availableApps/apps';
import { signInWithAnotherDevicePush } from '@proton/account/signInWithAnotherDevice/signInWithAnotherDevicePush';
import { SessionSource } from '@proton/shared/lib/authentication/SessionInterface';
import { getForkDestination } from '@proton/shared/lib/authentication/fork/forkDestination';
import {
    type ProduceForkParametersFull,
    getProduceForkUrl,
    produceFork,
} from '@proton/shared/lib/authentication/fork/produce';
import { APPS, type APP_NAMES, USER_ROLES } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import { type UserModel, UserType } from '@proton/shared/lib/interfaces/User';
import { buildUser } from '@proton/shared/testing/buildUser';
import { setLocation } from '@proton/vitest-config/setLocation';

import type { AuthInterruption, AuthSession } from '../authSession';
import { signOutEphemeralSession } from '../fork/ephemeralSessions';
import type { Paths } from '../helper';
import { type ProduceForkData, SSOType } from './forkInterface';
import { getProduceForkLoginResult } from './getProduceForkLoginResult';

vi.mock('@proton/account/availableApps/apps', async () => ({
    ...(await vi.importActual<any>('@proton/account/availableApps/apps')),
    queryAvailableAppsWithTiers: vi.fn(),
}));
const mockQueryAvailableAppsWithTiers = queryAvailableAppsWithTiers as MockedFunction<
    typeof queryAvailableAppsWithTiers
>;

vi.mock('@proton/shared/lib/authentication/fork/produce', async () => ({
    ...(await vi.importActual<any>('@proton/shared/lib/authentication/fork/produce')),
    produceFork: vi.fn(),
    getProduceForkUrl: vi.fn(() => new URL('https://drive.proton.me/login#selector=fork')),
}));
vi.mock('../fork/ephemeralSessions', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    signOutEphemeralSession: vi.fn(async () => {}),
}));
vi.mock('@proton/shared/lib/authentication/fork/extension', async () => ({
    ...(await vi.importActual<any>('@proton/shared/lib/authentication/fork/extension')),
    produceExtensionFork: vi.fn(async () => ({ type: 'success' })),
}));
const mockProduceFork = produceFork as MockedFunction<typeof produceFork>;
vi.mock('@proton/account/signInWithAnotherDevice/signInWithAnotherDevicePush', () => ({
    signInWithAnotherDevicePush: vi.fn(async () => undefined),
}));
const mockSignInWithAnotherDevicePush = signInWithAnotherDevicePush as MockedFunction<
    typeof signInWithAnotherDevicePush
>;

const paths = { appSwitcher: '/apps', reauth: '/reauth' } as Paths;
// Only the available apps read it, and they're mocked

const getSession = (source: SessionSource, user: Partial<UserModel>): AuthSession =>
    ({
        flow: 'login',
        data: {
            UID: 'uid',
            localID: 0,
            User: buildUser({ Subscribed: 0, ...user }),
            persistedSession: { source },
        },
    }) as unknown as AuthSession;

/** Where a fork lands when it asks for nothing else */
const getDefaultDestination = (app: APP_NAMES) => getForkDestination({ app, redirectUrl: null, returnUrl: undefined });

const getForkData = (app: APP_NAMES): ProduceForkData => ({
    type: SSOType.Proton,
    payload: {
        forkParameters: { app, state: 'state', destination: getDefaultDestination(app) } as ProduceForkParametersFull,
    },
});

// Not private, so it isn't sent to set up keys
const ssoUserWithoutKeys: Partial<UserModel> = {
    Private: 0,
    Keys: [],
    Flags: { ...buildUser().Flags, sso: true },
};

// Managed, so it can't create a Proton address, and not private, so it isn't sent to set one up
const externalUserWithoutProtonAddressCreation: Partial<UserModel> = {
    Type: UserType.MANAGED,
    Private: 0,
    Flags: { ...buildUser().Flags, 'no-proton-address': true },
};

// Signed up with an external address
const externalUser: Partial<UserModel> = { Type: UserType.EXTERNAL };

// Not private, with the keys an administrator has, so it can create its address key itself
const nonPrivateExternalAdmin: Partial<UserModel> = { ...externalUser, Private: 0, Role: USER_ROLES.ADMIN_ROLE };

// The same administrator, with a BYOE address that Mail works with
const nonPrivateBYOEAdmin: Partial<UserModel> = {
    ...nonPrivateExternalAdmin,
    Flags: { ...buildUser().Flags, 'has-a-byoe-address': true },
};

// Like a provisioned global SSO member: managed, with keys, and without a Proton address
const globalSSOUser: Partial<UserModel> = {
    ...externalUserWithoutProtonAddressCreation,
    Flags: { ...buildUser().Flags, sso: true, 'no-proton-address': true },
};

const setup = ({
    source = SessionSource.Proton,
    user = {},
    app,
}: {
    source?: SessionSource;
    user?: Partial<UserModel>;
    app: APP_NAMES;
}) =>
    getProduceForkLoginResult({
        // Answers the extension's push fork
        api: vi.fn(async () => ({ Selector: 'selector' })) as unknown as Api,
        data: getForkData(app),
        session: getSession(source, user),
        paths,
        completedInterruptions: [],
    });

describe('getProduceForkLoginResult', () => {
    beforeEach(() => {
        setLocation('https://account.proton.me');
        vi.clearAllMocks();
        // For the app switcher shown when a fork is refused
        mockQueryAvailableAppsWithTiers.mockResolvedValue([
            { app: APPS.PROTONMAIL, tier: null },
            { app: APPS.PROTONDRIVE, tier: null },
        ]);
        mockProduceFork.mockResolvedValue({} as Awaited<ReturnType<typeof produceFork>>);
    });

    it.each([
        ['an OAuth', SessionSource.Oauth],
        ['an MSP', SessionSource.Msp],
    ])('refuses %s session forking to an app', async (_, source) => {
        const result = await setup({ source, app: APPS.PROTONDRIVE });

        expect(result).toMatchObject({
            type: 'app-switcher',
            payload: { error: { type: 'unsupported-app', app: APPS.PROTONDRIVE } },
        });
        expect(mockProduceFork).not.toHaveBeenCalled();
    });

    it('lets an OAuth session fork to the VPN browser extension', async () => {
        const result = await setup({ source: SessionSource.Oauth, app: APPS.PROTONVPNBROWSEREXTENSION });

        expect(result.type).toBe('auth-ext');
    });

    it('forks to an app', async () => {
        const result = await setup({ app: APPS.PROTONDRIVE });

        expect(result.type).toBe('done');
        expect(mockProduceFork).toHaveBeenCalled();
    });

    it('leaves an SSO account without keys to the fork API, and shows its refusal as an unsupported app', async () => {
        mockProduceFork.mockRejectedValue({
            data: { Code: API_CUSTOM_ERROR_CODES.SSO_APPLICATION_INVALID, Error: 'This application is not supported' },
        });

        const result = await setup({ user: ssoUserWithoutKeys, app: APPS.PROTONPASS });

        expect(mockProduceFork).toHaveBeenCalled();
        expect(result).toMatchObject({
            type: 'app-switcher',
            payload: { error: { type: 'unsupported-app', app: APPS.PROTONPASS } },
        });
    });

    it.each([APPS.PROTONMAIL, APPS.PROTONCALENDAR, APPS.PROTONCONTACTS])(
        'shows an external account that cannot create a Proton address to ask its administrator, for %s',
        async (app) => {
            const result = await setup({ user: externalUserWithoutProtonAddressCreation, app });

            expect(result).toMatchObject({
                type: 'setup-address',
                location: '/setup-proton-address',
                payload: { app },
            });
            expect(mockProduceFork).not.toHaveBeenCalled();
        }
    );

    it.each([APPS.PROTONMAIL, APPS.PROTONCALENDAR])(
        'asks a non-private external administrator for its Proton address before forking to %s',
        async (app) => {
            const result = await setup({ user: nonPrivateExternalAdmin, app });

            expect(result).toMatchObject({ type: 'setup-address', payload: { app } });
            expect(mockProduceFork).not.toHaveBeenCalled();
        }
    );

    it('forks a non-private external administrator with a BYOE address to Mail without asking for a Proton address', async () => {
        const result = await setup({ user: nonPrivateBYOEAdmin, app: APPS.PROTONMAIL });

        expect(result.type).toBe('done');
        expect(mockProduceFork).toHaveBeenCalled();
    });

    it('asks a non-private external administrator with a BYOE address for its Proton address before forking to Calendar', async () => {
        const result = await setup({ user: nonPrivateBYOEAdmin, app: APPS.PROTONCALENDAR });

        expect(result).toMatchObject({ type: 'setup-address', payload: { app: APPS.PROTONCALENDAR } });
        expect(mockProduceFork).not.toHaveBeenCalled();
    });

    it('does not ask a picked account without keys for its password when it can only ask its administrator', async () => {
        const session = {
            ...getSession(SessionSource.Proton, { ...externalUserWithoutProtonAddressCreation, Keys: [] }),
            flow: 'switch' as const,
        };

        const result = await getProduceForkLoginResult({
            api: vi.fn() as unknown as Api,
            data: getForkData(APPS.PROTONMAIL),
            session,
            paths,
            completedInterruptions: [],
        });

        expect(result).toMatchObject({ type: 'setup-address', payload: { app: APPS.PROTONMAIL } });
    });

    it('asks an external account with keys for its Proton address before forking to Mail', async () => {
        const result = await setup({ user: externalUser, app: APPS.PROTONMAIL });

        expect(result).toMatchObject({ type: 'setup-address', payload: { app: APPS.PROTONMAIL } });
        expect(mockProduceFork).not.toHaveBeenCalled();
    });

    it('asks a picked external account without keys for its password before its address', async () => {
        const api = vi.fn() as unknown as Api;
        const session = { ...getSession(SessionSource.Proton, { ...externalUser, Keys: [] }), flow: 'switch' as const };
        const data = getForkData(APPS.PROTONMAIL);

        expect(
            await getProduceForkLoginResult({ api, data, session, paths, completedInterruptions: [] })
        ).toMatchObject({
            type: 'reauth',
        });
        // The reauth kept the password
        expect(
            await getProduceForkLoginResult({
                api,
                data,
                session: { ...session, loginPassword: 'password' },
                paths,
                completedInterruptions: ['reauth'],
            })
        ).toMatchObject({ type: 'setup-address' });
        expect(mockProduceFork).not.toHaveBeenCalled();
    });

    it('forks an external account to Drive, which needs no Proton address', async () => {
        const result = await setup({ user: externalUser, app: APPS.PROTONDRIVE });

        expect(result.type).toBe('done');
        expect(mockProduceFork).toHaveBeenCalled();
    });

    it.each([APPS.PROTONMAIL, APPS.PROTONCALENDAR])(
        'leaves a global SSO account forking to %s to the fork API, rather than asking its administrator',
        async (app) => {
            mockProduceFork.mockRejectedValue({
                data: {
                    Code: API_CUSTOM_ERROR_CODES.SSO_APPLICATION_INVALID,
                    Error: 'This application is not supported',
                },
            });

            const result = await setup({ user: globalSSOUser, app });

            expect(mockProduceFork).toHaveBeenCalled();
            expect(result).toMatchObject({
                type: 'app-switcher',
                payload: { error: { type: 'unsupported-app', app } },
            });
        }
    );

    it('asks for the desktop consent, without a location, before forking to a proton:// redirect', async () => {
        const data: ProduceForkData = {
            type: SSOType.Proton,
            payload: {
                forkParameters: {
                    app: APPS.PROTONMAIL,
                    state: 'state',
                    destination: getForkDestination({
                        app: APPS.PROTONMAIL,
                        redirectUrl: 'proton-mail://login',
                        returnUrl: undefined,
                    }),
                } as ProduceForkParametersFull,
            },
        };
        const api = vi.fn() as unknown as Api;
        const session = getSession(SessionSource.Proton, {});

        const result = await getProduceForkLoginResult({ api, data, session, paths, completedInterruptions: [] });
        expect(result).toMatchObject({ type: 'desktop-fork-consent', payload: { app: APPS.PROTONMAIL } });
        expect(result.payload).not.toHaveProperty('location');
        expect(api).not.toHaveBeenCalled();
        expect(mockProduceFork).not.toHaveBeenCalled();

        await getProduceForkLoginResult({
            api,
            data,
            session,
            paths,
            completedInterruptions: ['desktop-fork-consent'],
        });
        expect(mockProduceFork).toHaveBeenCalled();
    });

    it.each([
        ['a localhost redirect', 'http://localhost:32167', true],
        ['an https redirect on the Proton domain', 'https://new-calendar.proton.me', false],
    ])('asks for consent for %s: %s', async (_, redirectUrl, asks) => {
        const data: ProduceForkData = {
            type: SSOType.Proton,
            payload: {
                forkParameters: {
                    app: APPS.PROTONCALENDAR,
                    state: 'state',
                    destination: getForkDestination({ app: APPS.PROTONCALENDAR, redirectUrl, returnUrl: undefined }),
                } as ProduceForkParametersFull,
            },
        };

        const result = await getProduceForkLoginResult({
            api: vi.fn() as unknown as Api,
            data,
            session: getSession(SessionSource.Proton, {}),
            paths,
            completedInterruptions: [],
        });

        expect(result.type === 'fork-redirect-consent').toBe(asks);
        expect(mockProduceFork).toHaveBeenCalledTimes(asks ? 0 : 1);
    });

    describe('the code desktop flow', () => {
        const userCode = 'ABCD2345';
        const data: ProduceForkData = {
            type: SSOType.Proton,
            payload: {
                forkParameters: {
                    app: APPS.PROTONPASS,
                    state: 'state',
                    destination: getDefaultDestination(APPS.PROTONPASS),
                } as ProduceForkParametersFull,
                desktopForkParameters: {
                    app: APPS.PROTONPASS,
                    qrCodePayload: { version: 0, userCode, encodedBytes: undefined, childClientId: 'macos-pass' },
                },
            },
        };

        it('shows where the device with the code is on the desktop consent', async () => {
            const api = vi.fn(async () => ({ Code: 1000, IP: '1.2.3.4', CountryCode: 'CH' }));

            const result = await getProduceForkLoginResult({
                api: api as unknown as Api,
                data,
                session: getSession(SessionSource.Proton, {}),
                paths,
                completedInterruptions: [],
            });

            expect(api).toHaveBeenCalledWith(
                expect.objectContaining({
                    method: 'get',
                    url: `auth/v4/sessions/forks/code/${userCode}`,
                    silence: true,
                })
            );
            expect(result).toMatchObject({
                type: 'desktop-fork-consent',
                payload: { location: { IP: '1.2.3.4', CountryCode: 'CH' } },
            });
            // Nothing is shared with the device before the consent
            expect(mockSignInWithAnotherDevicePush).not.toHaveBeenCalled();
        });

        it('still asks for the desktop consent when the location cannot be loaded', async () => {
            const result = await getProduceForkLoginResult({
                api: vi.fn(async () => Promise.reject(new Error('offline'))) as unknown as Api,
                data,
                session: getSession(SessionSource.Proton, {}),
                paths,
                completedInterruptions: [],
            });

            expect(result).toMatchObject({ type: 'desktop-fork-consent', payload: { location: undefined } });
        });

        // The API's answer once the code expired or was used
        const invalidCodeError = {
            status: 422,
            data: { Code: API_CUSTOM_ERROR_CODES.NOT_FOUND, Error: 'Invalid code' },
        };

        it('says the code is no longer valid instead of asking for the consent', async () => {
            const result = await getProduceForkLoginResult({
                api: vi.fn(async () => Promise.reject(invalidCodeError)) as unknown as Api,
                data,
                session: getSession(SessionSource.Proton, {}),
                paths,
                completedInterruptions: [],
            });

            expect(result).toMatchObject({ type: 'auth-desktop', payload: { result: { type: 'invalid-code' } } });
        });

        it('says the code is no longer valid when it expires before the push', async () => {
            mockSignInWithAnotherDevicePush.mockRejectedValueOnce(invalidCodeError);

            const result = await getProduceForkLoginResult({
                api: vi.fn() as unknown as Api,
                data,
                session: getSession(SessionSource.Proton, {}),
                paths,
                completedInterruptions: ['desktop-fork-consent'],
            });

            expect(result).toMatchObject({ type: 'auth-desktop', payload: { result: { type: 'invalid-code' } } });
        });

        it('shows the error of any other failed push', async () => {
            mockSignInWithAnotherDevicePush.mockRejectedValueOnce({
                status: 422,
                data: { Code: API_CUSTOM_ERROR_CODES.INVALID_VALUE, Error: 'Something else' },
            });

            const result = await getProduceForkLoginResult({
                api: vi.fn() as unknown as Api,
                data,
                session: getSession(SessionSource.Proton, {}),
                paths,
                completedInterruptions: ['desktop-fork-consent'],
            });

            expect(result).toMatchObject({
                type: 'auth-desktop',
                payload: { result: { type: 'error', errorMessage: 'Something else' } },
            });
        });
    });

    describe('a fork with prompt=login', () => {
        const data: ProduceForkData = {
            type: SSOType.Proton,
            payload: {
                forkParameters: {
                    app: APPS.PROTONPASS,
                    state: 'state',
                    prompt: 'login',
                    destination: getDefaultDestination(APPS.PROTONPASS),
                } as ProduceForkParametersFull,
            },
        };
        const run = (flow: AuthSession['flow'], completedInterruptions: AuthInterruption[] = []) =>
            getProduceForkLoginResult({
                api: vi.fn() as unknown as Api,
                data,
                session: { ...getSession(SessionSource.Proton, {}), flow },
                paths,
                completedInterruptions,
            });

        it.each(['switch', 'auto-resume', 'sign-in-with-another-device'] as const)(
            'asks to re-authenticate after the %s flow',
            async (flow) => {
                expect((await run(flow)).type).toBe('reauth');
            }
        );

        it('does not ask to re-authenticate after the password was just entered', async () => {
            expect((await run('login')).type).toBe('done');
        });

        it('does not ask again once the session re-authenticated', async () => {
            expect((await run('switch', ['reauth'])).type).toBe('done');
        });
    });

    describe('a browser session created only to sign in to another app', () => {
        const getProtonForkData = ({
            app,
            independent = true,
            redirectUrl,
        }: {
            app: APP_NAMES;
            independent?: boolean;
            redirectUrl?: string;
        }): ProduceForkData => ({
            type: SSOType.Proton,
            payload: {
                forkParameters: {
                    app,
                    state: 'state',
                    independent,
                    destination: getForkDestination({ app, redirectUrl, returnUrl: undefined }),
                } as ProduceForkParametersFull,
            },
        });
        /** A session whose sign-in asked the API for an ephemeral session */
        const getEphemeralSession = (flow: AuthSession['flow'] = 'login'): AuthSession => {
            const session = getSession(SessionSource.Proton, {});
            return {
                ...session,
                flow,
                data: { ...session.data, persistedSession: { ...session.data.persistedSession, ephemeral: true } },
            };
        };
        const run = (
            data: ProduceForkData,
            session: AuthSession = getEphemeralSession(),
            completedInterruptions: AuthInterruption[] = []
        ) =>
            getProduceForkLoginResult({
                api: vi.fn(async () => ({ Selector: 'selector', IP: '1.2.3.4', CountryCode: 'CH' })) as unknown as Api,
                data,
                session,
                paths,
                completedInterruptions,
            });

        it('is signed out once the extension has its session', async () => {
            const session = getEphemeralSession();
            const result = await run(getProtonForkData({ app: APPS.PROTONPASSBROWSEREXTENSION }), session);

            expect(signOutEphemeralSession).toHaveBeenCalledWith(expect.anything(), session.data.persistedSession);
            expect(result.type).toBe('auth-ext');
        });

        const desktopForkData: ProduceForkData = {
            type: SSOType.Proton,
            payload: {
                forkParameters: {
                    app: APPS.PROTONPASS,
                    state: 'state',
                    destination: getDefaultDestination(APPS.PROTONPASS),
                } as ProduceForkParametersFull,
                desktopForkParameters: {
                    app: APPS.PROTONPASS,
                    qrCodePayload: {
                        version: 0,
                        userCode: 'ABCD2345',
                        encodedBytes: undefined,
                        childClientId: 'macos-pass',
                    },
                },
            },
        };

        it('is signed out after the push to a desktop app, not before its consent', async () => {
            const session = getEphemeralSession();

            expect((await run(desktopForkData, session)).type).toBe('desktop-fork-consent');
            expect(signOutEphemeralSession).not.toHaveBeenCalled();

            const result = await run(desktopForkData, session, ['desktop-fork-consent']);
            expect(mockSignInWithAnotherDevicePush).toHaveBeenCalled();
            expect(signOutEphemeralSession).toHaveBeenCalled();
            expect(result).toMatchObject({
                type: 'auth-desktop',
                payload: { childClientId: 'macos-pass', openUrl: undefined, result: { type: 'success' } },
            });
        });

        it("opens the desktop app's deep link from the destination once pushed", async () => {
            const data: ProduceForkData = {
                ...desktopForkData,
                payload: {
                    ...desktopForkData.payload,
                    forkParameters: {
                        ...desktopForkData.payload.forkParameters,
                        destination: getForkDestination({
                            app: APPS.PROTONPASS,
                            redirectUrl: 'protonpass://login',
                            returnUrl: undefined,
                        }),
                    },
                },
            };

            const result = await run(data, getEphemeralSession(), ['desktop-fork-consent']);
            expect(result).toMatchObject({ type: 'auth-desktop', payload: { openUrl: 'protonpass://login' } });
        });

        it('is kept after a failed push to a desktop app, so a reload can try again', async () => {
            mockSignInWithAnotherDevicePush.mockRejectedValueOnce(new Error('Network error'));

            const result = await run(desktopForkData, getEphemeralSession(), ['desktop-fork-consent']);

            expect(result).toMatchObject({ type: 'auth-desktop', payload: { result: { type: 'error' } } });
            expect(signOutEphemeralSession).not.toHaveBeenCalled();
        });

        it('is signed out after the push of a deep link', async () => {
            vi.mocked(getProduceForkUrl).mockReturnValueOnce(new URL('proton-mail://login#selector=fork'));
            const data = getProtonForkData({ app: APPS.PROTONMAIL, redirectUrl: 'proton-mail://login' });
            const session = getEphemeralSession();

            const result = await run(data, session, ['desktop-fork-consent']);

            expect(mockProduceFork).toHaveBeenCalled();
            expect(signOutEphemeralSession).toHaveBeenCalledWith(expect.anything(), session.data.persistedSession);
            expect(result).toMatchObject({
                type: 'auth-desktop',
                payload: { openUrl: 'proton-mail://login#selector=fork' },
            });
        });

        it('is signed out when the app is not available to the user', async () => {
            const session = getEphemeralSession();

            const result = await getProduceForkLoginResult({
                // Refuses the extension's push fork
                api: vi.fn(async () =>
                    Promise.reject({
                        data: {
                            Code: API_CUSTOM_ERROR_CODES.SSO_APPLICATION_INVALID,
                            Error: 'This application is not supported',
                        },
                    })
                ) as unknown as Api,
                data: getProtonForkData({ app: APPS.PROTONVPNBROWSEREXTENSION }),
                session,
                paths,
                completedInterruptions: [],
            });

            expect(result).toMatchObject({ type: 'app-switcher', payload: { error: { type: 'unsupported-app' } } });
            expect(signOutEphemeralSession).toHaveBeenCalledWith(expect.anything(), session.data.persistedSession);
        });

        it('is signed out after the handover when the sign-in resumes it, after a reload or an upgrade', async () => {
            const session = getEphemeralSession('auto-resume');

            const result = await run(getProtonForkData({ app: APPS.PROTONPASSBROWSEREXTENSION }), session);

            expect(signOutEphemeralSession).toHaveBeenCalledWith(expect.anything(), session.data.persistedSession);
            expect(result.type).toBe('auth-ext');
        });

        it('still completes the handover when it cannot be signed out, leaving it for the API to end', async () => {
            vi.mocked(signOutEphemeralSession).mockRejectedValueOnce(new Error('offline'));

            const result = await run(getProtonForkData({ app: APPS.PROTONPASSBROWSEREXTENSION }));

            expect(result).toMatchObject({ type: 'auth-ext', payload: { type: 'success' } });
        });

        it('is kept when its sign-in did not ask for an ephemeral session', async () => {
            const session = { ...getSession(SessionSource.Proton, {}), flow: 'switch' as const };

            const result = await run(getProtonForkData({ app: APPS.PROTONPASSBROWSEREXTENSION }), session);

            expect(signOutEphemeralSession).not.toHaveBeenCalled();
            expect(result.type).toBe('auth-ext');
        });
    });

    it('lets an external account that cannot create a Proton address fork to Drive', async () => {
        const result = await setup({ user: externalUserWithoutProtonAddressCreation, app: APPS.PROTONDRIVE });

        expect(result.type).toBe('done');
    });
});
