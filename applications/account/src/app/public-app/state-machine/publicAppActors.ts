import type * as H from 'history';
import { type EventObject, fromCallback, fromPromise } from 'xstate';

import { loadCrypto } from '@proton/account/bootstrap';
import { revoke } from '@proton/shared/lib/api/auth';
import { getSilentApi, getUIDApi } from '@proton/shared/lib/api/helpers/customConfig';
import {
    getEmailSessionForkSearchParameter,
    getLocalIDForkSearchParameter,
} from '@proton/shared/lib/authentication/fork/validation';
import type {
    ActiveSession,
    GetActiveSessionsResult,
    ResumedSessionResult,
} from '@proton/shared/lib/authentication/persistedSessionHelper';
import { getActiveSessions, resumeSession } from '@proton/shared/lib/authentication/persistedSessionHelper';
import { removePersistedSession } from '@proton/shared/lib/authentication/persistedSessionStorage';
import { APPS } from '@proton/shared/lib/constants';
import { withUIDHeaders } from '@proton/shared/lib/fetch/headers';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import { removeDeviceRecovery } from '@proton/shared/lib/recoveryFile/storage';
import type { UnleashClient } from '@proton/unleash/UnleashClient';
import noop from '@proton/utils/noop';

import { ACCOUNT_PATHS } from '../../accountPaths';
import type { ProduceForkData } from '../actions/forkInterface';
import { getActiveSessionLoginResult } from '../actions/getActiveSessionLoginResult';
import { getLoginResult } from '../actions/getLoginResult';
import { getProduceForkLoginResult } from '../actions/getProduceForkLoginResult';
import type { ForkSignIn, LoginOutcome, LoginStep } from '../actions/interface';
import { getAppSwitcherState } from '../appSwitcher/appSwitcherState';
import type { AuthInterruption, AuthSession } from '../authSession';
import { handleDesktopFork } from '../fork/handleDesktopFork';
import { handleOAuthFork } from '../fork/handleOAuthFork';
import { handleProtonFork } from '../fork/handleProtonFork';
import type { SavedInterruptions } from '../fork/persistedForkState';
import type { Paths } from '../helper';
import { stripLocaleTagPrefix } from '../localePrefix';
import {
    type PublicAppMachineContext,
    forkPaths,
    getPublicAppPaths,
    getPublicAppPreAppIntent,
} from './publicAppStateMachine';

/** Where opening the page leads: the fork, the active sessions when they were read, and the login's outcome. */
export interface ResolvedSession extends LoginOutcome {
    forkState: ProduceForkData | null;
    sessions?: ActiveSession[];
}

/** The active sessions, narrowed to the account the URL asks for. Pass the app's api, not the unauthenticated one. */
export const getPublicAppActiveSessions = (api: Api, initialSearchParams: URLSearchParams, includeEphemeral = false) =>
    getActiveSessions({
        api: getSilentApi(api),
        localID: getLocalIDForkSearchParameter(initialSearchParams),
        email: getEmailSessionForkSearchParameter(initialSearchParams),
        includeEphemeral,
    });

/** What working out a login's outcome needs: the api, and the paths of the pages it shows. */
interface LoginServices {
    api: Api;
    paths: Paths;
}

/** The fork's next page for its sign-in, or the handover once nothing is left to ask. */
const produceForkOutcome = async (services: LoginServices, forkSignIn: ForkSignIn): Promise<LoginOutcome> => ({
    loginResult: await getProduceForkLoginResult({ ...services, ...forkSignIn }),
    forkSignIn,
});

/**
 * A login step's outcome: a step that signs in to a fork produces the fork, up to its next page, and the app switcher
 * loads the apps it lists.
 */
const getLoginOutcome = async (
    services: LoginServices,
    step: LoginStep,
    savedInterruptions?: SavedInterruptions
): Promise<LoginOutcome> => {
    if (step.type === 'load-app-switcher') {
        const { session } = step.payload;
        const payload = await getAppSwitcherState({ session, api: getUIDApi(session.data.UID, services.api) });
        return { loginResult: { type: 'app-switcher', location: services.paths.appSwitcher, payload } };
    }
    if (step.type !== 'produce-fork') {
        return { loginResult: step };
    }
    return produceForkOutcome(services, {
        ...step.payload,
        // Only for the session that went through them
        completedInterruptions:
            savedInterruptions?.UID === step.payload.session.data.UID ? savedInterruptions.interruptions : [],
    });
};

const resolveActiveSessions = async (
    api: Api,
    context: PublicAppMachineContext,
    sessionsResult: GetActiveSessionsResult,
    forkState: ProduceForkData | null,
    savedInterruptions?: SavedInterruptions
): Promise<ResolvedSession> => {
    const paths = getPublicAppPaths(context, forkState);
    const step = getActiveSessionLoginResult({
        sessionsResult,
        forkState,
        localRedirect: context.localRedirect,
        initialSearchParams: context.initialSearchParams,
        preAppIntent: getPublicAppPreAppIntent(context, forkState),
        paths,
    });
    return {
        forkState,
        sessions: sessionsResult.sessions,
        ...(await getLoginOutcome({ api, paths }, step, savedInterruptions)),
    };
};

const handleForkPath = (api: Api, pathname: string) => {
    if (pathname === ACCOUNT_PATHS.OAUTH_AUTHORIZE) {
        return handleOAuthFork({ api });
    }
    if (pathname === ACCOUNT_PATHS.AUTHORIZE) {
        return handleProtonFork({ api });
    }
    return handleDesktopFork({ api });
};

export const createPublicAppActors = ({
    api,
    history,
    unleashClient,
}: {
    api: Api;
    history: H.History;
    unleashClient: UnleashClient;
}) => ({
    /** Where opening the page leads: the fork on a fork route, else the active sessions. */
    resolve: fromPromise<ResolvedSession, PublicAppMachineContext>(async ({ input }) => {
        if (!forkPaths.includes(input.pathname)) {
            // Outside the fork routes, a fork is the saved sign-in the page continues, which may use its ephemeral session
            const sessionsResult = await getPublicAppActiveSessions(
                api,
                input.initialSearchParams,
                Boolean(input.forkState)
            );
            // Only the fork saved before the reload comes with what its session went through
            return resolveActiveSessions(api, input, sessionsResult, input.forkState, input.savedInterruptions);
        }
        const result = await handleForkPath(api, input.pathname);
        if (result.type === 'invalid') {
            // The fork's parameters are missing: sign in without the fork
            return {
                forkState: null,
                loginResult: { type: 'login', location: getPublicAppPaths(input).login, payload: null },
            };
        }
        const { fork } = result.payload;
        if (result.type === 'switch') {
            return resolveActiveSessions(api, input, result.payload.activeSessionsResult, fork);
        }
        const paths = getPublicAppPaths(input, fork);
        return {
            forkState: fork,
            ...(await produceForkOutcome(
                { api, paths },
                { session: result.payload.session, data: fork, completedInterruptions: [] }
            )),
        };
    }),
    login: fromPromise<
        LoginOutcome,
        { context: PublicAppMachineContext; session: AuthSession; completedInterruptions: AuthInterruption[] }
    >(({ input: { context, session, completedInterruptions } }) => {
        const paths = getPublicAppPaths(context);
        const step = getLoginResult({
            session,
            completedInterruptions,
            localRedirect: context.localRedirect,
            initialSearchParams: context.initialSearchParams,
            forkState: context.forkState,
            preAppIntent: getPublicAppPreAppIntent(context),
            paths,
        });
        return getLoginOutcome({ api, paths }, step);
    }),
    resumeSession: fromPromise<ResumedSessionResult, number>(({ input }) => resumeSession({ api, localID: input })),
    /** The fork's next page for its sign-in, after the user's answer, or the handover once nothing is left to ask. */
    produceFork: fromPromise<LoginOutcome, { forkSignIn: ForkSignIn; paths: Paths }>(
        ({ input: { forkSignIn, paths } }) => produceForkOutcome({ api, paths }, forkSignIn)
    ),
    signOut: fromPromise<void, { sessions: ActiveSession[]; clearDeviceRecovery: boolean }>(
        async ({ input: { sessions, clearDeviceRecovery } }) => {
            await Promise.all(
                sessions.map(({ persisted }) => {
                    if (clearDeviceRecovery) {
                        removeDeviceRecovery(persisted.UserID);
                    }
                    return Promise.all([
                        removePersistedSession(persisted).catch(noop),
                        api(withUIDHeaders(persisted.UID, revoke())).catch(noop),
                    ]);
                })
            );
        }
    ),
    fetchSessions: fromPromise<GetActiveSessionsResult, URLSearchParams>(({ input }) =>
        getPublicAppActiveSessions(api, input)
    ),
    /** The crypto worker, which a sign-in, signup or reset needs before it submits. */
    loadCrypto: fromPromise<void>(() => loadCrypto({ appName: APPS.PROTONACCOUNT, unleashClient: undefined })),
    /** The feature flags; starting them opens an unauthenticated session, and a failure leaves the defaults. */
    startFlags: fromPromise<void>(() => unleashClient.start().catch(noop)),
    /** Tells the machine when the user picks another language, which moves the page to its locale prefix. */
    watchLanguage: fromCallback<EventObject, string>(({ input, sendBack }) => {
        let localePrefix = input;
        return history.listen((location) => {
            const next = stripLocaleTagPrefix(location.pathname).localePrefix;
            if (next !== localePrefix) {
                localePrefix = next;
                sendBack({ type: 'language.changed', localePrefix });
            }
        });
    }),
});

export type PublicAppActors = ReturnType<typeof createPublicAppActors>;
