import { Product } from '@proton/shared/lib/ProductEnum';
import { SessionSource } from '@proton/shared/lib/authentication/SessionInterface';
import {
    type ProduceForkParametersFull,
    getProduceForkDestination,
} from '@proton/shared/lib/authentication/fork/produce';
import { APPS } from '@proton/shared/lib/constants';
import { UserType } from '@proton/shared/lib/interfaces/User';
import { buildUser } from '@proton/shared/testing/buildUser';

import type { AppIntent, AuthInterruption, AuthSession } from '../authSession';
import { getPaths } from '../helper';
import { type ProduceForkData, SSOType } from './forkInterface';
import { getLoginResult } from './getLoginResult';

const getSignupUrl = async ({
    appIntent,
    preAppIntent,
}: {
    appIntent?: AppIntent;
    preAppIntent?: typeof APPS.PROTONMAIL;
}) => {
    const initialSearchParams = new URLSearchParams();
    const session = {
        flow: 'signup',
        appIntent,
        data: { localID: 1, User: { Flags: {} }, persistedSession: {} },
    } as unknown as AuthSession;

    const result = await getLoginResult({
        session,
        initialSearchParams,
        preAppIntent,
        paths: getPaths({
            maybeLocalePrefix: '',
            forkState: undefined,
            app: undefined,
            productParam: undefined,
            searchParams: initialSearchParams,
        }),
    });

    if (result.type !== 'done' || !result.payload.url) {
        throw new Error('Expected a done result with an url');
    }
    return new URL(result.payload.url.toString());
};

describe('getLoginResult signup redirect', () => {
    it('tells that the signup is a mail signup when the app comes from the app intent', async () => {
        const url = await getSignupUrl({ appIntent: { app: APPS.PROTONMAIL } });

        expect(url.searchParams.get('welcome')).toBe('true');
        expect(url.searchParams.get('signupProduct')).toBe(Product.Mail);
    });

    it('tells that the signup is a mail signup when the app comes from the page', async () => {
        const url = await getSignupUrl({ preAppIntent: APPS.PROTONMAIL });

        expect(url.searchParams.get('signupProduct')).toBe(Product.Mail);
    });

    it('does not tell the app when it was picked in the app switcher after the signup', async () => {
        const url = await getSignupUrl({
            appIntent: { app: APPS.PROTONMAIL, ref: 'product-switch' },
        });

        expect(url.searchParams.get('welcome')).toBe('true');
        expect(url.searchParams.get('ref')).toBe('product-switch');
        expect(url.searchParams.has('signupProduct')).toBe(false);
    });

    it('tells the app of the other products', async () => {
        const url = await getSignupUrl({ appIntent: { app: APPS.PROTONPASS } });

        expect(url.searchParams.get('signupProduct')).toBe(Product.Pass);
    });
});

describe('getLoginResult address setup', () => {
    const getResult = ({
        forkState,
        session: sessionOverrides,
        completedInterruptions,
    }: {
        forkState?: ProduceForkData;
        session?: Partial<AuthSession>;
        completedInterruptions?: AuthInterruption[];
    } = {}) => {
        const initialSearchParams = new URLSearchParams();
        const session = {
            flow: 'login',
            loginPassword: 'password',
            data: {
                UID: 'uid',
                localID: 1,
                User: buildUser({ Type: UserType.EXTERNAL, Keys: [] }),
                persistedSession: { source: SessionSource.Proton },
            },
            ...sessionOverrides,
        } as unknown as AuthSession;

        return getLoginResult({
            session,
            forkState,
            initialSearchParams,
            preAppIntent: APPS.PROTONMAIL,
            completedInterruptions,
            paths: getPaths({
                maybeLocalePrefix: '',
                forkState: undefined,
                app: undefined,
                productParam: undefined,
                searchParams: initialSearchParams,
            }),
        });
    };

    it('asks an external account signing in to Mail for its address in the sign-in', async () => {
        expect(await getResult()).toMatchObject({
            type: 'setup-address',
            location: '/setup-proton-address',
            payload: { app: APPS.PROTONMAIL },
        });
    });

    it('asks a picked account without keys for its password first, to protect its new keys with', async () => {
        expect(await getResult({ session: { flow: 'switch', loginPassword: undefined } })).toMatchObject({
            type: 'reauth',
            payload: { reAuthType: 'default' },
        });
    });

    it('does not ask again once the account re-authenticated, such as with its identity provider', async () => {
        expect(
            await getResult({
                session: { flow: 'switch', loginPassword: undefined },
                completedInterruptions: ['reauth'],
            })
        ).toMatchObject({ type: 'setup-address' });
    });

    it("leaves the address to a Mail fork, which asks for it after the fork's own reauth", async () => {
        const result = await getResult({
            forkState: {
                type: SSOType.Proton,
                payload: {
                    forkParameters: {
                        app: APPS.PROTONMAIL,
                        state: 'state',
                        prompt: 'login',
                    } as ProduceForkParametersFull,
                    delivery: {
                        type: 'page',
                        destination: getProduceForkDestination(new URLSearchParams(), APPS.PROTONMAIL),
                    },
                },
            },
            // Has keys, so only the fork's prompt asks for a reauth
            session: {
                flow: 'switch',
                loginPassword: undefined,
                data: {
                    UID: 'uid',
                    localID: 1,
                    User: buildUser({ Type: UserType.EXTERNAL }),
                    persistedSession: { source: SessionSource.Proton },
                },
            } as unknown as Partial<AuthSession>,
        });

        expect(result).toMatchObject({ type: 'produce-fork' });
    });
});
