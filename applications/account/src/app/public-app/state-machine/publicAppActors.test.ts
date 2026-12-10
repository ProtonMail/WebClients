import { createMemoryHistory } from 'history';
import { type AnyEventObject, createActor, createMachine, toPromise } from 'xstate';

import { getActiveSessions } from '@proton/shared/lib/authentication/persistedSessionHelper';
import { APPS } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { UnleashClient } from '@proton/unleash/UnleashClient';

import { ACCOUNT_PATHS } from '../../accountPaths';
import { type ProduceForkData, type ProtonForkData, SSOType } from '../actions/forkInterface';
import { getActiveSessionLoginResult } from '../actions/getActiveSessionLoginResult';
import { getLoginResult } from '../actions/getLoginResult';
import { getProduceForkLoginResult } from '../actions/getProduceForkLoginResult';
import type { LoginResult, LoginStep } from '../actions/interface';
import { getAppSwitcherState } from '../appSwitcher/appSwitcherState';
import type { AuthSession } from '../authSession';
import { handleProtonFork } from '../fork/handleProtonFork';
import type { SavedFork } from '../fork/persistedForkState';
import { createPublicAppActors } from './publicAppActors';
import { getPublicAppPaths, publicAppStateMachine } from './publicAppStateMachine';

vi.mock('@proton/shared/lib/authentication/persistedSessionHelper', async () => {
    const actual = await vi.importActual<any>('@proton/shared/lib/authentication/persistedSessionHelper');
    return { ...actual, getActiveSessions: vi.fn(actual.getActiveSessions) };
});

vi.mock('../actions/getActiveSessionLoginResult', async () => {
    const actual = await vi.importActual<any>('../actions/getActiveSessionLoginResult');
    return { getActiveSessionLoginResult: vi.fn(actual.getActiveSessionLoginResult) };
});

vi.mock('../actions/getLoginResult', () => ({ getLoginResult: vi.fn() }));

vi.mock('../actions/getProduceForkLoginResult', () => ({
    getProduceForkLoginResult: vi.fn(async () => ({
        type: 'done',
        payload: { url: new URL('https://pass.proton.me') },
    })),
}));

vi.mock('../appSwitcher/appSwitcherState', () => ({
    getAppSwitcherState: vi.fn(async ({ session }) => ({ session, availableApps: [] })),
}));

vi.mock('../fork/handleProtonFork', async () => {
    const actual = await vi.importActual<any>('../fork/handleProtonFork');
    return { handleProtonFork: vi.fn(actual.handleProtonFork) };
});

vi.mock('../localePrefix', () => ({
    stripLocaleTagPrefix: (pathname: string) => ({ localePrefix: pathname.match(/^\/(de|fr)\//)?.[1] ?? '' }),
    getLocaleMapping: (localeCode: string) => localeCode,
}));

describe('watchLanguage', () => {
    it('tells the machine when the user picks another language, until it stops', () => {
        const history = createMemoryHistory({ initialEntries: ['/de/login'] });
        const { watchLanguage } = createPublicAppActors({
            api: vi.fn() as unknown as Api,
            history,
            unleashClient: {} as UnleashClient,
        });
        const received: AnyEventObject[] = [];
        const parent = createActor(
            createMachine({
                invoke: { src: watchLanguage, input: 'de' },
                on: { '*': { actions: ({ event }) => received.push(event) } },
            })
        ).start();

        history.push('/de/signup');
        history.push('/fr/signup');
        history.push('/fr/login');
        expect(received).toEqual([{ type: 'language.changed', localePrefix: 'fr' }]);

        parent.stop();
        history.push('/login');
        expect(received).toHaveLength(1);
    });
});

describe('resolve', () => {
    const { resolve } = createPublicAppActors({
        api: vi.fn() as unknown as Api,
        history: createMemoryHistory(),
        unleashClient: {} as UnleashClient,
    });
    const run = (pathname: string, savedFork: SavedFork | null = null) => {
        const location = { pathname, search: '', hash: '', state: undefined, localePrefix: '' };
        const { context } = createActor(publicAppStateMachine, {
            input: { location, initialSessions: [], savedFork },
        }).getSnapshot();
        return toPromise(createActor(resolve, { input: context }).start());
    };

    it('reads the sessions outside the fork routes', async () => {
        await expect(run(ACCOUNT_PATHS.LOGIN)).resolves.toMatchObject({
            forkState: null,
            sessions: [],
            loginResult: { type: 'sessions-switcher' },
        });
    });

    it.each([
        { name: 'without a saved sign-in', fork: null, includeEphemeral: false },
        {
            name: 'for the saved sign-in it continues',
            fork: {
                type: SSOType.Proton,
                payload: { forkParameters: { app: APPS.PROTONPASS } },
            } as unknown as ProduceForkData,
            includeEphemeral: true,
        },
    ])('reads the ephemeral sessions of sign-ins for another app only $name', async ({ fork, includeEphemeral }) => {
        await run(ACCOUNT_PATHS.LOGIN, fork && { fork, interruptions: undefined });
        expect(getActiveSessions).toHaveBeenLastCalledWith(expect.objectContaining({ includeEphemeral }));
    });

    it('signs in without the fork when its link misses its parameters', async () => {
        await expect(run(ACCOUNT_PATHS.AUTHORIZE)).resolves.toEqual({
            forkState: null,
            loginResult: { type: 'login', location: expect.stringContaining(ACCOUNT_PATHS.LOGIN), payload: null },
        });
    });

    // Without the 3 seconds and page reloads that wrapUnloadError gives errors that aren't from the API
    it('rejects a desktop sign-in link without its parameters right away', async () => {
        await expect(run(ACCOUNT_PATHS.DESKTOP_SIGN_IN)).rejects.toThrow('Invalid app specified');
    });
});

describe("a login's outcome", () => {
    const { resolve, login } = createPublicAppActors({
        api: vi.fn() as unknown as Api,
        history: createMemoryHistory(),
        unleashClient: {} as UnleashClient,
    });
    const session = { data: { UID: 'uid' } } as unknown as AuthSession;
    const passFork = {
        type: SSOType.Proton,
        payload: { forkParameters: { app: APPS.PROTONPASS } },
    } as unknown as ProtonForkData;
    const forkStep: LoginStep = { type: 'produce-fork', payload: { session, data: passFork } };
    const getContext = (pathname: string, UID: string) => {
        const location = { pathname, search: '', hash: '', state: undefined, localePrefix: '' };
        const savedFork: SavedFork = {
            fork: passFork,
            interruptions: { UID, interruptions: ['reauth', 'desktop-fork-consent'] },
        };
        return createActor(publicAppStateMachine, { input: { location, initialSessions: [], savedFork } }).getSnapshot()
            .context;
    };

    it.each([
        {
            name: 'the session that went through it',
            UID: 'uid',
            completedInterruptions: ['reauth', 'desktop-fork-consent'],
        },
        { name: 'no other session', UID: 'other', completedInterruptions: [] },
    ])(
        'counts what the saved fork went through for $name, signing in to the saved fork the page continues',
        async ({ UID, completedInterruptions }) => {
            vi.mocked(getActiveSessionLoginResult).mockReturnValueOnce(forkStep);

            const output = await toPromise(
                createActor(resolve, { input: getContext(ACCOUNT_PATHS.LOGIN, UID) }).start()
            );

            expect(getProduceForkLoginResult).toHaveBeenLastCalledWith(
                expect.objectContaining({ session, completedInterruptions })
            );
            expect(output).toMatchObject({
                loginResult: { type: 'done' },
                forkSignIn: { session, completedInterruptions },
            });
        }
    );

    it("doesn't count what the saved fork went through for a new fork from the fork URL", async () => {
        vi.mocked(handleProtonFork).mockResolvedValueOnce({ type: 'login', payload: { fork: passFork, session } });

        await toPromise(createActor(resolve, { input: getContext(ACCOUNT_PATHS.AUTHORIZE, 'uid') }).start());

        expect(getProduceForkLoginResult).toHaveBeenLastCalledWith(
            expect.objectContaining({ completedInterruptions: [] })
        );
    });

    it("doesn't count what the saved fork went through for a session signing in after the page loaded", async () => {
        vi.mocked(getLoginResult).mockReturnValueOnce(forkStep);
        const context = getContext(ACCOUNT_PATHS.LOGIN, 'uid');

        await toPromise(createActor(login, { input: { context, session, completedInterruptions: [] } }).start());

        expect(getProduceForkLoginResult).toHaveBeenLastCalledWith(
            expect.objectContaining({ completedInterruptions: [] })
        );
    });

    it('signs in without a fork for a step that is a result', async () => {
        const result: LoginResult = { type: 'sessions-switcher', location: ACCOUNT_PATHS.SWITCH, payload: null };
        vi.mocked(getLoginResult).mockReturnValueOnce(result);
        vi.mocked(getProduceForkLoginResult).mockClear();
        const context = getContext(ACCOUNT_PATHS.LOGIN, 'uid');

        const output = await toPromise(
            createActor(login, { input: { context, session, completedInterruptions: [] } }).start()
        );

        expect(output).toEqual({ loginResult: result });
        expect(getProduceForkLoginResult).not.toHaveBeenCalled();
    });

    it('loads the apps the app switcher lists before it shows', async () => {
        vi.mocked(getLoginResult).mockReturnValueOnce({
            type: 'load-app-switcher',
            payload: { session },
        });
        const context = getContext(ACCOUNT_PATHS.LOGIN, 'uid');

        const output = await toPromise(
            createActor(login, { input: { context, session, completedInterruptions: [] } }).start()
        );

        expect(getAppSwitcherState).toHaveBeenCalledWith(expect.objectContaining({ session }));
        expect(output).toEqual({
            loginResult: {
                type: 'app-switcher',
                location: getPublicAppPaths(context).appSwitcher,
                payload: { session, availableApps: [] },
            },
        });
    });
});
