import { createActorContext } from '@xstate/react';
import type * as H from 'history';

import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import type { PersistedSession } from '@proton/shared/lib/authentication/SessionInterface';

import { clearForkState, saveForkState, takeSavedFork } from '../fork/persistedForkState';
import { stripLocaleTagPrefix } from '../localePrefix';
import type { PublicAppServices } from './PublicAppServices';
import { createPublicAppActors } from './publicAppActors';
import { createPublicAppNavigation } from './publicAppNavigation';
import { type PublicAppMachineInput, publicAppStateMachine } from './publicAppStateMachine';

export const PublicAppContext = createActorContext(publicAppStateMachine);

/** The public app machine with its actors and navigation, and its input: built once, when the app starts. */
export const createPublicAppMachine = ({
    services,
    history,
    initialSessions,
}: {
    services: PublicAppServices;
    history: H.History;
    initialSessions: PersistedSession[];
}) => {
    const { pathname, localePrefix } = stripLocaleTagPrefix(history.location.pathname);
    const input: PublicAppMachineInput = {
        location: { ...history.location, pathname, localePrefix },
        initialSessions,
        savedFork: takeSavedFork(),
    };
    const logic = publicAppStateMachine.provide({
        actors: createPublicAppActors({
            api: getSilentApi(services.api),
            history,
            unleashClient: services.unleashClient,
        }),
        actions: {
            ...createPublicAppNavigation(history),
            saveFork: (_, { fork, interruptions }) => {
                if (fork) {
                    saveForkState(fork, interruptions);
                }
            },
            forgetFork: () => clearForkState(),
        },
    });
    return { logic, input };
};
