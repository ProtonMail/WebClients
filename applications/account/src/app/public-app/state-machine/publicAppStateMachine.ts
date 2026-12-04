/**
 * The public app's page state: the fork, the active sessions and the login location state, and the work that runs
 * when the page opens: a fork on the fork routes, or resuming the active sessions on the sign-in routes. The page
 * shows a loader until it's `ready`. `createPublicAppActors` provides the actors, and `createPublicAppNavigation` the
 * navigation.
 */
import type * as H from 'history';
import {
    type DoneActorEvent,
    type SnapshotFrom,
    and,
    assertEvent,
    assign,
    emit,
    fromCallback,
    setup,
    spawnChild,
} from 'xstate';

import { getIsConnectionIssue } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import type { ProductParam } from '@proton/shared/lib/apps/product';
import type { PersistedSession } from '@proton/shared/lib/authentication/SessionInterface';
import { getIsLumoApp, getIsPassApp, getIsVPNApp, getToAppName } from '@proton/shared/lib/authentication/apps';
import { InvalidPersistentSessionError } from '@proton/shared/lib/authentication/error';
import type {
    ActiveSession,
    GetActiveSessionsResult,
    ResumedSessionResult,
} from '@proton/shared/lib/authentication/persistedSessionHelper';
import { type APP_NAMES, CLIENT_TYPES } from '@proton/shared/lib/constants';
import { getNonEmptyErrorMessage } from '@proton/shared/lib/helpers/error';

import { ACCOUNT_PATHS } from '../../accountPaths';
import { type ProduceForkData, SSOType } from '../actions/forkInterface';
import type { LoginLocationState, LoginResult } from '../actions/interface';
import type { AuthSession } from '../authSession';
import type { ExternalSSOFlow } from '../fork/ExternalSSOConsumer';
import { getIsSignInForAnotherAppOver } from '../fork/ephemeralSessions';
import { getIsIndependentFork } from '../fork/getIsIndependentFork';
import type { SavedFork, SavedInterruptions } from '../fork/persistedForkState';
import { getLoginUrl, getPaths, getPreAppIntent } from '../helper';
import { withInterruption } from '../interruptions';
import { type LocalRedirect, getLocalRedirect } from '../localRedirect';
import type { SignInLocationState } from '../sign-in/SignInContainer';
import { AuthType } from '../sign-in/auth/interface';
import {
    errorOf,
    isErrorOf,
    reportActorError,
    unprovidedAction,
    unprovidedActors,
} from '../sign-in/state-machine/machineHelpers';
import { getProductParams } from '../signup/searchParams';
import type { PublicAppActors, ResolvedSession } from './publicAppActors';
import { addSession, getSwitcherSessions } from './session';

/** The fork's parameters are missing from the URL. */
export class InvalidForkError extends Error {}

export const loginPaths = [
    ACCOUNT_PATHS.LOGIN,
    ACCOUNT_PATHS.MAIL_SIGN_IN,
    ACCOUNT_PATHS.CALENDAR_SIGN_IN,
    ACCOUNT_PATHS.DRIVE_SIGN_IN,
    ACCOUNT_PATHS.DOCS_SIGN_IN,
    ACCOUNT_PATHS.VPN_SIGN_IN,
    ACCOUNT_PATHS.PASS_SIGN_IN,
    ACCOUNT_PATHS.WALLET_SIGN_IN,
    ACCOUNT_PATHS.LUMO_SIGN_IN,
    ACCOUNT_PATHS.MEET_SIGN_IN,
    ACCOUNT_PATHS.SPACES_SIGN_IN,
];

// Pages a sign-in shows on its way, which a reload shows again with the session
const ephemeralLoginPaths = [
    ACCOUNT_PATHS.APP_SWITCHER,
    ACCOUNT_PATHS.REAUTH,
    ACCOUNT_PATHS.AUTH_DESKTOP,
    ACCOUNT_PATHS.AUTH_DESKTOP_CONSENT,
    ACCOUNT_PATHS.AUTH_EXTENSION,
    ACCOUNT_PATHS.SESSION_LIMIT,
];

export const forkPaths: string[] = [
    ACCOUNT_PATHS.OAUTH_AUTHORIZE,
    ACCOUNT_PATHS.AUTHORIZE,
    ACCOUNT_PATHS.DESKTOP_SIGN_IN,
];

/**
 * Whether the page belongs to the saved fork's sign-in. Another page, such as an app's settings, the account's
 * dashboard or another product's sign-in or signup, doesn't resume a sign-in the user left.
 */
const getResumesSavedFork = (
    fork: ProduceForkData,
    localRedirect: LocalRedirect | undefined,
    pageApp: APP_NAMES | undefined
) => {
    if (localRedirect) {
        return false;
    }
    // By their sign-in page, which e.g. Pass shares with its extension and desktop app
    const forkApp = fork.type === SSOType.Proton ? fork.payload.forkParameters.app : undefined;
    return !pageApp || getLoginUrl('', pageApp) === getLoginUrl('', forkApp);
};

export interface PublicAppMachineInput {
    /** The location the page opened on, without the locale. */
    location: H.Location & { localePrefix: string };
    /** The sessions stored in the browser when the page opened. */
    initialSessions: PersistedSession[];
    /**
     * The fork saved before the page reloaded, such as during a signup or an SSO sign-in, and what its session went
     * through.
     */
    savedFork: SavedFork | null;
}

export interface PublicAppMachineContext {
    /** The pathname the page opened on. */
    pathname: string;
    /** The language's path prefix, which follows the language the user picks. */
    localePrefix: string;
    initialSearchParams: URLSearchParams;
    productParam: ProductParam;
    queryAppIntent: APP_NAMES | undefined;
    localRedirect: LocalRedirect | undefined;
    /**
     * How many sessions the browser had when the page opened. Without the ephemeral sessions of sign-ins for another
     * app, unless the page continues the saved sign-in, which may use one.
     */
    initialSessionsLength: number;
    forkState: ProduceForkData | null;
    /** What the session went through for the fork saved before the page reloaded, until the page load resolves. */
    savedInterruptions: SavedInterruptions | undefined;
    activeSessions: ActiveSession[] | undefined;
    locationState: LoginLocationState | null;
    errorMessage: string | undefined;
    /** The session picked in the account switcher, which shows as loading. */
    pickedLocalID: number | undefined;
    /** Who asked for the running login, to hand them its outcome; a consent screen's login has none. */
    loginRequestId: string | undefined;
    /** Why the crypto worker last failed to load. */
    cryptoError: unknown;
}

enum PublicAppStateMachineTags {
    /** The page shows its loader, or the error that stopped it, instead of its pages. */
    blocking = 'blocking',
    /** A login runs, or finished and the page is leaving; the screen that asked for it shows its loading state. */
    loggingIn = 'loggingIn',
    /** A session resumes or logs in; the account switcher shows the picked one as loading. */
    signingIn = 'signingIn',
    /** The account switcher couldn't read the sessions. */
    sessionsFailed = 'sessionsFailed',
}

/** A login result that asks the user to confirm before continuing. */
export type ConsentState = Extract<
    LoginLocationState,
    { type: 'oauth-consent' | 'fork-redirect-consent' | 'desktop-fork-consent' }
>;

const RESUME_SESSION = 'resumeSession';

export type PublicAppMachineEvent =
    | { type: 'login.resulted'; result: LoginResult }
    /** The page leaves for the upgrade, and signs in with the fork again when it comes back. */
    | { type: 'upgrade.started'; session: AuthSession }
    | { type: 'login.requested'; session: AuthSession; requestId?: string }
    | { type: 'consent.confirmed'; consent: ConsentState }
    /** The user refused the consent: sign in again, without the fork unless the desktop app still waits for it. */
    | { type: 'consent.cancelled'; consent: ConsentState }
    | { type: 'sessions.updated'; sessions: ActiveSession[] }
    | { type: 'sessions.signedOut'; sessions: ActiveSession[]; clearDeviceRecovery: boolean }
    /** The account switcher opened. */
    | { type: 'switch.opened' }
    /** A page sends the user to sign in, such as an invitation link that was already used. */
    | { type: 'signIn.requested' }
    /** The user asks for the account switcher, to pick another account. */
    | { type: 'switch.requested' }
    /** The partner's account is already a Proton account, or the partner sign-in failed: sign in with Proton. */
    | { type: 'oauthPartners.credentialsRequested'; email: string; sessions: ActiveSession[] | undefined }
    /** An identity provider handed back a token for the SSO sign-in. */
    | {
          type: 'externalSSO.tokenReceived';
          username?: string;
          token?: string;
          flow: ExternalSSOFlow;
          persistent?: boolean;
      }
    /** A partner's OAuth handed back a session to finish signing in with. */
    | { type: 'externalSSO.partnerSignedIn'; token: string; uid: string }
    | { type: 'session.picked'; localID: number }
    /** The picked session resumed; listed so the login reads it from the event. */
    | DoneActorEvent<ResumedSessionResult, typeof RESUME_SESSION>
    | { type: 'language.changed'; localePrefix: string }
    /** The page is shown again after it left for the app: restored from the back/forward cache, or the leave was cancelled. */
    | { type: 'page.restored' }
    /** A page will submit soon, or is about to: load the crypto worker. */
    | { type: 'crypto.requested' }
    /** A page that reads feature flags opened. */
    | { type: 'flags.requested' };

export type PublicAppMachineEmitted =
    | { type: 'login.completed'; requestId: string | undefined; result: LoginResult }
    | { type: 'login.failed'; requestId: string | undefined; error: unknown }
    | { type: 'session.expired' };

export const getPublicAppPreAppIntent = (context: PublicAppMachineContext, forkState = context.forkState) =>
    getPreAppIntent({ forkState, localRedirect: context.localRedirect, queryAppIntent: context.queryAppIntent });

export const getPublicAppPaths = (context: PublicAppMachineContext, forkState = context.forkState) =>
    getPaths({
        maybeLocalePrefix: context.localePrefix,
        forkState,
        app: getPublicAppPreAppIntent(context, forkState),
        productParam: context.productParam,
        searchParams: context.initialSearchParams,
    });

type PublicAppSnapshot = { context: PublicAppMachineContext };

export const selectPreAppIntent = ({ context }: PublicAppSnapshot) => getPublicAppPreAppIntent(context);

/**
 * The fork asks for an independent session, for an extension, a desktop app or a deep link: its sign-in only hands a
 * session to that app, so it asks the API for an ephemeral session.
 */
export const selectIsSignInForAnotherApp = ({ context }: PublicAppSnapshot) => getIsIndependentFork(context.forkState);

/** A new object on each call: select it with a deep compare. */
export const selectPaths = ({ context }: PublicAppSnapshot) => getPublicAppPaths(context);

/** The OAuth client the user signs in to, from the fork or its consent screen. */
export const selectToOAuthName = ({ context }: PublicAppSnapshot) => {
    if (context.forkState?.type === SSOType.OAuth) {
        return context.forkState.payload.oauthData.clientInfo.Name;
    }
    if (context.locationState?.type === 'oauth-consent') {
        return context.locationState.payload.data.payload.oauthData.clientInfo.Name;
    }
};

/** The name of what the user signs in to: the OAuth client, or the app. */
export const selectToAppName = ({ context }: PublicAppSnapshot) => {
    const preAppIntent = getPublicAppPreAppIntent(context);
    return selectToOAuthName({ context }) || (preAppIntent && getToAppName(preAppIntent));
};

export const selectClientType = ({ context }: PublicAppSnapshot) => {
    const preAppIntent = getPublicAppPreAppIntent(context);
    if (getIsVPNApp(preAppIntent)) {
        return CLIENT_TYPES.VPN;
    }
    if (getIsPassApp(preAppIntent)) {
        return CLIENT_TYPES.PASS;
    }
    if (getIsLumoApp(preAppIntent)) {
        return CLIENT_TYPES.LUMO;
    }
    return CLIENT_TYPES.MAIL;
};

export const selectHasBackToSwitch = ({ context }: { context: PublicAppMachineContext }) =>
    context.activeSessions === undefined ? context.initialSessionsLength > 0 : context.activeSessions.length >= 1;

/** Where signing in starts: the account switcher when the browser has sessions, else the login page. */
export const selectSignInPath = ({ context }: PublicAppSnapshot) => {
    const paths = getPublicAppPaths(context);
    return selectHasBackToSwitch({ context }) ? paths.switch : paths.login;
};

type PublicAppMachineSnapshot = SnapshotFrom<typeof publicAppStateMachine>;

/** The page shows its loader, or the error that stopped it, instead of its pages. */
export const selectBlocking = (snapshot: PublicAppMachineSnapshot) =>
    snapshot.hasTag(PublicAppStateMachineTags.blocking);

export const selectLoggingIn = (snapshot: PublicAppMachineSnapshot) =>
    snapshot.hasTag(PublicAppStateMachineTags.loggingIn);

/** The picked session, while it signs in. */
export const selectSigningInLocalID = (snapshot: PublicAppMachineSnapshot) =>
    snapshot.hasTag(PublicAppStateMachineTags.signingIn) ? snapshot.context.pickedLocalID : undefined;

/** The account switcher couldn't read the sessions. */
export const selectSessionsFailed = (snapshot: PublicAppMachineSnapshot) =>
    snapshot.hasTag(PublicAppStateMachineTags.sessionsFailed);

type ResolvedDoneEvent = { event: { output: ResolvedSession } };

const resolvedActions = [
    { type: 'assignResolved' as const, params: ({ event }: ResolvedDoneEvent) => ({ resolved: event.output }) },
    {
        type: 'saveFork' as const,
        // Only a fork from the URL: the page leaves the fork URL as soon as it shows the sign-in
        params: ({ context, event }: ResolvedDoneEvent & { context: PublicAppMachineContext }) => ({
            fork: forkPaths.includes(context.pathname) ? event.output.forkState : null,
        }),
    },
    {
        type: 'applyLoginResult' as const,
        params: ({ event }: ResolvedDoneEvent) => ({ result: event.output.loginResult }),
    },
    {
        type: 'followLoginResult' as const,
        params: ({ event }: ResolvedDoneEvent) => ({ result: event.output.loginResult }),
    },
];

const onResolved = [
    {
        guard: {
            type: 'isLoginDone' as const,
            params: ({ event }: ResolvedDoneEvent) => ({ result: event.output.loginResult }),
        },
        target: 'redirecting',
        actions: [...resolvedActions, 'forgetFork' as const],
    },
    {
        guard: {
            type: 'endsFork' as const,
            params: ({ event }: ResolvedDoneEvent) => ({ result: event.output.loginResult }),
        },
        target: 'ready',
        actions: [...resolvedActions, 'forgetFork' as const],
    },
    { target: 'ready', actions: resolvedActions },
];

type LoginDoneEvent = { event: { output: LoginResult } };

const loginDoneActions = [
    { type: 'applyLoginResult' as const, params: ({ event }: LoginDoneEvent) => ({ result: event.output }) },
    { type: 'followLoginResult' as const, params: ({ event }: LoginDoneEvent) => ({ result: event.output }) },
    { type: 'emitLoginCompleted' as const, params: ({ event }: LoginDoneEvent) => ({ result: event.output }) },
];

const requestLogin = {
    target: '#publicApp.page.loggingIn',
    actions: [
        {
            type: 'assignLoginRequest' as const,
            params: ({ event }: { event: { requestId?: string } }) => ({ requestId: event.requestId }),
        },
        'clearPickedSession' as const,
    ],
};

/** Finishes a partner's OAuth sign-in on its page. */
const getPartnerCallbackResult = ({ token, uid }: { token: string; uid: string }): LoginLocationState => ({
    type: 'oauth-partners',
    payload: { type: 'callback', payload: { token, uid } },
    location: ACCOUNT_PATHS.OAUTH_PARTNERS,
});

/** Undefined while the list hasn't loaded: an unknown list isn't an empty one. */
const getRemainingSessions = (sessions: ActiveSession[] | undefined, localIDs: number[]) =>
    sessions?.filter((session) => !localIDs.includes(session.remote.LocalID));

/** The account switcher has nothing to show: sign in instead. */
const leaveSwitcher = {
    type: 'replaceLocation' as const,
    params: ({ context }: { context: PublicAppMachineContext }) => ({ path: getPublicAppPaths(context).login }),
};

/** Sign in: on the account switcher when the browser has sessions, else on the login page. */
const goToSignIn = {
    type: 'replaceLocation' as const,
    params: ({ context }: { context: PublicAppMachineContext }) => ({ path: selectSignInPath({ context }) }),
};

/** A consent has a signed-in session behind it, so the switcher has an account to show, even before the list loads. */
const goToSwitcher = {
    type: 'replaceLocation' as const,
    params: ({ context }: { context: PublicAppMachineContext }) => ({ path: getPublicAppPaths(context).switch }),
};

type SignedOutEvent = { event: { sessions: ActiveSession[] } };

// The fork stays, in memory and saved: another account signing in on the tab is offered it. Accepted after a security
// review: it goes through the consent, as saved interruptions only count for the session that went through them.
const signedOutActions = [
    {
        type: 'removeSessions' as const,
        params: ({ event }: SignedOutEvent) => ({ localIDs: event.sessions.map((session) => session.remote.LocalID) }),
    },
    'signOut' as const,
];

type ExpiredContext = { context: PublicAppMachineContext };

const getPickedLocalIDs = ({ context }: ExpiredContext) => ({
    localIDs: context.pickedLocalID === undefined ? [] : [context.pickedLocalID],
});

const expiredActions = [
    { type: 'removeSessions' as const, params: getPickedLocalIDs },
    'notifySessionExpired' as const,
];

type SessionsDoneEvent = { event: { output: GetActiveSessionsResult } };

const updateFetchedSessions = {
    type: 'updateSessions' as const,
    params: ({ event }: SessionsDoneEvent) => ({ sessions: event.output.sessions }),
};

export const publicAppStateMachine = setup({
    types: {
        context: {} as PublicAppMachineContext,
        events: {} as PublicAppMachineEvent,
        input: {} as PublicAppMachineInput,
        emitted: {} as PublicAppMachineEmitted,
        tags: {} as `${PublicAppStateMachineTags}`,
    },
    actors: {
        ...unprovidedActors<PublicAppActors>({
            resolve: true,
            login: true,
            fetchSessions: true,
            resumeSession: true,
            signOut: true,
            watchLanguage: true,
            loadCrypto: true,
            startFlags: true,
        }),
        watchPageRestore: fromCallback(({ sendBack }) => {
            const onPageShow = (event: PageTransitionEvent) => {
                if (event.persisted) {
                    sendBack({ type: 'page.restored' });
                }
            };
            // A history move also means the page stayed, e.g. Back while the redirect was still loading cancels it
            const onPopState = () => sendBack({ type: 'page.restored' });
            window.addEventListener('pageshow', onPageShow);
            window.addEventListener('popstate', onPopState);
            return () => {
                window.removeEventListener('pageshow', onPageShow);
                window.removeEventListener('popstate', onPopState);
            };
        }),
    },
    actions: {
        assignResolved: assign(({ context }, { resolved }: { resolved: ResolvedSession }) => ({
            forkState: resolved.forkState,
            activeSessions: getSwitcherSessions(resolved.sessions) ?? context.activeSessions,
            // Only for the page load's sign-in
            savedInterruptions: undefined,
        })),
        /**
         * Keeps a login result that needs more input; a finished login only redirects. Either way its session joins a
         * loaded list, as the page can stay or come back while a finished login redirects.
         */
        applyLoginResult: assign(({ context }, { result }: { result: LoginResult }) => {
            const payload = result.payload;
            const activeSessions =
                payload && 'session' in payload && payload.session
                    ? addSession(context.activeSessions, payload.session)
                    : context.activeSessions;
            return result.type === 'done' ? { activeSessions } : { locationState: result, activeSessions };
        }),
        /** Redirects to a finished login's URL, or goes to the login result's location. */
        followLoginResult: (_, _params: { result: LoginResult }) => unprovidedAction('followLoginResult'),
        replaceLocation: (_, _params: { path: string; state?: SignInLocationState }) =>
            unprovidedAction('replaceLocation'),
        pushLocation: (_, _params: { path: string }) => unprovidedAction('pushLocation'),
        updateSessions: assign(({ context }, { sessions }: { sessions: ActiveSession[] | undefined }) => ({
            activeSessions: getSwitcherSessions(sessions) ?? context.activeSessions,
        })),
        removeSessions: assign(({ context }, { localIDs }: { localIDs: number[] }) => ({
            activeSessions: getRemainingSessions(context.activeSessions, localIDs),
        })),
        assignPickedSession: assign((_, { localID }: { localID: number }) => ({ pickedLocalID: localID })),
        /** A login that wasn't picked in the account switcher: the switcher shows no account loading for it. */
        clearPickedSession: assign({ pickedLocalID: undefined }),
        dropConsent: assign({ locationState: null }),
        /** Stops the fork, as a reload of the page would. */
        dropFork: assign({ forkState: null }),
        /** Keeps the fork for the next page loads, such as a reload or an upgrade. */
        saveFork: (_, _params: { fork: ProduceForkData | null; interruptions?: SavedInterruptions }) =>
            unprovidedAction('saveFork'),
        /** Stops it for the next page loads too. */
        forgetFork: () => unprovidedAction('forgetFork'),
        notifySessionExpired: emit({ type: 'session.expired' as const }),
        /** Clears the signed-out sessions from the browser and revokes them, in the background. */
        signOut: spawnChild('signOut', {
            input: ({ event }) => {
                assertEvent(event, 'sessions.signedOut');
                return { sessions: event.sessions, clearDeviceRecovery: event.clearDeviceRecovery };
            },
        }),
        setLocalePrefix: assign((_, { localePrefix }: { localePrefix: string }) => ({ localePrefix })),
        reportError: assign((_, { error }: { error: unknown }) => ({ errorMessage: getNonEmptyErrorMessage(error) })),
        assignCryptoError: assign((_, { error }: { error: unknown }) => ({ cryptoError: error })),
        assignLoginRequest: assign((_, { requestId }: { requestId: string | undefined }) => ({
            loginRequestId: requestId,
        })),
        emitLoginCompleted: emit(({ context }, { result }: { result: LoginResult }) => ({
            type: 'login.completed' as const,
            requestId: context.loginRequestId,
            result,
        })),
        emitLoginFailed: emit(({ context }, { error }: { error: unknown }) => ({
            type: 'login.failed' as const,
            requestId: context.loginRequestId,
            error,
        })),
    },
    guards: {
        isForkPath: ({ context }) => forkPaths.includes(context.pathname),
        /** A session may be signed in and the page would show or redirect to it, so it waits for the sessions. */
        shouldResumeSessions: ({ context }) =>
            context.initialSessionsLength > 0 &&
            ((context.localRedirect !== undefined && context.localRedirect.type !== 'prompt-login') ||
                context.pathname === '/' ||
                [...loginPaths, ...ephemeralLoginPaths].some((pathname) => context.pathname === pathname)),
        isLoginDone: (_, { result }: { result: LoginResult }) => result.type === 'done',
        /**
         * A login that leaves for the app, or ends on the desktop or extension result, used up the fork. One that ends on
         * the app being unsupported (e.g. blocked for the organization) can't use it. A desktop push that failed keeps it,
         * so a reload can try again while the device's code is valid.
         */
        endsFork: (_, { result }: { result: LoginResult }) =>
            result.type === 'done' ||
            getIsSignInForAnotherAppOver(result) ||
            (result.type === 'app-switcher' && result.payload.error?.type === 'unsupported-app'),
        isConnectionIssue: (_, { error }: { error: unknown }) => getIsConnectionIssue(error),
        /** Only the consent the page shows can be confirmed or cancelled. */
        isShownConsent: ({ context, event }) =>
            (event.type === 'consent.confirmed' || event.type === 'consent.cancelled') &&
            event.consent === context.locationState,
        isDesktopConsent: ({ event }) =>
            event.type === 'consent.cancelled' && event.consent.type === 'desktop-fork-consent',
        hasNoSessionList: ({ context }) => context.activeSessions === undefined,
        hasNoSessions: (_, { sessions }: { sessions: ActiveSession[] | undefined }) => sessions?.length === 0,
        leavesNoSessions: ({ context }, { localIDs }: { localIDs: number[] }) =>
            getRemainingSessions(context.activeSessions, localIDs)?.length === 0,
        /** The picked session was the switcher's last one. */
        isPickedSessionLast: ({ context }) =>
            getRemainingSessions(context.activeSessions, getPickedLocalIDs({ context }).localIDs)?.length === 0,
        isErrorOf,
    },
}).createMachine({
    id: 'publicApp',
    type: 'parallel',
    context: ({ input: { location, initialSessions, savedFork } }) => {
        const initialSearchParams = new URLSearchParams(location.search);
        const productParams = getProductParams(location.pathname, initialSearchParams);
        const localRedirect = getLocalRedirect(location, productParams);
        const resumedFork =
            savedFork && getResumesSavedFork(savedFork.fork, localRedirect, productParams.product) ? savedFork : null;

        return {
            pathname: location.pathname,
            localePrefix: location.localePrefix,
            initialSearchParams,
            productParam: productParams.productParam,
            queryAppIntent: productParams.product,
            localRedirect,
            initialSessionsLength: (resumedFork
                ? initialSessions
                : initialSessions.filter(({ ephemeral }) => !ephemeral)
            ).length,
            forkState: resumedFork?.fork ?? null,
            savedInterruptions: resumedFork?.interruptions,
            activeSessions: undefined,
            locationState: null,
            errorMessage: undefined,
            pickedLocalID: undefined,
            loginRequestId: undefined,
            cryptoError: undefined,
        };
    },
    invoke: [{ src: 'watchLanguage', input: ({ context }) => context.localePrefix }, { src: 'watchPageRestore' }],
    on: {
        'login.resulted': [
            {
                guard: { type: 'endsFork', params: ({ event }) => ({ result: event.result }) },
                actions: [
                    { type: 'applyLoginResult', params: ({ event }) => ({ result: event.result }) },
                    { type: 'followLoginResult', params: ({ event }) => ({ result: event.result }) },
                    'forgetFork',
                ],
            },
            {
                actions: [
                    { type: 'applyLoginResult', params: ({ event }) => ({ result: event.result }) },
                    { type: 'followLoginResult', params: ({ event }) => ({ result: event.result }) },
                ],
            },
        ],
        'upgrade.started': {
            // Its reauth and consent too, so that the same sign-in doesn't ask for them again
            actions: {
                type: 'saveFork',
                params: ({ context, event }) => ({
                    fork: context.forkState,
                    interruptions: { UID: event.session.data.UID, interruptions: event.session.interruptions ?? [] },
                }),
            },
        },
        'sessions.updated': {
            actions: { type: 'updateSessions', params: ({ event }) => ({ sessions: event.sessions }) },
        },
        'sessions.signedOut': [
            {
                guard: {
                    type: 'leavesNoSessions',
                    params: ({ event }) => ({ localIDs: event.sessions.map((session) => session.remote.LocalID) }),
                },
                actions: [...signedOutActions, leaveSwitcher],
            },
            { actions: signedOutActions },
        ],
        'signIn.requested': { actions: goToSignIn },
        'switch.requested': {
            // Pushed, so Back returns to the page the user asked from
            actions: { type: 'pushLocation', params: ({ context }) => ({ path: getPublicAppPaths(context).switch }) },
        },
        'oauthPartners.credentialsRequested': {
            actions: [
                { type: 'updateSessions', params: ({ event }) => ({ sessions: event.sessions }) },
                {
                    type: 'replaceLocation',
                    params: ({ context, event }) => ({
                        path: getPublicAppPaths(context).login,
                        state: event.email ? { username: event.email } : undefined,
                    }),
                },
            ],
        },
        'externalSSO.tokenReceived': {
            actions: {
                type: 'replaceLocation',
                params: ({ context, event }) => ({
                    path: getPublicAppPaths(context).login,
                    state: {
                        authTypeData: { type: AuthType.ExternalSSO },
                        externalSSO: { token: event.token, flow: event.flow, persistent: event.persistent },
                        username: event.username,
                    },
                }),
            },
        },
        'externalSSO.partnerSignedIn': {
            actions: [
                { type: 'applyLoginResult', params: ({ event }) => ({ result: getPartnerCallbackResult(event) }) },
                { type: 'followLoginResult', params: ({ event }) => ({ result: getPartnerCallbackResult(event) }) },
            ],
        },
        'language.changed': {
            actions: { type: 'setLocalePrefix', params: ({ event }) => ({ localePrefix: event.localePrefix }) },
        },
    },
    states: {
        page: {
            initial: 'starting',
            states: {
                starting: {
                    always: [
                        { guard: 'isForkPath', target: 'opening' },
                        { guard: 'shouldResumeSessions', target: 'opening' },
                        { target: 'ready' },
                    ],
                },
                /** Where opening the page leads: the fork on the fork routes, or the sessions to resume. */
                opening: {
                    tags: [PublicAppStateMachineTags.blocking],
                    // A standalone page (a partner's OAuth callback) can sign in before the sessions load: it wins
                    on: { 'login.requested': requestLogin },
                    invoke: {
                        src: 'resolve',
                        input: ({ context }) => context,
                        onDone: onResolved,
                        onError: [
                            {
                                // The fork's parameters are missing: sign in without the fork
                                guard: errorOf(InvalidForkError),
                                target: 'ready',
                                actions: {
                                    type: 'replaceLocation',
                                    params: ({ context }) => ({ path: getPublicAppPaths(context).login }),
                                },
                            },
                            // A reload can try again
                            {
                                guard: { type: 'isConnectionIssue', params: ({ event }) => ({ error: event.error }) },
                                target: 'failed',
                                actions: reportActorError,
                            },
                            // Any other error would fail the same way on every reload, e.g. an expired OAuth flow
                            { target: 'failed', actions: [reportActorError, 'forgetFork'] },
                        ],
                    },
                },
                /** A login finished: the page is leaving for the app. */
                redirecting: { tags: [PublicAppStateMachineTags.blocking], on: { 'page.restored': 'ready' } },
                failed: { tags: [PublicAppStateMachineTags.blocking] },
                ready: {
                    on: {
                        'login.requested': requestLogin,
                        'consent.confirmed': {
                            guard: 'isShownConsent',
                            target: 'loggingIn',
                            actions: { type: 'assignLoginRequest', params: { requestId: undefined } },
                        },
                        'consent.cancelled': [
                            // The desktop app still waits for a sign-in: keep its fork so another account can be picked
                            {
                                guard: and(['isShownConsent', 'isDesktopConsent']),
                                actions: ['dropConsent', goToSwitcher],
                            },
                            {
                                guard: 'isShownConsent',
                                actions: ['dropFork', 'forgetFork', 'dropConsent', goToSwitcher],
                            },
                        ],
                        'session.picked': {
                            target: 'resumingSession',
                            actions: [
                                { type: 'assignPickedSession', params: ({ event }) => ({ localID: event.localID }) },
                                { type: 'assignLoginRequest', params: { requestId: undefined } },
                            ],
                        },
                    },
                    type: 'parallel',
                    states: {
                        sessions: {
                            // Here rather than on `ready`, so the pending redirect stays
                            on: {
                                'switch.opened': [
                                    { guard: 'hasNoSessionList', target: '.loadingSessions' },
                                    {
                                        guard: {
                                            type: 'hasNoSessions',
                                            params: ({ context }) => ({ sessions: context.activeSessions }),
                                        },
                                        actions: leaveSwitcher,
                                    },
                                ],
                            },
                            initial: 'idle',
                            states: {
                                idle: {},
                                /** The account switcher reads the sessions it shows. */
                                loadingSessions: {
                                    invoke: {
                                        src: 'fetchSessions',
                                        input: ({ context }) => context.initialSearchParams,
                                        onDone: [
                                            {
                                                guard: {
                                                    type: 'hasNoSessions',
                                                    params: ({ event }) => ({ sessions: event.output.sessions }),
                                                },
                                                target: 'idle',
                                                actions: [updateFetchedSessions, leaveSwitcher],
                                            },
                                            { target: 'idle', actions: updateFetchedSessions },
                                        ],
                                        onError: 'sessionsFailed',
                                    },
                                },
                                /** The account switcher couldn't read the sessions. */
                                sessionsFailed: { tags: [PublicAppStateMachineTags.sessionsFailed] },
                            },
                        },
                        redirect: {
                            initial: 'none',
                            states: {
                                none: {},
                                /**
                                 * A login finished: the page is leaving for the app, and the screen that asked for it
                                 * shows its loading state. Until the next page loads, this one still works: whatever the
                                 * user does next (adding or picking an account) runs, and a new login's redirect replaces
                                 * this one. Coming back to the page, from the back/forward cache or a cancelled redirect,
                                 * ends the loading state.
                                 */
                                pending: {
                                    tags: [PublicAppStateMachineTags.loggingIn, PublicAppStateMachineTags.signingIn],
                                    on: { 'page.restored': 'none' },
                                },
                            },
                        },
                    },
                },
                /** The account switcher's picked session resumes, to sign in with it. */
                resumingSession: {
                    tags: [PublicAppStateMachineTags.signingIn],
                    invoke: {
                        id: RESUME_SESSION,
                        src: 'resumeSession',
                        input: ({ event }) => {
                            assertEvent(event, 'session.picked');
                            return event.localID;
                        },
                        onDone: 'loggingIn',
                        onError: [
                            {
                                guard: and([errorOf(InvalidPersistentSessionError), 'isPickedSessionLast']),
                                target: 'ready',
                                actions: [...expiredActions, leaveSwitcher],
                            },
                            { guard: errorOf(InvalidPersistentSessionError), target: 'ready', actions: expiredActions },
                            {
                                target: 'ready',
                                actions: { type: 'emitLoginFailed', params: ({ event }) => ({ error: event.error }) },
                            },
                        ],
                    },
                },
                /** A session signed in, the user picked one or confirmed a consent screen: where it goes next. */
                loggingIn: {
                    tags: [PublicAppStateMachineTags.loggingIn, PublicAppStateMachineTags.signingIn],
                    invoke: {
                        src: 'login',
                        input: ({ context, event }) => {
                            assertEvent(event, [
                                'login.requested',
                                'consent.confirmed',
                                `xstate.done.actor.${RESUME_SESSION}`,
                            ]);
                            if (event.type === 'login.requested') {
                                return { context, session: event.session };
                            }
                            if (event.type === 'consent.confirmed') {
                                return {
                                    context,
                                    session: withInterruption(event.consent.payload.session, event.consent.type),
                                };
                            }
                            return { context, session: { data: event.output, flow: 'switch' as const } };
                        },
                        onDone: [
                            {
                                guard: { type: 'isLoginDone', params: ({ event }) => ({ result: event.output }) },
                                target: '#publicApp.page.ready.redirect.pending',
                                actions: [...loginDoneActions, 'forgetFork'],
                            },
                            {
                                guard: { type: 'endsFork', params: ({ event }) => ({ result: event.output }) },
                                target: 'ready',
                                actions: [...loginDoneActions, 'forgetFork'],
                            },
                            { target: 'ready', actions: loginDoneActions },
                        ],
                        onError: {
                            target: 'ready',
                            actions: { type: 'emitLoginFailed', params: ({ event }) => ({ error: event.error }) },
                        },
                    },
                },
            },
        },
        /** The crypto worker: loaded once a page asks for it, and again after a failure so a retry can succeed. */
        crypto: {
            initial: 'idle',
            states: {
                idle: { on: { 'crypto.requested': 'loading' } },
                loading: {
                    invoke: {
                        src: 'loadCrypto',
                        onDone: 'ready',
                        onError: {
                            target: 'failed',
                            actions: { type: 'assignCryptoError', params: ({ event }) => ({ error: event.error }) },
                        },
                    },
                },
                ready: {},
                failed: { on: { 'crypto.requested': 'loading' } },
            },
        },
        /** The feature flags start once, on the first page that needs them. */
        flags: {
            initial: 'idle',
            states: {
                idle: { on: { 'flags.requested': 'started' } },
                started: { invoke: { src: 'startFlags' } },
            },
        },
    },
});
