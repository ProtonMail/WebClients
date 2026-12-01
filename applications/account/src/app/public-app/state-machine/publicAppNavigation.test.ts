import { createMemoryHistory } from 'history';
import { createActor, fromCallback } from 'xstate';

import { ACCOUNT_PATHS } from '../../accountPaths';
import { createPublicAppNavigation } from './publicAppNavigation';
import { publicAppStateMachine } from './publicAppStateMachine';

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
                    initialSessionsLength: 0,
                    savedFork: null,
                },
            }
        ).start();
        actor.subscribe(() => queueMicrotask(() => order.push('render')));
        history.listen((location) => order.push(location.pathname));

        actor.send({
            type: 'login.resulted',
            result: { type: 'sessions-switcher', location: ACCOUNT_PATHS.SWITCH, payload: null },
        });
        expect(order).toEqual([]);

        await Promise.resolve();
        expect(order).toEqual([ACCOUNT_PATHS.SWITCH, 'render']);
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
});
