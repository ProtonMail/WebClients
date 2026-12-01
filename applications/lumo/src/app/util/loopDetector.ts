import { captureMessage } from '@proton/shared/lib/helpers/sentry';

/**
 * Reports work that repeats far more often than normal use causes (a render or retry loop) to
 * Sentry, once per page load for each loop name. Added to diagnose idle memory growth in the
 * Safari web app; the thresholds are chosen far above normal use, not measured.
 *
 * Reports carry counts, field names and the call stack only — never attachment ids or content.
 */

const WINDOW_MS = 60_000;
const SESSION_KEY_PATH = '/api/auth/v4/sessions/local/key';

const timestamps = new Map<string, number[]>();
const reported = new Set<string>();

interface TrackRepeatOptions {
    /** Loop name used for the Sentry message and tag; one report per name per page load. */
    name: string;
    /** What is counted, e.g. one attachment. Never sent to Sentry. Defaults to `name`. */
    key?: string;
    /** Report when more than this many occurrences fall within one minute. */
    threshold: number;
    /** Sentry tags, for filtering (keep values low-cardinality). */
    tags?: Record<string, string>;
    /** Extra details, only computed when a report is sent. */
    getDetails?: () => Record<string, unknown>;
}

/** Whether the page runs installed (Safari "Add to Dock", iOS home screen) or inside a native app. */
const getRuntimeMode = (): string => {
    const win = window as any;
    if (win.webkit?.messageHandlers?.lumoApp !== undefined) {
        return 'ios-app';
    }
    if (win.Android !== undefined) {
        return 'android-app';
    }
    if ((navigator as any).standalone === true) {
        return 'ios-home-screen';
    }
    if (window.matchMedia?.('(display-mode: standalone)').matches) {
        return 'standalone';
    }
    return 'browser';
};

/** Whether the session key request returned 401 earlier in this page load ('unknown' if the browser doesn't expose status). */
const getSessionKey401 = (): string => {
    const entries = (performance.getEntriesByType?.('resource') ?? []) as (PerformanceEntry & {
        responseStatus?: number;
    })[];
    const sessionKeyEntries = entries.filter((entry) => {
        return entry.name.includes(SESSION_KEY_PATH);
    });
    if (sessionKeyEntries.length === 0) {
        return 'no-request';
    }
    if (
        sessionKeyEntries.every((entry) => {
            return entry.responseStatus === undefined;
        })
    ) {
        return 'unknown';
    }
    return sessionKeyEntries.some((entry) => {
        return entry.responseStatus === 401;
    })
        ? 'yes'
        : 'no';
};

const getStack = (): string | undefined => {
    return new Error().stack?.slice(0, 3000);
};

/**
 * Count one occurrence. When more than `threshold` happened within the last minute, send one
 * Sentry message for `name` (and stop counting it for the rest of the page load).
 */
export function trackRepeat({ name, key = name, threshold, tags = {}, getDetails }: TrackRepeatOptions): void {
    if (reported.has(name)) {
        return;
    }
    const now = Date.now();
    const recent = (timestamps.get(key) ?? []).filter((time) => {
        return now - time < WINDOW_MS;
    });
    recent.push(now);
    timestamps.set(key, recent);
    if (recent.length <= threshold) {
        return;
    }

    reported.add(name);
    timestamps.delete(key);
    const runtimeMode = getRuntimeMode();
    try {
        captureMessage(`Lumo loop detected: ${name}`, {
            level: 'warning',
            tags: { lumoLoop: name, lumoRuntimeMode: runtimeMode, ...tags },
            extra: {
                occurrencesLastMinute: recent.length,
                threshold,
                secondsSinceLoad: Math.round(performance.now() / 1000),
                visibilityState: document.visibilityState,
                hasFocus: document.hasFocus(),
                sessionKey401: getSessionKey401(),
                stack: getStack(),
                ...getDetails?.(),
            },
        });
    } catch {
        // Diagnostics must never break the app.
    }
}

/** Test helper: forget all counts and reports. */
export function resetLoopDetector(): void {
    timestamps.clear();
    reported.clear();
}
