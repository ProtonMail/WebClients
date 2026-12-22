import { APPS, type APP_NAMES } from '../../constants';

export const ForkVersion = 2;

/** The page of each app that consumes a fork. */
export const FORK_PATH = '/login';

/** Served by Calendar's booking app, so the login brings the fork straight back there rather than to /login */
export const BOOKING_FORK_ENTRY_PATH = '/bookings';

/** The other pages that consume a fork, per app, see `forkEntryPath`. A fork lands on no other page. */
export const FORK_ENTRY_PATHS: Partial<Record<APP_NAMES, readonly string[]>> = {
    [APPS.PROTONCALENDAR]: [BOOKING_FORK_ENTRY_PATH],
};

export enum ForkType {
    SWITCH = '1',
    SIGNUP = '2',
    LOGIN = '3',
}

export type ForkPayloadVersion = 1 | 2 | 3;

/** Apps that consume a web fork on `FORK_PATH` of their own subdomain, or by message for an extension */
export const ForkableApps: ReadonlySet<APP_NAMES> = new Set<APP_NAMES>([
    APPS.PROTONMAIL,
    APPS.PROTONCONTACTS,
    APPS.PROTONDRIVE,
    APPS.PROTONCALENDAR,
    APPS.PROTONPASS,
    APPS.PROTONDOCS,
    APPS.PROTONEXTENSION,
    APPS.PROTONPASSBROWSEREXTENSION,
    APPS.PROTONVPNBROWSEREXTENSION,
    APPS.PROTONWALLET,
    APPS.PROTONLUMO,
    APPS.PROTONAUTHENTICATOR,
    APPS.PROTONMEET,
    APPS.PROTONSPACES,
    APPS.PROTONCONSOLE,
    APPS.PROTONTRANSLATE,
]);

/** Apps without a page to consume a web fork, so they sign in only through a desktop fork (`/desktop/login`) */
export const DesktopOnlyForkableApps: ReadonlySet<APP_NAMES> = new Set<APP_NAMES>([APPS.PROTONBRIDGE]);

export enum ForkSearchParameters {
    App = 'app',
    State = 'state',
    Base64Key = 'sk',
    Version = 'v',
    LocalID = 'u',
    ForkType = 't',
    Persistent = 'p',
    Trusted = 'tr',
    Prompt = 'prompt',
    Independent = 'independent',
    PayloadType = 'pt',
    Source = 'source',
    Selector = 'selector',
    PayloadVersion = 'pv',
    PromptType = 'promptType',
    PromptBypass = 'promptBypass',
    Plan = 'plan',
    Cycle = 'cycle',
    PartnerId = 'partnerId',
    UnauthenticatedReturnUrl = 'uru',
    Token = 'token',
    ForkChallenge = 'forkChallenge',
    ChildClientID = 'clientId',
}

export enum ExtraSessionForkSearchParameters {
    Email = 'email',
}
