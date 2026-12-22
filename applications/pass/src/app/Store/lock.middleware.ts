import type { Action } from '@reduxjs/toolkit';
import { createListenerMiddleware } from '@reduxjs/toolkit';

import type { AuthService } from '@proton/pass/lib/auth/service';
import { bootSuccess, offlineResume, stateDestroy } from '@proton/pass/store/actions/creators/client';
import { selectRequestInFlight } from '@proton/pass/store/request/selectors';
import { selectLockMode, selectLockTTL } from '@proton/pass/store/selectors/settings';
import type { State } from '@proton/pass/store/types';
import type { Maybe } from '@proton/pass/types/utils';
import { epochToMs, getEpoch } from '@proton/pass/utils/time/epoch';
import noop from '@proton/utils/noop';

const lockListener = createListenerMiddleware<State>();

export const lockMiddleware = lockListener.middleware;

const ACTIVITY_EVENTS = ['keydown', 'pointerdown', 'pointermove', 'wheel'] as const;
const LOCK_TICK_MS = 10_000;

/** Seconds between two lock extensions while the user is active */
const getKeepAliveInterval = (ttl: number) => ttl / 4;

/** The lock deadline is the last input the window received plus the lock TTL.
 * On desktop, moving or resizing the window counts as an input.
 * Inputs extend the lock through a throttled `checkLock` with a trailing call,
 * so the server-side deadline of a session lock always comes after the local one.
 * The tick and the return events (focus, visibility, system wake) lock once the
 * deadline has passed, without any API call. */
const watchActivity = (auth: AuthService, getState: () => State) => {
    let lastActivity = getEpoch();
    let lastKeepAlive = 0;
    let trailing: Maybe<ReturnType<typeof setTimeout>>;

    const offlineResuming = () => selectRequestInFlight(offlineResume.requestID())(getState());

    const keepAlive = () => {
        trailing = undefined;
        if (offlineResuming()) return;
        lastKeepAlive = getEpoch();
        auth.checkLock(lastActivity).catch(noop);
    };

    const onActivity = () => {
        const ttl = selectLockTTL(getState());
        if (!ttl) return;

        lastActivity = getEpoch();
        if (trailing) return;

        const wait = lastKeepAlive + getKeepAliveInterval(ttl) - lastActivity;
        if (wait <= 0) keepAlive();
        else trailing = setTimeout(keepAlive, epochToMs(wait));
    };

    const checkAutoLock = () => {
        if (!offlineResuming()) auth.checkAutoLock().catch(noop);
    };

    /** Like the Lock button: the screen lock or the system sleep lock right away */
    const lock = () => auth.lock(selectLockMode(getState()), { broadcast: true, soft: false }).catch(noop);

    const tick = setInterval(checkAutoLock, LOCK_TICK_MS);
    const systemWakeUnsub = DESKTOP_BUILD ? window.ctxBridge?.onSystemWake(checkAutoLock) : undefined;
    const systemLockUnsub = DESKTOP_BUILD ? window.ctxBridge?.onSystemLock(lock) : undefined;
    const windowActivityUnsub = DESKTOP_BUILD ? window.ctxBridge?.onWindowActivity(onActivity) : undefined;
    ACTIVITY_EVENTS.forEach((type) => window.addEventListener(type, onActivity, { capture: true, passive: true }));
    window.addEventListener('focus', checkAutoLock);
    document.addEventListener('visibilitychange', checkAutoLock);

    /** The boot counts as activity: extends the lock and syncs it to the store */
    keepAlive();

    return () => {
        clearInterval(tick);
        clearTimeout(trailing);
        systemWakeUnsub?.();
        systemLockUnsub?.();
        windowActivityUnsub?.();
        ACTIVITY_EVENTS.forEach((type) => window.removeEventListener(type, onActivity, { capture: true }));
        window.removeEventListener('focus', checkAutoLock);
        document.removeEventListener('visibilitychange', checkAutoLock);
    };
};

const lockTTLChangedOrStateDestroyed = (action: Action, state: State, previous: State) =>
    stateDestroy.match(action) || selectLockTTL(state) !== selectLockTTL(previous);

/** Auto-lock runs from boot until the state is destroyed (lock, logout).
 * A new lock delay restarts it, like a boot. The auth service lives
 * in React land: the provider registers it. */
export const registerLockListeners = (auth: AuthService) =>
    lockListener.startListening({
        actionCreator: bootSuccess,
        effect: async (_, { cancelActiveListeners, getState, take }) => {
            cancelActiveListeners();
            let stop = watchActivity(auth, getState);

            try {
                while (true) {
                    const [action] = await take(lockTTLChangedOrStateDestroyed);
                    if (stateDestroy.match(action)) return;
                    stop();
                    stop = watchActivity(auth, getState);
                }
            } finally {
                stop();
            }
        },
    });
