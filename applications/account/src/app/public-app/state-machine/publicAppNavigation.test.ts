import { createMemoryHistory } from 'history';
import { createActor, fromCallback } from 'xstate';

import { sendExtensionMessage } from '@proton/shared/lib/browser/extension';
import { APPS } from '@proton/shared/lib/constants';
import { replaceUrl } from '@proton/shared/lib/helpers/browser';

import { ACCOUNT_PATHS } from '../../accountPaths';
import type { LoginResult } from '../actions/interface';
import { createPublicAppNavigation } from './publicAppNavigation';
import { publicAppStateMachine } from './publicAppStateMachine';

vi.mock('@proton/shared/lib/helpers/browser', async () => ({
    ...(await vi.importActual<any>('@proton/shared/lib/helpers/browser')),
    replaceUrl: vi.fn(),
}));

vi.mock('@proton/shared/lib/browser/extension', async () => ({
    ...(await vi.importActual<any>('@proton/shared/lib/browser/extension')),
    sendExtensionMessage: vi.fn(async () => ({})),
}));

describe('createPublicAppNavigation', () => {
    // React renders a new machine state in a microtask it queues when the actor notifies its subscribers: the
    // navigation has to run before it, so the routes render the new state and the new location together
    it('navigates before the render the new state schedules', async () => {
        const history = createMemoryHistory();
        const order: string[] = [];
        const actor = createActor(
            publicAppStateMachine.provide({
                actors: { watchLanguage: fromCallback(() => {}) },
                actions: createPublicAppNavigation(history),
            }),
            {
                input: {
                    location: {
                        pathname: ACCOUNT_PATHS.SIGNUP,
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
        actor.subscribe(() => queueMicrotask(() => order.push('render')));
        history.listen((location) => order.push(location.pathname));

        actor.send({ type: 'externalSSO.partnerSignedIn', token: 'token', uid: 'uid' });
        expect(order).toEqual([]);

        await Promise.resolve();
        expect(order).toEqual([ACCOUNT_PATHS.OAUTH_PARTNERS, 'render']);
    });

    it('pushes a location, so going back returns to the page it left', async () => {
        const history = createMemoryHistory({ initialEntries: [ACCOUNT_PATHS.APP_SWITCHER] });
        const { pushLocation } = createPublicAppNavigation(history);

        pushLocation(undefined, { path: ACCOUNT_PATHS.SWITCH });
        await Promise.resolve();
        expect(history.location.pathname).toBe(ACCOUNT_PATHS.SWITCH);
        history.goBack();

        expect(history.location.pathname).toBe(ACCOUNT_PATHS.APP_SWITCHER);
    });

    it('replaces a fork URL it leaves, so going back skips it', async () => {
        const history = createMemoryHistory({ initialEntries: ['/start', ACCOUNT_PATHS.AUTHORIZE] });
        const { followLoginResult } = createPublicAppNavigation(history);

        followLoginResult(undefined, {
            result: { type: 'sessions-switcher', location: ACCOUNT_PATHS.SWITCH, payload: null },
        });
        await Promise.resolve();
        history.goBack();

        expect(history.location.pathname).toBe('/start');
    });

    it('opens the desktop app once its sign-in result shows', async () => {
        const history = createMemoryHistory({ initialEntries: [ACCOUNT_PATHS.AUTH_DESKTOP_CONSENT] });
        const { followLoginResult } = createPublicAppNavigation(history);
        const result = {
            type: 'auth-desktop',
            location: ACCOUNT_PATHS.AUTH_DESKTOP,
            payload: {
                app: APPS.PROTONPASS,
                childClientId: 'macos-pass',
                openUrl: 'proton-pass://signed-in',
                result: { type: 'success' },
            },
        } as LoginResult;

        followLoginResult(undefined, { result });
        expect(replaceUrl).not.toHaveBeenCalled();
        await Promise.resolve();

        expect(history.location.pathname).toBe(ACCOUNT_PATHS.AUTH_DESKTOP);
        expect(replaceUrl).toHaveBeenCalledWith('proton-pass://signed-in');
    });

    it.each([
        { type: 'success', sent: true },
        { type: 'error', sent: false },
    ] as const)('tells the extension once its sign-in result shows: $type', async ({ type, sent }) => {
        vi.mocked(sendExtensionMessage).mockClear();
        const history = createMemoryHistory({ initialEntries: [ACCOUNT_PATHS.AUTHORIZE] });
        const { followLoginResult } = createPublicAppNavigation(history);
        const app = APPS.PROTONPASSBROWSEREXTENSION;
        const result = {
            type: 'auth-ext',
            location: ACCOUNT_PATHS.AUTH_EXTENSION,
            payload: { type, app },
        } as LoginResult;

        followLoginResult(undefined, { result });
        await Promise.resolve();

        expect(history.location.pathname).toBe(ACCOUNT_PATHS.AUTH_EXTENSION);
        expect(vi.mocked(sendExtensionMessage).mock.calls).toEqual(sent ? [[{ type: 'auth-ext' }, { app }]] : []);
    });
});
