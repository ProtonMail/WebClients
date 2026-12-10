import { fromPromise } from 'xstate';

import { getUIDApi } from '@proton/shared/lib/api/helpers/customConfig';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { signOutAllExternalSessions } from '../../lite-app/actions/sign-out/api';
import type { AuthSession, OnLoginCallbackResult } from '../authSession';

export interface SessionLimitServices {
    api: Api;
    /** The session the fork was refused for, which stays signed in. */
    session: AuthSession;
    /** Signs in again with the same session. */
    retry: () => Promise<OnLoginCallbackResult>;
}

export const createSessionLimitActors = ({ api, session, retry }: SessionLimitServices) => ({
    /** Signs out every other session of the user with the token from the API's message, keeping this one. */
    signOutOthers: fromPromise<unknown, string>(({ input: token }) =>
        getUIDApi(session.data.UID, api)({ ...signOutAllExternalSessions(token), silence: true })
    ),
    retry: fromPromise<OnLoginCallbackResult>(retry),
});

export type SessionLimitActors = ReturnType<typeof createSessionLimitActors>;
