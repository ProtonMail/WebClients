import type { QRCodePayload } from '@proton/account/signInWithAnotherDevice/qrCodePayload';
import { getDeepLinkHref, getSavedForkDestination } from '@proton/shared/lib/authentication/fork/forkDestination';
import { type APP_NAMES, HOUR, MINUTE } from '@proton/shared/lib/constants';
import { getItem, removeItem, setItem } from '@proton/shared/lib/helpers/sessionStorage';

import { type ForkDelivery, type ProduceForkData, SSOType, getWebForkDelivery } from '../actions/forkInterface';
import type { AuthInterruption } from '../authSession';

const FORK_STATE_KEY = 'fork-state';

/**
 * How long a saved fork resumes its sign-in. A desktop sign-in's code and an OAuth sign-in's flow live 10 minutes in
 * the API; a web fork has nothing in the API until the push, so it gets long enough for an upgrade or a partner's
 * sign-in.
 */
const getForkStateLifetime = (fork: ProduceForkData | null) =>
    fork?.type === SSOType.Proton && fork.payload.delivery.type !== 'device' ? HOUR : 10 * MINUTE;

/**
 * Keeps the fork across page loads, such as a reload, a partner's sign-in or an upgrade, until it's used up, cancelled
 * or expired. Saving it again gives it its full lifetime again.
 */
// A desktop fork's key for the device's payload is stored unencrypted, possibly on disk. Accepted after a security
// review: it's useless without the payload, which the server drops once pulled or after the same 10 minutes.
export const saveForkState = (fork: ProduceForkData, interruptions?: SavedInterruptions) => {
    setItem(FORK_STATE_KEY, JSON.stringify({ fork, interruptions, savedAt: Date.now() }));
};

/** What a session already went through for the saved fork, such as the reauth and the consent before an upgrade. */
export interface SavedInterruptions {
    UID: string;
    interruptions: AuthInterruption[];
}

/** Whether the session may skip an interruption after the upgrade, having gone through it before. */
const restoredAfterUpgrade: Record<AuthInterruption, boolean> = {
    reauth: true,
    'desktop-fork-consent': true,
    'fork-redirect-consent': false,
    'oauth-consent': false,
};

const getIsRestoredInterruption = (value: unknown): value is AuthInterruption =>
    Object.entries(restoredAfterUpgrade).some(([name, restored]) => restored && name === value);

/** How long the upgrade's reauth and consent can be skipped, whatever the fork's lifetime. */
const SAVED_INTERRUPTIONS_LIFETIME = 10 * MINUTE;

const getSavedInterruptions = (saved: unknown, age: number): SavedInterruptions | undefined => {
    if (
        age > SAVED_INTERRUPTIONS_LIFETIME ||
        typeof saved !== 'object' ||
        saved === null ||
        !('UID' in saved) ||
        typeof saved.UID !== 'string' ||
        !('interruptions' in saved) ||
        !Array.isArray(saved.interruptions)
    ) {
        return;
    }
    return { UID: saved.UID, interruptions: saved.interruptions.filter(getIsRestoredInterruption) };
};

export const clearForkState = () => {
    removeItem(FORK_STATE_KEY);
};

/** The saved destination's href: JSON keeps a URL as its href, inside `url`. */
const getSavedDestinationHref = (saved: unknown) => {
    if (typeof saved === 'object' && saved !== null && 'url' in saved && typeof saved.url === 'string') {
        return saved.url;
    }
};

/** A saved Proton fork's delivery as session storage may hold it */
type SavedForkDelivery = { type?: unknown; destination?: unknown; qrCodePayload?: QRCodePayload; openUrl?: unknown };

/**
 * The saved fork's delivery, validated again since session storage may hold one changed since it was saved. A URL
 * does not survive JSON, it serializes to its href, so it's parsed back.
 */
const getSavedForkDelivery = (saved: SavedForkDelivery, app: APP_NAMES): ForkDelivery => {
    if (saved.type === 'device' && saved.qrCodePayload) {
        return {
            type: 'device',
            qrCodePayload: saved.qrCodePayload,
            openUrl: getDeepLinkHref(app, saved.openUrl),
        };
    }
    return getWebForkDelivery(app, getSavedForkDestination(getSavedDestinationHref(saved.destination), app));
};

const getSavedForkState = (forkState: ProduceForkData | undefined): ProduceForkData | null => {
    if (typeof forkState !== 'object' || forkState === null || !('type' in forkState)) {
        return null;
    }
    if (forkState.type === SSOType.Proton) {
        const { forkParameters, delivery } = forkState.payload ?? {};
        // The type says these are always there, but the value comes from session storage, so treat a missing one,
        // such as in a fork saved before deliveries, as nothing saved rather than handing consumers a half-built fork.
        if (!forkParameters || !delivery) {
            return null;
        }
        return {
            ...forkState,
            payload: {
                ...forkState.payload,
                delivery: getSavedForkDelivery(delivery as SavedForkDelivery, forkParameters.app),
            },
        };
    }
    return forkState;
};

export interface SavedFork {
    fork: ProduceForkData;
    interruptions: SavedInterruptions | undefined;
}

/**
 * The saved fork, with what its session went through. The interruptions are only for the page load right after they
 * were saved: they're removed from the save, so a later load asks for them again. The fork keeps its lifetime.
 *
 * Any page load of the tab within that lifetime resumes the fork, also one the user didn't open for it, such as `/`
 * typed after leaving a sign-in. Accepted after a security review: it does what opening the fork URL again would do,
 * its consents show again, as nothing is skipped without saved interruptions.
 */
export const takeSavedFork = (): SavedFork | null => {
    try {
        const saved: { fork?: ProduceForkData; interruptions?: unknown; savedAt?: unknown } = JSON.parse(
            getItem(FORK_STATE_KEY) || ''
        );
        const fork = getSavedForkState(saved.fork);
        const age = typeof saved.savedAt === 'number' ? Date.now() - saved.savedAt : undefined;
        if (age === undefined || age > getForkStateLifetime(fork)) {
            clearForkState();
            return null;
        }
        if (!fork) {
            return null;
        }
        if (saved.interruptions !== undefined) {
            setItem(FORK_STATE_KEY, JSON.stringify({ fork: saved.fork, savedAt: saved.savedAt }));
        }
        return { fork, interruptions: getSavedInterruptions(saved.interruptions, age) };
    } catch {}
    return null;
};
