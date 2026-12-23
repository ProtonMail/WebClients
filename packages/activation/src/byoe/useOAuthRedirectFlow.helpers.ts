const STORAGE_KEY = 'proton:oauth-redirect-state';
/** The callback already read in this tab, so that a reload of the page can resume its session and its connection. */
const HANDLED_STORAGE_KEY = 'proton:oauth-session';
const CALLBACK_PARAMS = ['code', 'error', 'state', 'scope', 'authuser', 'prompt', 'hd'];
/** A callback this old can restore the session, but not the connection or its choices. */
const CALLBACK_TTL = 30 * 60 * 1000;

export interface OAuthRedirectState {
    /** Compared against the `state` returned by the provider, to make sure we started this authorization. */
    uid: string;
    /** Whether the user asked to import their existing emails. */
    importEmails: boolean;
    /** Where to send the user once the flow is done. Not validated here. */
    redirect?: string;
    /** Whether the native app asked to connect without a tap, so the user is handed back to it once connected. */
    autoConnect?: boolean;
    /** Set when reconnecting a disconnected address: its ID, to find the address (and so the Gmail account) back. */
    reconnectAddressID?: string;
    /** Epoch ms at which the funnel began, so its duration survives the redirect (telemetry timers live in memory). */
    creationStartedAt?: number;
    /** Session to resume when the provider sends the user back, for apps whose one-time login link is consumed on load. */
    sessionUID?: string;
    /**
     * Local ID of the persisted session, when there is one. It lets the app resume the session with its key password,
     * which is encrypted in local storage with the client key held by the API.
     */
    sessionLocalID?: number;
    /** BYOE addresses the user had before leaving, to recognize the address created by an interrupted connection. */
    knownAddressIDs?: string[];
}

interface HandledOAuthCallback {
    state: OAuthRedirectState;
    handledAt?: number;
    pending: boolean;
}

export interface OAuthSession {
    UID: string;
    localID: number | undefined;
}

export type OAuthCallbackResult =
    | { type: 'none' }
    | { type: 'error'; state?: OAuthRedirectState }
    | { type: 'code'; code: string; state: OAuthRedirectState }
    /**
     * The page was loaded again after the code was read, before its connection ended (a reload, or the same callback
     * opened twice). The code is single use, so only the state is returned.
     */
    | { type: 'resumed'; state: OAuthRedirectState }
    /** Google returned again after the attempt ended. Keep its choices, but do not restart it. */
    | { type: 'replayed'; state: OAuthRedirectState };

export const storeOAuthRedirectState = (state: OAuthRedirectState) => {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
};

const clearOAuthRedirectState = () => {
    sessionStorage.removeItem(STORAGE_KEY);
};

const readStoredValue = (key: string): unknown => {
    try {
        const raw = sessionStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
};

/** Returns the state, or undefined when it is missing, malformed or tampered with. */
const parseOAuthRedirectState = (value: unknown): OAuthRedirectState | undefined => {
    const parsed = value as Partial<Record<keyof OAuthRedirectState, unknown>> | null | undefined;

    if (typeof parsed?.uid !== 'string' || typeof parsed.importEmails !== 'boolean') {
        return;
    }

    const { knownAddressIDs } = parsed;

    return {
        uid: parsed.uid,
        importEmails: parsed.importEmails,
        redirect: typeof parsed.redirect === 'string' ? parsed.redirect : undefined,
        autoConnect: typeof parsed.autoConnect === 'boolean' ? parsed.autoConnect : undefined,
        reconnectAddressID: typeof parsed.reconnectAddressID === 'string' ? parsed.reconnectAddressID : undefined,
        creationStartedAt: typeof parsed.creationStartedAt === 'number' ? parsed.creationStartedAt : undefined,
        sessionUID: typeof parsed.sessionUID === 'string' ? parsed.sessionUID : undefined,
        sessionLocalID:
            typeof parsed.sessionLocalID === 'number' && Number.isInteger(parsed.sessionLocalID)
                ? parsed.sessionLocalID
                : undefined,
        knownAddressIDs:
            Array.isArray(knownAddressIDs) && knownAddressIDs.every((id) => typeof id === 'string')
                ? knownAddressIDs
                : undefined,
    };
};

/** Returns the stored state, or undefined when it is missing, malformed or tampered with. */
export const readOAuthRedirectState = (): OAuthRedirectState | undefined => {
    return parseOAuthRedirectState(readStoredValue(STORAGE_KEY));
};

const storeHandledOAuthCallback = (handled: HandledOAuthCallback) => {
    sessionStorage.setItem(HANDLED_STORAGE_KEY, JSON.stringify(handled));
};

/** Only callbacks that carry a session are kept: they are the ones a reload cannot resume otherwise. */
const readHandledOAuthCallback = (): HandledOAuthCallback | undefined => {
    const parsed = readStoredValue(HANDLED_STORAGE_KEY) as {
        state?: unknown;
        handledAt?: unknown;
        pending?: unknown;
    } | null;
    const state = parseOAuthRedirectState(parsed?.state);

    if (!state?.sessionUID) {
        return;
    }

    return {
        state,
        handledAt: typeof parsed?.handledAt === 'number' ? parsed.handledAt : undefined,
        pending: parsed?.pending === true,
    };
};

/** Forgets the callback kept for a reload, e.g. on logout or when another session opens the page. */
export const clearOAuthSession = () => {
    sessionStorage.removeItem(HANDLED_STORAGE_KEY);
};

/** The connection of the handled callback ended, whatever way: a reload keeps the session but does not resume it. */
export const settleOAuthCallback = () => {
    const handled = readHandledOAuthCallback();
    if (handled?.pending) {
        storeHandledOAuthCallback({ ...handled, pending: false });
    }
};

const getHandledCallbackResult = (
    handled: HandledOAuthCallback | undefined,
    isReplay: boolean
): OAuthCallbackResult => {
    if (handled?.handledAt === undefined || Date.now() - handled.handledAt > CALLBACK_TTL) {
        return { type: 'none' };
    }
    if (handled.pending) {
        return { type: 'resumed', state: handled.state };
    }
    return isReplay ? { type: 'replayed', state: handled.state } : { type: 'none' };
};

const toOAuthSession = (state: OAuthRedirectState | undefined): OAuthSession | undefined => {
    if (!state?.sessionUID) {
        return;
    }
    return { UID: state.sessionUID, localID: state.sessionLocalID };
};

/**
 * Reads the provider's callback from the URL. `none` is an ordinary page load. A callback is `error` when the user
 * declined or when `state` does not match the one stored before leaving. The stored state is single use: it is
 * removed as soon as a callback is read, so a code is never returned twice.
 *
 * A callback that carries a session is kept for page reloads and repeat returns from Google. An unfinished connection
 * returns `resumed`. Once it ends, only a return with that same OAuth state returns `replayed`.
 */
export const readOAuthCallback = (searchParams: URLSearchParams): OAuthCallbackResult => {
    const code = searchParams.get('code');
    const error = searchParams.get('error');
    const state = searchParams.get('state');
    const handled = readHandledOAuthCallback();

    if (!code && !error) {
        return getHandledCallbackResult(handled, false);
    }

    const stored = readOAuthRedirectState();
    // Going back to Google can return a different code for an already used state. Never exchange it or
    // discard the state of a newer attempt that may still be in flight.
    if (state && handled?.state.uid === state && stored?.uid !== state) {
        return getHandledCallbackResult(handled, true);
    }

    clearOAuthRedirectState();
    if (!stored || stored.uid !== state) {
        return { type: 'error' };
    }

    if (stored.sessionUID) {
        // Only a code starts a connection that a reload could interrupt
        storeHandledOAuthCallback({ state: stored, handledAt: Date.now(), pending: Boolean(code && !error) });
    }

    if (error || !code) {
        // The stored state is ours (uid matches), e.g. the user declined: callers can still use it
        return { type: 'error', state: stored };
    }

    return { type: 'code', code, state: stored };
};

/**
 * Returns the session stored before leaving, when the URL carries the `state` of that authorization.
 * Unlike `readOAuthCallback`, it does not consume the stored state.
 * Without any callback param, or with the `state` of the callback already read, the page was loaded again after
 * that callback: returns the session kept by it.
 */
export const readOAuthSession = (searchParams: URLSearchParams): OAuthSession | undefined => {
    const state = searchParams.get('state');
    const handled = readHandledOAuthCallback();

    if (!state && !searchParams.has('code') && !searchParams.has('error')) {
        return toOAuthSession(handled?.state);
    }

    if (!state) {
        return;
    }

    const stored = readOAuthRedirectState();
    if (stored?.uid === state) {
        return toOAuthSession(stored);
    }

    return handled?.state.uid === state ? toOAuthSession(handled.state) : undefined;
};

/** Returns a copy of the URL without the params added by the provider. Other params (e.g. `action`) are kept. */
export const removeOAuthCallbackParams = (url: URL): URL => {
    const cleaned = new URL(url.toString());
    CALLBACK_PARAMS.forEach((param) => cleaned.searchParams.delete(param));
    return cleaned;
};
