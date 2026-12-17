import type { BrowserOptions, SeverityLevel } from '@sentry/browser';
import {
    Integrations as SentryIntegrations,
    addBreadcrumb,
    captureException,
    configureScope,
    init,
    makeFetchTransport,
    captureMessage as sentryCaptureMessage,
} from '@sentry/browser';
import type { BrowserTransportOptions } from '@sentry/browser/types/transports/types';
import type { Breadcrumb } from '@sentry/types/types/breadcrumb';
import type { ErrorEvent, Event as SentryEvent, EventHint } from '@sentry/types/types/event';

import { Availability, AvailabilityTypes } from '@proton/utils/availability';

import { getApiError, getIsConnectionIssue } from '../api/helpers/apiErrorHelper';
import { APPS, type APP_NAMES, VPN_HOSTNAME } from '../constants';
import { ApiError } from '../fetch/ApiError';
import { getUIDHeaders } from '../fetch/headers';
import type { ProtonConfig } from '../interfaces/config';
import { isElectronApp } from './desktop';

type SentryContext = {
    authHeaders: { [key: string]: string };
    enabled: boolean;
};

type SentryConfig = {
    host: string;
    release: string;
    environment: string;
};

type SentryDenyUrls = BrowserOptions['denyUrls'];
type SentryIgnoreErrors = BrowserOptions['ignoreErrors'];

type SentryOptions = {
    config: ProtonConfig;
    denyUrls?: SentryDenyUrls;
    ignoreErrors?: SentryIgnoreErrors;
    sentryConfig?: SentryConfig;
    sessionTracking?: boolean;
    UID?: string;
    beforeSendIgnore?: (event: ErrorEvent, hint: EventHint) => boolean;
    setupIgnore?: (config: SentryConfig) => boolean;
};

const context: SentryContext = {
    authHeaders: {},
    enabled: true,
};

const SAFE_QUERY_PARAMS = new Set([
    'page',
    'pagesize',
    'sort',
    'desc',
    'type',
    'parsedomain',
    'start',
    'end',
    'limit',
    'plan',
    'cycle',
    'currency',
    'coupon',
    'billing',
    'minimumcycle',
    'users',
    'trial',
    'app',
    'product',
]);
const QUERY_PARAM_REGEX = /([?&])([\w%][^=&#\s]*)=([^&#\r\n]*)/g;
const EMAIL_ADDRESS_REGEX = /(^|[\s/?#&=@"'<>,;])[^\s/?#&=@"'<>,;]{1,64}(?:@|%40)[^\s/?#&@"'<>,;]{1,253}\.[a-z]{2,}/gi;
const RESET_TOKEN_PATH_REGEX = /(core\/v4\/reset\/)[^/?#]+\/[^/?#]+/gi;
const VERIFICATION_TOKEN_PATH_REGEX = /(core\/v4\/verification\/[^/?#]+\/)[^?#]+/gi;
const UI_SELECTOR_ATTRIBUTES = ['aria-label', 'type', 'name', 'title', 'alt'];
const UI_UNMASKED_ATTRIBUTES = new Set(['type']);
const UI_MASKED_ATTRIBUTES = UI_SELECTOR_ATTRIBUTES.filter((key) => !UI_UNMASKED_ATTRIBUTES.has(key));
/**
 * Backup for `ui.*` breadcrumbs that do not go through `buildUiBreadcrumbMessage`. Sentry writes
 * `[aria-label="…"]` in the DOM selector without escaping the value, so this regex can only guess where a
 * value ends: at the next recorded attribute, at the ` > ` between elements, or at the end of the message.
 * A value that holds one of those leaks its remainder, which is why `buildUiBreadcrumbMessage` rebuilds the
 * message from the element instead. The `|[\s\S]*$` branch, for a value that never ends, is defensive only.
 * `type` is left out as its values are fixed.
 */
const UI_SELECTOR_ATTRIBUTE_REGEX = new RegExp(
    `\\[(${UI_MASKED_ATTRIBUTES.join('|')})="(?:[\\s\\S]*?"\\](?=\\[(?:${UI_SELECTOR_ATTRIBUTES.join('|')})="|\\s>\\s|$)|[\\s\\S]*$)`,
    'g'
);
const UI_SELECTOR_MAX_LENGTH = 80;
const UI_SELECTOR_MAX_HEIGHT = 5;

const getUiElementSelector = (elem: Element): string => {
    if (!elem?.tagName) {
        return '';
    }
    const dataset = (elem as HTMLElement).dataset;
    if (dataset?.sentryComponent) {
        return dataset.sentryComponent;
    }
    const out = [elem.tagName.toLowerCase()];
    if (elem.id) {
        out.push(`#${elem.id}`);
    }
    if (elem.className && typeof elem.className === 'string') {
        elem.className.split(/\s+/).forEach((className) => out.push(`.${className}`));
    }
    UI_SELECTOR_ATTRIBUTES.forEach((key) => {
        const value = elem.getAttribute(key);
        if (value) {
            out.push(UI_UNMASKED_ATTRIBUTES.has(key) ? `[${key}="${value}"]` : `[${key}="[Filtered]"]`);
        }
    });
    return out.join('');
};

/**
 * Rebuilds the message of a `ui.*` breadcrumb the way `htmlTreeAsString` of `@sentry/utils` does (tag, id,
 * classes, then `aria-label`, `type`, `name`, `title` and `alt`; up to 5 elements joined by ` > `, stopping at
 * `html` or past 80 characters), but writes the attributes that may hold user data, such as a file name in a
 * Drive row's `aria-label`, as `[attr="[Filtered]"]`. Nothing is parsed out of a string.
 * Returns `undefined` when the breadcrumb does not come from a DOM element or the element cannot be read.
 */
const buildUiBreadcrumbMessage = (domEvent: unknown): string | undefined => {
    try {
        const candidate = domEvent as { target?: unknown } | null | undefined;
        let current = (candidate?.target ? candidate.target : candidate) as Element | null | undefined;
        if (!current?.tagName || typeof current.getAttribute !== 'function') {
            return undefined;
        }
        const out: string[] = [];
        let length = 0;
        for (let height = 1; current && height <= UI_SELECTOR_MAX_HEIGHT; height++) {
            const next = getUiElementSelector(current);
            if (next === 'html' || (height > 1 && length + out.length * 3 + next.length >= UI_SELECTOR_MAX_LENGTH)) {
                break;
            }
            out.push(next);
            length += next.length;
            current = current.parentNode as Element | null;
        }
        return out.reverse().join(' > ');
    } catch {
        return undefined;
    }
};

/**
 * Anything from the first hash on. A minified Lexical or React error (`Minified Lexical error #131; visit …`) keeps
 * its `#<code>`: that hash starts no fragment, and the code is what identifies the error. What follows the code is
 * still redacted.
 */
const FRAGMENT_REGEX = /(?:(Minified (?:Lexical|React) error #\d+)|#|%23).*$/is;

/**
 * A production Lexical error, as Lexical throws it:
 * `Minified Lexical error #211; visit https://lexical.dev/docs/error?code=211&v=12&v=text for the full message or …`.
 * Its `v` parameters are the arguments of the error message (node keys, node types, offsets…), the only context it has.
 * Sentry may have truncated the text after them.
 */
const MINIFIED_LEXICAL_ERROR_REGEX =
    /Minified Lexical error #(\d+); visit https:\/\/lexical\.dev\/docs\/error\?code=\1((?:&v=[^&#\s]*)*)(?: for the full message or use the non-minified dev environment for full errors and additional helpful warnings\.)?/;

/**
 * A Lexical error argument we keep: a node key, a node type, a number, an extension name (`@lexical/rich-text`), a
 * version. Anything else (text, spaces, anything longer) is redacted.
 */
const SAFE_LEXICAL_ERROR_ARG_REGEX = /^@?[\w.+/:-]{0,64}$/;

/** The apps where we keep the arguments of a minified Lexical error, see `MINIFIED_LEXICAL_ERROR_REGEX`. */
const APPS_KEEPING_LEXICAL_ERROR_ARGS = new Set<APP_NAMES>([APPS.PROTONDOCS, APPS.PROTONDOCSEDITOR]);

const getSafeLexicalErrorArg = (arg: string) => {
    try {
        return SAFE_LEXICAL_ERROR_ARG_REGEX.test(decodeURIComponent(arg.replace(/\+/g, ' '))) ? arg : '[Filtered]';
    } catch {
        return '[Filtered]';
    }
};

const formatMinifiedLexicalError = (code: string, args: string) => {
    const safeArgs = args
        .split('&v=')
        .slice(1)
        .map((arg) => `&v=${getSafeLexicalErrorArg(arg)}`)
        .join('');

    return `Minified Lexical error #${code}; visit https://lexical.dev/docs/error?code=${code}${safeArgs}`;
};

const redactFragmentMatch = (match: string, minifiedError?: string) => {
    if (minifiedError === undefined) {
        return '#[Filtered]';
    }

    return match.length > minifiedError.length ? `${minifiedError}[Filtered]` : minifiedError;
};

/**
 * Maximum depth we walk into `data` / `extra` containers when redacting. Kept in
 * sync with the `normalizeDepth` passed to Sentry's `init`, since anything
 * deeper than that is dropped before it leaves the browser anyway.
 */
const MAX_REDACTION_DEPTH = 5;

type RedactionOptions = {
    /**
     * `ui.*` breadcrumb messages are DOM selectors (e.g. `div#root > button`),
     * where a `#` carries no secret and redacting it destroys the selector.
     */
    redactFragment?: boolean;
    /**
     * Keep a minified Lexical error with its arguments (`MINIFIED_LEXICAL_ERROR_REGEX`), not only its code. Only
     * for the apps in `APPS_KEEPING_LEXICAL_ERROR_ARGS`.
     */
    keepLexicalErrorArgs?: boolean;
};

/**
 * Redact the values we consider sensitive anywhere in a Sentry event:
 * - anything after a hash, which may be sensitive (e.g. a public share password,
 *   Ex: https://drive.proton.dev/urls/TBYS1295RG#[password]);
 * - every query parameter value, except the keys in `SAFE_QUERY_PARAMS`;
 * - email addresses, wherever they are (path: calendar busy-schedule, free text);
 * - the username and token of core/v4/reset/{username}/{token};
 * - the token and code of core/v4/verification/{method}/{token}/{code}.
 *
 * The code of a minified Lexical or React error is kept, see `FRAGMENT_REGEX`, and with `keepLexicalErrorArgs`, the
 * arguments of a minified Lexical error too.
 */
export const redactSensitiveString = (
    value: string,
    { redactFragment = true, keepLexicalErrorArgs = false }: RedactionOptions = {}
): string => {
    const lexicalError = redactFragment && keepLexicalErrorArgs ? MINIFIED_LEXICAL_ERROR_REGEX.exec(value) : null;
    const beforeLexicalError = lexicalError ? value.slice(0, lexicalError.index) : '';

    // A hash before the error starts a fragment, which redacts the error too.
    if (lexicalError && !/#|%23/.test(beforeLexicalError)) {
        const [error, code, args] = lexicalError;
        const afterLexicalError = value.slice(lexicalError.index + error.length);

        return `${redactSensitiveString(beforeLexicalError)}${formatMinifiedLexicalError(code, args)}${afterLexicalError ? '[Filtered]' : ''}`;
    }

    const withoutPII = value
        .replace(QUERY_PARAM_REGEX, (match, separator, key) =>
            SAFE_QUERY_PARAMS.has(key.replace(/\[\]$/, '').toLowerCase()) ? match : `${separator}${key}=[Filtered]`
        )
        .replace(EMAIL_ADDRESS_REGEX, '$1[Filtered]')
        .replace(RESET_TOKEN_PATH_REGEX, '$1[Filtered]/[Filtered]')
        .replace(VERIFICATION_TOKEN_PATH_REGEX, '$1[Filtered]');

    return redactFragment ? withoutPII.replace(FRAGMENT_REGEX, redactFragmentMatch) : withoutPII;
};

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const prototype = Object.getPrototypeOf(value);

    return prototype === Object.prototype || prototype === null;
};

/**
 * Redact every string reachable in a plain object / array, in place. Only plain
 * objects and arrays are traversed, so class instances handed to Sentry are left
 * for its own serialiser to deal with.
 */
const redactSensitiveContainer = (
    container: Record<string, unknown> | unknown[],
    options?: RedactionOptions,
    depth = 0
) => {
    if (depth >= MAX_REDACTION_DEPTH) {
        return;
    }

    const entries: [string | number, unknown][] = Array.isArray(container)
        ? container.map((value, index) => [index, value])
        : Object.entries(container);

    for (const [key, value] of entries) {
        if (typeof value === 'string') {
            (container as Record<string | number, unknown>)[key] = redactSensitiveString(value, options);
        } else if (Array.isArray(value) || isPlainObject(value)) {
            redactSensitiveContainer(value, options, depth + 1);
        }
    }
};

/**
 * Redacts what may be sensitive anywhere in an event, in place (see `redactSensitiveString`): its request, message,
 * contexts, tags, breadcrumbs, exception values and extra.
 */
const redactSentryEvent = <T extends SentryEvent>(event: T, redactionOptions: RedactionOptions): T => {
    if (event.request?.url) {
        event.request.url = redactSensitiveString(event.request.url, redactionOptions);
    }

    if (event.request?.headers) {
        redactSensitiveContainer(event.request.headers, redactionOptions);
    }

    if (event.message) {
        event.message = redactSensitiveString(event.message, redactionOptions);
    }

    if (event.contexts) {
        redactSensitiveContainer(event.contexts, redactionOptions);
    }

    if (event.tags) {
        redactSensitiveContainer(event.tags, redactionOptions);
    }
    if (event.breadcrumbs) {
        event.breadcrumbs = event.breadcrumbs.map((breadcrumb) => {
            if (breadcrumb.category === 'fetch' && breadcrumb.data) {
                breadcrumb.message = breadcrumb.data.url;
            }

            // DOM breadcrumbs (`ui.click`, `ui.input`…) describe the element as a CSS-like selector that
            // includes some of its attributes. Labels, titles, alt texts and names often hold user data,
            // such as a file or device name in a Drive row's `aria-label`.
            if (breadcrumb.category?.startsWith('ui.') && breadcrumb.message) {
                breadcrumb.message = breadcrumb.message.replace(UI_SELECTOR_ATTRIBUTE_REGEX, '[$1="[Filtered]"]');
            }

            // The rules above only cover the breadcrumb categories that existed when they
            // were written. Every other breadcrumb has to get the same treatment rather
            // than passing through untouched: `drive.logger`, for instance, carries every
            // Drive log line as a free-form string. Redact generically so that the next
            // category someone adds is covered by default.
            const redactFragment = !breadcrumb.category?.startsWith('ui.');

            if (breadcrumb.message) {
                breadcrumb.message = redactSensitiveString(breadcrumb.message, {
                    ...redactionOptions,
                    redactFragment,
                });
            }

            if (breadcrumb.data) {
                redactSensitiveContainer(breadcrumb.data, { ...redactionOptions, redactFragment });
            }

            return breadcrumb;
        });
    }

    // Anything after a hash may be sensitive (e.g. a public share password, Ex:
    // https://drive.proton.dev/urls/TBYS1295RG#[password]), so always redact it.
    if (event.exception && event.exception.values) {
        event.exception.values = event.exception.values.map((error) => {
            if (error.value) {
                error.value = redactSensitiveString(error.value, redactionOptions);
            }

            return error;
        });
    }

    // `extra` is free-form and is never enumerated above, yet it carries raw strings
    // (e.g. Drive's `extra.logMessage`, which is the verbatim log line whose copy in
    // `event.exception` we do redact). Run last so additions above are covered too.
    if (event.extra) {
        redactSensitiveContainer(event.extra, redactionOptions);
    }

    return event;
};

export const setUID = (uid: string | undefined) => {
    context.authHeaders = uid ? getUIDHeaders(uid) : {};
};

export const setSentryEnabled = (enabled: boolean) => {
    context.enabled = enabled;
};

type FirstFetchParameter = Parameters<typeof fetch>[0];
const getContentTypeHeaders = (input: FirstFetchParameter): HeadersInit => {
    const url = input.toString();
    /**
     * The sentry library does not append the content-type header to requests. The documentation states
     * what routes accept what content-type. Those content-type headers are also expected through our sentry tunnel.
     */
    if (url.includes('/envelope/')) {
        return { 'content-type': 'application/x-sentry-envelope' };
    }

    if (url.includes('/store/')) {
        return { 'content-type': 'application/json' };
    }

    return {};
};

const sentryFetch: typeof fetch = (input, init?) => {
    return globalThis.fetch(input, {
        ...init,
        headers: {
            ...init?.headers,
            ...getContentTypeHeaders(input),
            ...context.authHeaders,
        },
    });
};

const makeProtonFetchTransport = (options: BrowserTransportOptions) => {
    return makeFetchTransport(options, sentryFetch);
};

const isLocalhost = (host: string) => host.startsWith('localhost');
export const isProduction = (host: string) =>
    host.endsWith('.proton.me') || host.endsWith('.protonvpn.com') || host === VPN_HOSTNAME;

const getDefaultSentryConfig = ({ APP_VERSION, COMMIT }: ProtonConfig): SentryConfig => {
    const host = self.location.host;
    return {
        host,
        release: isProduction(host) ? APP_VERSION : COMMIT,
        environment: host.split('.').splice(1).join('.'),
    };
};

const getDefaultDenyUrls = (): SentryDenyUrls => {
    return [
        // Google Adsense
        /pagead\/js/i,
        // Facebook flakiness
        /graph\.facebook\.com/i,
        // Facebook blocked
        /connect\.facebook\.net\/en_US\/all\.js/i,
        // Woopra flakiness
        /eatdifferent\.com\.woopra-ns\.com/i,
        /static\.woopra\.com\/js\/woopra\.js/i,
        // Chrome extensions
        /extensions\//i,
        /chrome:\/\//i,
        /chrome-extension:\/\//i,
        /moz-extension:\/\//i,
        /webkit-masked-url:\/\//i,
        // Facebook in-app browser scripts
        /iabjs:\/\//i,
        // Other plugins
        /127\.0\.0\.1:4001\/isrunning/i, // Cacaoweb
        /webappstoolbarba\.texthelp\.com\//i,
        /metrics\.itunes\.apple\.com\.edgesuite\.net\//i,
    ];
};

const getDefaultIgnoreErrors = (): SentryIgnoreErrors => {
    return [
        // Ignore random plugins/extensions
        'top.GLOBALS',
        'canvas.contentDocument',
        'MyApp_RemoveAllHighlights',
        'atomicFindClose',
        // See http://toolbar.conduit.com/Developer/HtmlAndGadget/Methods/JSInjection.aspx
        'conduitPage',
        // https://bugzilla.mozilla.org/show_bug.cgi?id=1678243
        'XDR encoding failure',
        'Request timed out',
        'No network connection',
        'Failed to fetch',
        'Load failed',
        'NetworkError when attempting to fetch resource.',
        'webkitExitFullScreen', // Bug in Firefox for iOS.
        'InactiveSession',
        'InvalidStateError', // Ignore Pale Moon throwing InvalidStateError trying to use idb
        'UnhandledRejection', // Happens too often in extensions and we have lints for that, so should be safe to ignore.
        /chrome-extension/,
        /moz-extension/,
        /window\.ethereum/, // Uncaught errors from browser-injected wallet scripts (see brave/brave-browser#58670).
        /Invalid call to runtime\./, // WebKit errors from extension scripts messaging their extension (see WebKit bug 246620).
        'TransferCancel', // User action to interrupt upload or download in Drive.
        'UploadConflictError', // User uploading the same file again in Drive.
        'UploadUserError', // Upload error on user's side in Drive.
        'ValidationError', // Validation error on user's side in Drive.
        'ChunkLoadError', // WebPack loading source code.
        /ResizeObserver loop/, // Chromium bug https://stackoverflow.com/questions/49384120/resizeobserver-loop-limit-exceeded
        // See: http://blog.errorception.com/2012/03/tale-of-unfindable-js-error.html
        'originalCreateNotification',
        'http://tt.epicplay.com',
        "Can't find variable: ZiteReader",
        'jigsaw is not defined',
        'ComboSearch is not defined',
        'http://loading.retry.widdit.com/',
        // Facebook borked
        'fb_xd_fragment',
        // ISP "optimizing" proxy - `Cache-Control: no-transform` seems to reduce this. (thanks @acdha)
        // See http://stackoverflow.com/questions/4113268/how-to-stop-javascript-injection-from-vodafone-proxy
        'bmi_SafeAddOnload',
        'EBCallBackMessageReceived',
        // Avast extension error
        '_avast_submit',
        'AbortError',
        /unleash/i,
        /Unexpected EOF/i,
        // React DOM throwing this error, however it seems it has no impact on user experience.
        'Permission denied to access property "type"',
        "Can't find variable: FileReader", // Ignore FileReader error as it is thrown by bots crawling our apps
        /__firefox__/, // Firefox for iOS injected scripts
        "Can't find variable: EmptyRanges", // Injected script on iOS Safari
    ];
};

const getAppSentryDSN = ({ SENTRY_DSN, SENTRY_DESKTOP_DSN }: ProtonConfig) =>
    isElectronApp ? SENTRY_DESKTOP_DSN || SENTRY_DSN : SENTRY_DSN;

const getRedactionOptions = ({ APP_NAME }: ProtonConfig): RedactionOptions => ({
    keepLexicalErrorArgs: APPS_KEEPING_LEXICAL_ERROR_ARGS.has(APP_NAME),
});

/**
 * The DSN that sends through the API's Sentry tunnel on `host`.
 * Assumes sentryDSN is: https://111b3eeaaec34cae8e812df705690a36@sentry/11
 * To get https://111b3eeaaec34cae8e812df705690a36@protonmail.com/api/core/v4/reports/sentry/11
 */
const getTunnelDSN = (sentryDSN: string, host: string) =>
    sentryDSN.replace('sentry', `${host}/api/core/v4/reports/sentry`);

function main({
    config,
    denyUrls = getDefaultDenyUrls(),
    ignoreErrors = getDefaultIgnoreErrors(),
    sentryConfig = getDefaultSentryConfig(config),
    sessionTracking = false,
    UID,
    beforeSendIgnore,
    setupIgnore = ({ host }) => isLocalhost(host),
}: SentryOptions) {
    const { APP_VERSION } = config;
    const sentryDSN = getAppSentryDSN(config);
    const { host, release, environment } = sentryConfig;
    const redactionOptions = getRedactionOptions(config);

    // No need to configure it if we don't load the DSN
    if (!sentryDSN || setupIgnore(sentryConfig)) {
        return;
    }

    setUID(UID);

    init({
        dsn: getTunnelDSN(sentryDSN, host),
        release,
        environment,
        normalizeDepth: 5,
        transport: makeProtonFetchTransport,
        autoSessionTracking: sessionTracking,
        // do not log calls to console.log, console.error, etc.
        integrations: [
            new SentryIntegrations.Breadcrumbs({
                console: false,
            }),
        ],
        // Disable client reports. Client reports are used by sentry to retry events that failed to send on visibility change.
        // Unfortunately Sentry does not use the custom transport for those, and thus fails to add the headers the API requires.
        sendClientReports: false,
        beforeBreadcrumb(breadcrumb, hint) {
            // Build the message of DOM breadcrumbs from the element, so that labels, titles, alt texts and names
            // never get into it. `redactSentryEvent` keeps a regex as a backup. Fail closed: a message that
            // cannot be rebuilt becomes Sentry's own `<unknown>` instead of keeping the raw selector.
            if (breadcrumb.category?.startsWith('ui.')) {
                breadcrumb.message = buildUiBreadcrumbMessage(hint?.event) ?? '<unknown>';
            }
            return breadcrumb;
        },
        beforeSend(event, hint) {
            if (beforeSendIgnore?.(event, hint)) {
                return null;
            }

            const error = hint?.originalException as any;
            const stack = typeof error === 'string' ? error : error?.stack;
            // Filter out broken ferdi errors
            if (stack && stack.match(/ferdi|franz/i)) {
                return null;
            }

            // Not interested in uncaught API errors, or known errors
            if (error instanceof ApiError || error?.trace === false) {
                return null;
            }

            if (!context.enabled) {
                return null;
            }

            // This should help provide more context for Promise rejections that throw an Event object instead of an Error object.
            if (hint && hint.originalException instanceof Event) {
                event.extra = event.extra || {};
                event.extra.originalEvent = {
                    type: hint.originalException.type,
                    target: String(hint.originalException.target),
                };
            }

            return redactSentryEvent(event, redactionOptions);
        },
        // Some ignoreErrors and denyUrls are taken from this gist: https://gist.github.com/Chocksy/e9b2cdd4afc2aadc7989762c4b8b495a
        // This gist is suggested in the Sentry documentation: https://docs.sentry.io/clients/javascript/tips/#decluttering-sentry
        ignoreErrors,
        denyUrls,
    });

    configureScope((scope) => {
        scope.setTag('appVersion', APP_VERSION);
    });
}

type SentryTunnelOptions = {
    /** The project's DSN, rewritten to the API's Sentry tunnel on the app's host */
    dsn: string;
    /** The app's own Sentry fetch: the content type the tunnel expects, and the session's UID headers */
    fetch: typeof fetch;
    /** False while the user doesn't allow crash reports (`setSentryEnabled`) */
    enabled: () => boolean;
    environment: string;
    /** The app's redaction, as its own client's `beforeSend` applies it */
    beforeSend: <T extends SentryEvent>(event: T, hint: EventHint) => T | null;
};

/**
 * What a Sentry client of a library's own needs to send to that library's project, `projectDSN` (in the form
 * `https://<key>@sentry/<id>`, as the app's DSN), the way the app's client sends to the app's: through the API's Sentry
 * tunnel, while the user allows crash reports, with the same environment and redaction. Undefined where the app's client
 * sends nothing: a build without the app's DSN (anything but production), or localhost.
 */
export const getSentryTunnelOptions = (
    config: ProtonConfig,
    projectDSN: string,
    { host, environment }: SentryConfig = getDefaultSentryConfig(config)
): SentryTunnelOptions | undefined => {
    if (!getAppSentryDSN(config) || isLocalhost(host)) {
        return undefined;
    }
    const redactionOptions = getRedactionOptions(config);

    return {
        dsn: getTunnelDSN(projectDSN, host),
        fetch: sentryFetch,
        enabled: () => context.enabled,
        environment,
        beforeSend: (event) => redactSentryEvent(event, redactionOptions),
    };
};

export const setSentryTags = (tags: Record<string, any>) => {
    configureScope((scope) => {
        for (const [tagName, value] of Object.entries(tags)) {
            scope.setTag(tagName, value);
        }
    });
};

export const traceError = (...args: Parameters<typeof captureException>) => {
    if (!isLocalhost(self.location.host)) {
        captureException(...args);
        Availability.mark(AvailabilityTypes.SENTRY);
    }
};

export const addSentryBreadcrumb = (breadcrumb: Breadcrumb): void => {
    if (typeof self === 'undefined' || isLocalhost(self.location.host)) {
        return;
    }
    addBreadcrumb(breadcrumb);
};

export const captureMessage = (...args: Parameters<typeof sentryCaptureMessage>) => {
    if (!isLocalhost(self.location.host)) {
        sentryCaptureMessage(...args);
    }
};

export const getSentryError = (error: any): any => {
    if (error instanceof ApiError) {
        const { message, code } = getApiError(error);
        return message && code >= 400 && code < 500 ? message : null;
    }
    if (
        !error ||
        error.ignore ||
        getIsConnectionIssue(error) ||
        error.message === 'Failed to fetch' ||
        error.message === 'Load failed' ||
        error.message === 'Operation aborted' ||
        error.name === 'AbortError'
    ) {
        return;
    }
    return error;
};

export enum SentryMailInitiatives {
    ASSISTANT = 'assistant',
    ATTACHMENT_ENCRYPTION_ERROR = 'attachment-encryption-error',
    ATTACHMENT_UPLOAD_ERROR = 'attachment-upload-error',
    COMPOSER = 'composer',
    DRAWER_SECURITY_CENTER = 'drawer-security-center',
    DRAWER_VPN = 'drawer-vpn',
    LIST_ACTIONS_TELEMETRY = 'list-actions-telemetry',
    MAIL_ONBOARDING = 'mail-onboarding',
    MAIL_REDUX_ERRORS = 'mail-redux-errors',
    MIGRATION_TOOL = 'migration-tool',
    MOVE_ACTIONS = 'move-actions',
    REMOVE_EMAIL_TRACKERS = 'remove-email-trackers',
    SAVE_TO_DRIVE = 'save-to-drive',
    SEND_FROM_DRIVE = 'send-from-drive',
    UPSELL_MODALS = 'upsell-modals',
    CATEGORIES_VIEW = 'categories-view',
    LOGGER = 'mail-logger',
}

export enum SentryCommonInitiatives {
    POST_SUBSCRIPTION = 'post-subscription',
    ENCRYPTED_SEARCH = 'encrypted-search',
    CONTACT_IMPORT = 'contact-import',
    EVENT_NOTIFIER = 'event-notifier',
}

export enum SentryCalendarInitiatives {
    RSVP_NOTE = 'rsvp-note',
    BOOKINGS = 'bookings',
}

export enum SentryRealtimeInitiatives {
    SDK_SWITCH = 'realtime-sdk-switch',
}

export type SentryInitiative =
    | `${SentryMailInitiatives}`
    | `${SentryCommonInitiatives}`
    | `${SentryCalendarInitiatives}`
    | `${SentryRealtimeInitiatives}`;

type CaptureExceptionArgs = Parameters<typeof captureException>;

type InitiativeContext = {
    tags?: Record<string, string>;
    extra?: Record<string, unknown>;
    level?: SeverityLevel;
    fingerprint?: string[];
};

/**
 * Capture error with an additional initiative tag
 */
export const traceInitiativeError = (
    initiative: SentryInitiative,
    error: CaptureExceptionArgs[0],
    context?: InitiativeContext
) => {
    if (!isLocalhost(self.location.host)) {
        captureException(error, {
            ...context,
            tags: {
                ...context?.tags,
                initiative,
            },
        });
    }
};

/**
 * Capture message with an additional initiative tag
 */
export const captureInitiativeMessage = (
    initiative: SentryInitiative,
    message: string,
    context?: InitiativeContext
) => {
    captureMessage(message, {
        ...context,
        tags: {
            ...context?.tags,
            initiative,
        },
    });
};

export default main;
