import { getIs401Error } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { InvalidPersistentSessionError } from '@proton/shared/lib/authentication/error';
import { ForkType } from '@proton/shared/lib/authentication/fork/constants';
import {
    getProduceForkDestination,
    getProduceForkParameters,
    getRequiredForkParameters,
} from '@proton/shared/lib/authentication/fork/produce';
import {
    type GetActiveSessionsResult,
    getActiveSessions,
    resumeSession,
} from '@proton/shared/lib/authentication/persistedSessionHelper';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { type ProtonForkData, SSOType, getWebForkDelivery } from '../actions/forkInterface';
import type { AuthSession } from '../authSession';

type ProtonForkResult =
    | { type: 'invalid' }
    | { type: 'login'; payload: { fork: ProtonForkData; session: AuthSession } }
    | { type: 'switch'; payload: { fork: ProtonForkData; activeSessionsResult: GetActiveSessionsResult } };

const handleActiveSessions = (
    activeSessionsResult: GetActiveSessionsResult,
    fork: ProtonForkData
): ProtonForkResult => ({
    type: 'switch',
    payload: { fork, activeSessionsResult },
});

export const handleProtonFork = async ({ api }: { api: Api }): Promise<ProtonForkResult> => {
    const searchParams = new URLSearchParams(window.location.search);
    const forkParameters = getProduceForkParameters(searchParams);
    if (!getRequiredForkParameters(forkParameters)) {
        return {
            type: 'invalid',
        } as const;
    }

    const fork: ProtonForkData = {
        type: SSOType.Proton,
        payload: {
            forkParameters,
            delivery: getWebForkDelivery(
                forkParameters.app,
                getProduceForkDestination(searchParams, forkParameters.app)
            ),
        },
    };
    const localID = forkParameters.localID;
    // A switch fork type is an explicit request for the account switcher, so it takes priority over
    // silently resuming the requested session. getActiveSessionLoginResult owns that routing, and it
    // applies the same fork type condition before auto-signing in.
    if (localID === undefined || forkParameters.forkType === ForkType.SWITCH) {
        const activeSessionsResult = await getActiveSessions({ api, email: forkParameters.email, localID });
        return handleActiveSessions(activeSessionsResult, fork);
    }

    try {
        // Resume the session, to produce the fork with it
        const resumedSessionResult = await resumeSession({ api, localID });
        return { type: 'login', payload: { fork, session: { data: resumedSessionResult, flow: 'auto-resume' } } };
    } catch (e: any) {
        if (e instanceof InvalidPersistentSessionError || getIs401Error(e)) {
            const activeSessionsResult = await getActiveSessions({
                api,
                email: forkParameters.email,
                localID,
            });
            return handleActiveSessions(activeSessionsResult, fork);
        }
        throw e;
    }
};
