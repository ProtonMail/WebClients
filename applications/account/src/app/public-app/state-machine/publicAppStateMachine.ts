/**
 * The public app's page state: the fork, the active sessions and the login location state, and the work that runs
 * when the page opens: a fork on the fork routes, or resuming the active sessions on the sign-in routes. The page
 * shows a loader until it's `ready`. A session signing in to a fork goes through the fork's pages here: the machine
 * produces the fork's next page, shows it, and goes on with the user's answer until the handover.
 * `createPublicAppActors` provides the actors, and `createPublicAppNavigation` the navigation.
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
import { getIsLumoProductApp, getIsPassApp, getIsVPNApp, getToAppName } from '@proton/shared/lib/authentication/apps';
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
import type { ForkSignIn, LoginLocationState, LoginOutcome, LoginResult } from '../actions/interface';
import type { AuthInterruption, AuthSession } from '../authSession';
import type { ExternalSSOFlow } from '../fork/ExternalSSOConsumer';
import { getIsSignInForAnotherApp, getIsSignInForAnotherAppOver } from '../fork/ephemeralSessions';
import type { SavedFork, SavedInterruptions } from '../fork/persistedForkState';
import { getLoginUrl, getPaths, getPreAppIntent } from '../helper';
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
    ACCOUNT_PATHS.TRANSLATE_SIGN_IN,
    ACCOUNT_PATHS.MEET_SIGN_IN,
    ACCOUNT_PATHS.SPACES_SIGN_IN,
];

// Pages a sign-in shows on its way, which a reload shows again with the session
const ephemeralLoginPaths = [
    ACCOUNT_PATHS.APP_SWITCHER,
    ACCOUNT_PATHS.REAUTH,
    ACCOUNT_PATHS.SETUP_ADDRESS,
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
    /** The pathname the page opened on, without its locale prefix. */
    pathname: string;
    /** The language's path prefix, which follows the language the user picks. */
    localePrefix: string;
    /**
     * The search parameters the page opened with, which later steps still read: the account it asks for (`u`, `email`),
     * the return URL and the signup's plan, among others.
     */
    initialSearchParams: URLSearchParams;
    /** The product of the page's signup links, from its path or its `product`, `service` or `app` parameter. */
    productParam: ProductParam;
    /** The app the page's path or parameters name, which a sign-in goes to unless the fork or the local redirect names one. */
    queryAppIntent: APP_NAMES | undefined;
    /**
     * Where a sign-in goes in this app instead of the app switcher: a page the user opened signed out, such as settings,
     * or the one a return URL names.
     */
    localRedirect: LocalRedirect | undefined;
    /**
     * How many sessions the browser had when the page opened. Without the ephemeral sessions of sign-ins for another
     * app, unless the page continues the saved sign-in, which may use one.
     */
    initialSessionsLength: number;
    /** The fork the page signs in to: from the fork URL, or saved before the page reloaded. */
    forkState: ProduceForkData | null;
    /** What the saved fork's session went through before the page reloaded, for the sign-in the page continues. */
    savedInterruptions: SavedInterruptions | undefined;
    /**
     * The sign-in of the fork the page shown belongs to: the session signing in to it, with the fork's pages it went
     * through. The user's answer on the page goes on with it.
     */
    forkSignIn: ForkSignIn | undefined;
    /**
     * The sessions the account switcher lists: the browser's, without the ephemeral sessions of sign-ins for another app.
     * Undefined until they're read: an unknown list isn't an empty one.
     */
    activeSessions: ActiveSession[] | undefined;
    /** The page a login stopped at, with what it shows, such as a consent, the re-auth or the app switcher. */
    locationState: LoginLocationState | null;
    /** Why opening the page failed, which it shows instead of its pages. */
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
    /** The page leaves for the upgrade, and signs in with the fork again when it comes back. */
    | { type: 'upgrade.started' }
    | { type: 'login.requested'; session: AuthSession; requestId?: string }
    /** The session re-authenticated, for the fork or the address setup that asked for it. */
    | { type: 'reauth.completed'; session: AuthSession; requestId?: string }
    /** The Proton address the app needs exists: the session goes on with the user that has it. */
    | { type: 'address.created'; session: AuthSession; requestId?: string }
    /** The user tries the fork again after the session limit. */
    | { type: 'fork.retried'; requestId?: string }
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
export const selectIsSignInForAnotherApp = ({ context }: PublicAppSnapshot) =>
    getIsSignInForAnotherApp(context.forkState);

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
    if (getIsLumoProductApp(preAppIntent)) {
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

/** A login's outcome: the actors that run one hand it over as their output. */
type LoginDoneEvent = { event: { output: LoginOutcome } };

const isLoginDone = {
    type: 'isLoginDone' as const,
    params: ({ event }: LoginDoneEvent) => ({ result: event.output.loginResult }),
};

const endsFork = {
    type: 'endsFork' as const,
    params: ({ event }: LoginDoneEvent) => ({ result: event.output.loginResult }),
};

const isForkHandover = { type: 'isForkHandover' as const, params: ({ event }: LoginDoneEvent) => event.output };

/** Shows the page the login stopped at, with the sign-in of the fork it belongs to, or leaves for the app. */
const loginOpenedActions = [
    { type: 'applyLoginResult' as const, params: ({ event }: LoginDoneEvent) => event.output },
    {
        type: 'followLoginResult' as const,
        params: ({ event }: LoginDoneEvent) => ({ result: event.output.loginResult }),
    },
];

const resolvedActions = [
    { type: 'assignResolved' as const, params: ({ event }: ResolvedDoneEvent) => ({ resolved: event.output }) },
    {
        type: 'saveFork' as const,
        // Only a fork from the URL: the page leaves the fork URL as soon as it shows the sign-in
        params: ({ context, event }: ResolvedDoneEvent & { context: PublicAppMachineContext }) => ({
            fork: forkPaths.includes(context.pathname) ? event.output.forkState : null,
        }),
    },
    ...loginOpenedActions,
];

const onResolved = [
    // Not a login: the desktop app would reset its other views, stopping the fork in the view the page runs in
    { guard: isForkHandover, target: 'redirecting', actions: [...resolvedActions, 'forgetFork' as const] },
    {
        guard: isLoginDone,
        target: 'redirecting',
        actions: [...resolvedActions, 'forgetFork' as const, 'reportLogin' as const],
    },
    { guard: endsFork, target: 'ready', actions: [...resolvedActions, 'forgetFork' as const] },
    { target: 'ready', actions: resolvedActions },
];

const loginDoneActions = [
    ...loginOpenedActions,
    {
        type: 'emitLoginCompleted' as const,
        params: ({ event }: LoginDoneEvent) => ({ result: event.output.loginResult }),
    },
];

const onLoggedIn = [
    {
        guard: isLoginDone,
        target: '#publicApp.page.ready.redirect.pending',
        actions: [...loginDoneActions, 'forgetFork' as const, 'reportLogin' as const],
    },
    { guard: endsFork, target: '#publicApp.page.ready', actions: [...loginDoneActions, 'forgetFork' as const] },
    { target: '#publicApp.page.ready', actions: loginDoneActions },
];

const onLoginFailed = {
    target: '#publicApp.page.ready',
    actions: {
        type: 'emitLoginFailed' as const,
        params: ({ event }: { event: { error: unknown } }) => ({ error: event.error }),
    },
};

/** The sign-in of the fork the page shown belongs to, there while the fork awaits the user's answer on its page. */
const getForkSignIn = ({ forkSignIn }: PublicAppMachineContext) => {
    if (!forkSignIn) {
        throw new Error('The page shown belongs to no fork');
    }
    return forkSignIn;
};

/** The fork's next page after the user's answer, or the handover once nothing is left to ask. */
const produceFork = {
    src: 'produceFork' as const,
    input: ({ context }: { context: PublicAppMachineContext }) => ({
        forkSignIn: getForkSignIn(context),
        paths: getPublicAppPaths(context),
    }),
};

/** A login or an answer on the fork's page is for whoever sent it; a consent screen's has no one. */
const assignRequest = {
    type: 'assignLoginRequest' as const,
    params: ({ event }: { event: { type: string; requestId?: string } }) => ({ requestId: event.requestId }),
};

const requestLogin = {
    target: '#publicApp.page.loggingIn',
    actions: [assignRequest, 'clearPickedSession' as const],
};

/** Finishes a partner's OAuth sign-in on its page. */
const getPartnerCallbackResult = ({ token, uid }: { token: string; uid: string }): LoginLocationState => ({
    type: 'oauth-partners',
    payload: { type: 'callback', payload: { token, uid } },
    location: ACCOUNT_PATHS.OAUTH_PARTNERS,
});

type PartnerSignedInEvent = { event: { token: string; uid: string } };

const partnerSignedInActions = [
    {
        type: 'applyLoginResult' as const,
        params: ({ event }: PartnerSignedInEvent) => ({ loginResult: getPartnerCallbackResult(event) }),
    },
    {
        type: 'followLoginResult' as const,
        params: ({ event }: PartnerSignedInEvent) => ({ result: getPartnerCallbackResult(event) }),
    },
];

const producingFork = '#publicApp.page.loggingIn.producing';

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

/**
 * The page is shown again after a finished login left it for the app. The fork went to the app. The app switcher shows
 * again as it was, as each app picked on it signs in anew. Any other screen would stay loading, or ask again for what
 * the login already did, so the account switcher offers the signed-in session instead.
 */
const restoreAfterLogin = [
    'dropFork' as const,
    {
        type: 'replaceLocation' as const,
        params: ({ context }: { context: PublicAppMachineContext }) => {
            const paths = getPublicAppPaths(context);
            // It shows for a sign-in without an app or a fork, so only an app picked on it finishes a login
            return { path: context.locationState?.type === 'app-switcher' ? paths.appSwitcher : paths.switch };
        },
    },
];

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
            produceFork: true,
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
        })),
        /**
         * Keeps a login result that needs more input, with the sign-in of the fork it belongs to; a finished login only
         * redirects. Either way its session joins a loaded list, as the page can stay or come back while a finished login
         * redirects.
         */
        applyLoginResult: assign(({ context }, { loginResult, forkSignIn }: LoginOutcome) => {
            const payload = loginResult.payload;
            const activeSessions =
                payload && 'session' in payload && payload.session
                    ? addSession(context.activeSessions, payload.session)
                    : context.activeSessions;
            return loginResult.type === 'done'
                ? { activeSessions }
                : { locationState: loginResult, forkSignIn, activeSessions };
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
        /** The consent goes, with the fork's sign-in that waits on it. */
        dropConsent: assign({ locationState: null, forkSignIn: undefined }),
        /** Stops the fork, as a reload of the page would. */
        dropFork: assign({ forkState: null }),
        /** Keeps the fork for the next page loads, such as a reload or an upgrade. */
        saveFork: (_, _params: { fork: ProduceForkData | null; interruptions?: SavedInterruptions }) =>
            unprovidedAction('saveFork'),
        /** Stops it for the next page loads too. */
        forgetFork: () => unprovidedAction('forgetFork'),
        /** A login finished: the page leaves for the app. */
        reportLogin: () => unprovidedAction('reportLogin'),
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
        /** The user's answer on the fork's page: the session it updates, the page it completed. */
        answerFork: assign(
            ({ context }, { session, completed }: { session?: AuthSession; completed?: AuthInterruption }) => {
                const forkSignIn = getForkSignIn(context);
                const { completedInterruptions } = forkSignIn;
                return {
                    forkSignIn: {
                        ...forkSignIn,
                        session: session ?? forkSignIn.session,
                        completedInterruptions:
                            completed && !completedInterruptions.includes(completed)
                                ? [...completedInterruptions, completed]
                                : completedInterruptions,
                    },
                };
            }
        ),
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
        /** The fork the page opened on went to its app with a session that was already signed in. */
        isForkHandover: (_, { loginResult, forkSignIn }: LoginOutcome) =>
            loginResult.type === 'done' && forkSignIn !== undefined,
        /**
         * A login that leaves for the app, or ends on the desktop or extension result, used up the fork. One that ends on
         * the app being unsupported (e.g. blocked for the organization) can't use it. A desktop push that failed keeps it,
         * so a reload can try again while the device's code is valid.
         */
        endsFork: (_, { result }: { result: LoginResult }) =>
            result.type === 'done' || getIsSignInForAnotherAppOver(result),
        isConnectionIssue: (_, { error }: { error: unknown }) => getIsConnectionIssue(error),
        /** Only the consent the page shows can be confirmed or cancelled. */
        isShownConsent: ({ context, event }) =>
            (event.type === 'consent.confirmed' || event.type === 'consent.cancelled') &&
            event.consent === context.locationState,
        isDesktopConsent: ({ event }) =>
            event.type === 'consent.cancelled' && event.consent.type === 'desktop-fork-consent',
        /** The page the user answers on is showing. */
        isShownPage: ({ context }, { type }: { type: LoginLocationState['type'] }) =>
            context.locationState?.type === type,
        /** The page shown belongs to a fork, whose sign-in the user's answer goes on with. */
        hasForkSignIn: ({ context }) => context.forkSignIn !== undefined,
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
            forkSignIn: undefined,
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
        'upgrade.started': {
            // Its reauth and consent too, so that the same sign-in doesn't ask for them again
            actions: {
                type: 'saveFork',
                params: ({ context: { forkState, forkSignIn } }) => ({
                    fork: forkState,
                    interruptions: forkSignIn && {
                        UID: forkSignIn.session.data.UID,
                        interruptions: forkSignIn.completedInterruptions,
                    },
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
        'externalSSO.partnerSignedIn': { actions: partnerSignedInActions },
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
                redirecting: {
                    tags: [PublicAppStateMachineTags.blocking],
                    on: { 'page.restored': { target: 'ready', actions: restoreAfterLogin } },
                },
                failed: { tags: [PublicAppStateMachineTags.blocking] },
                ready: {
                    on: {
                        'login.requested': requestLogin,
                        // The address setup of a sign-in without a fork, and the re-auth it asked for
                        'reauth.completed': {
                            guard: { type: 'isShownPage', params: { type: 'reauth' } },
                            ...requestLogin,
                        },
                        'address.created': {
                            guard: { type: 'isShownPage', params: { type: 'setup-address' } },
                            ...requestLogin,
                        },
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
                        fork: {
                            initial: 'starting',
                            states: {
                                /** Whether the page shown belongs to a fork. */
                                starting: {
                                    always: [{ guard: 'hasForkSignIn', target: 'awaitingAnswer' }, { target: 'none' }],
                                },
                                none: {},
                                /**
                                 * A fork's page shows, with the fork's sign-in it belongs to: the user's answer on it
                                 * goes on with the fork. Only here, so no answer goes on without the fork's sign-in.
                                 */
                                awaitingAnswer: {
                                    on: {
                                        'consent.confirmed': {
                                            guard: 'isShownConsent',
                                            target: producingFork,
                                            actions: [
                                                assignRequest,
                                                {
                                                    type: 'answerFork',
                                                    params: ({ event }) => ({ completed: event.consent.type }),
                                                },
                                            ],
                                        },
                                        'reauth.completed': {
                                            guard: { type: 'isShownPage', params: { type: 'reauth' } },
                                            target: producingFork,
                                            actions: [
                                                assignRequest,
                                                {
                                                    type: 'answerFork',
                                                    params: ({ event }) => ({
                                                        session: event.session,
                                                        completed: 'reauth' as const,
                                                    }),
                                                },
                                            ],
                                        },
                                        'address.created': {
                                            guard: { type: 'isShownPage', params: { type: 'setup-address' } },
                                            target: producingFork,
                                            actions: [
                                                assignRequest,
                                                {
                                                    type: 'answerFork',
                                                    params: ({ event }) => ({ session: event.session }),
                                                },
                                            ],
                                        },
                                        'fork.retried': {
                                            guard: { type: 'isShownPage', params: { type: 'session-limit' } },
                                            target: producingFork,
                                            actions: assignRequest,
                                        },
                                        'consent.cancelled': [
                                            // The desktop app still waits for a sign-in: keep its fork so another
                                            // account can be picked
                                            {
                                                guard: and(['isShownConsent', 'isDesktopConsent']),
                                                target: 'none',
                                                actions: ['dropConsent', goToSwitcher],
                                            },
                                            {
                                                guard: 'isShownConsent',
                                                target: 'none',
                                                actions: ['dropFork', 'forgetFork', 'dropConsent', goToSwitcher],
                                            },
                                        ],
                                        // Its page and sign-in go
                                        'externalSSO.partnerSignedIn': {
                                            target: 'none',
                                            actions: partnerSignedInActions,
                                        },
                                    },
                                },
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
                                 * ends the loading state, on the app switcher it left or else the account switcher.
                                 */
                                pending: {
                                    tags: [PublicAppStateMachineTags.loggingIn, PublicAppStateMachineTags.signingIn],
                                    on: { 'page.restored': { target: 'none', actions: restoreAfterLogin } },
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
                /** A session signed in, the user picked one or answered a fork's page: where it goes next. */
                loggingIn: {
                    tags: [PublicAppStateMachineTags.loggingIn, PublicAppStateMachineTags.signingIn],
                    initial: 'running',
                    states: {
                        running: {
                            invoke: {
                                src: 'login',
                                input: ({ context, event }) => {
                                    assertEvent(event, [
                                        'login.requested',
                                        'reauth.completed',
                                        'address.created',
                                        `xstate.done.actor.${RESUME_SESSION}`,
                                    ]);
                                    if (event.type === 'reauth.completed') {
                                        return {
                                            context,
                                            session: event.session,
                                            completedInterruptions: ['reauth' as const],
                                        };
                                    }
                                    if (event.type === 'login.requested' || event.type === 'address.created') {
                                        return { context, session: event.session, completedInterruptions: [] };
                                    }
                                    return {
                                        context,
                                        session: { data: event.output, flow: 'switch' as const },
                                        completedInterruptions: [],
                                    };
                                },
                                onDone: onLoggedIn,
                                onError: onLoginFailed,
                            },
                        },
                        /** The fork's sign-in goes on with the user's answer, up to the fork's next page. */
                        producing: { invoke: { ...produceFork, onDone: onLoggedIn, onError: onLoginFailed } },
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
