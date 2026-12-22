import { Blob as NodeBlob } from 'buffer';
import { IDBFactory } from 'fake-indexeddb';

import { TEST_API_URL } from '@proton/pass/utils/tests/backend';
import type { createTestCache } from '@proton/pass/utils/tests/fixtures/cache';
import type { TestPersistedSession } from '@proton/pass/utils/tests/fixtures/session';
import { mockAppStyles, mockLayout } from '@proton/pass/utils/tests/layout';
import noop from '@proton/utils/noop';

type RenderAppOptions = {
    persisted: TestPersistedSession;
    cache: Awaited<ReturnType<typeof createTestCache>>;
    /** Runs the app as the desktop build: `DESKTOP_BUILD` and a `window.ctxBridge` */
    desktop?: boolean;
};

/** Everything but `nextTick`, `setImmediate` and `queueMicrotask`, which Node's streams and MSW rely on */
export const FAKE_TIMERS: NonNullable<NonNullable<Parameters<typeof vi.useFakeTimers>[0]>['toFake']> = [
    'setTimeout',
    'clearTimeout',
    'setInterval',
    'clearInterval',
    'Date',
    'performance',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'requestIdleCallback',
    'cancelIdleCallback',
];

/** `DESKTOP_BUILD` is a build-time constant: the test setup makes it a writable global */
const setDesktopBuild = (value: boolean) => ((globalThis as { DESKTOP_BUILD?: boolean }).DESKTOP_BUILD = value);

let unmount: () => void = noop;

/** Unmounts the app of the current test. Call it in `afterEach`: the testing library
 * loaded for the app is not the one of the spec, its automatic cleanup is off. */
export const unmountApp = () => {
    unmount();
    unmount = noop;
    setDesktopBuild(false);
    delete window.ctxBridge;
    vi.resetModules();
};

type SystemEvent = 'onSystemWake' | 'onSystemLock' | 'onWindowActivity';

/** Desktop bridge exposed by the Electron preload script. Methods the tests do not drive
 * resolve to nothing, `on*` subscriptions return their unsubscribe function. */
const createTestBridge = (
    systemListeners: Record<SystemEvent, Set<() => void>>,
    onCheckAutoLock: (check: () => Promise<void>) => void
) =>
    new Proxy({} as NonNullable<Window['ctxBridge']>, {
        get: (_, name: string) => {
            if (name in systemListeners) {
                const listeners = systemListeners[name as SystemEvent];
                return (callback: () => void) => {
                    listeners.add(callback);
                    return () => listeners.delete(callback);
                };
            }

            if (name === 'onCheckAutoLock') {
                return (check: () => Promise<void>) => {
                    onCheckAutoLock(check);
                    return noop;
                };
            }

            if (name === 'sshAgent') return new Proxy({}, { get: () => async () => undefined });
            return name.startsWith('on') ? () => noop : async () => undefined;
        },
    });

/** Mounts the real web app (`App.tsx`) over the test backend, a persisted session in `localStorage`
 * and an encrypted cache in IndexedDB.
 *
 * The app builds its singletons (API, connectivity, stores, crypto) when its modules load: each call
 * loads a fresh copy of them, so tests do not share state. The crypto proxy is set up again for that copy. */
export const renderApp = async ({ persisted, cache, desktop = false }: RenderAppOptions) => {
    const systemListeners: Record<SystemEvent, Set<() => void>> = {
        onSystemWake: new Set(),
        onSystemLock: new Set(),
        onWindowActivity: new Set(),
    };
    const emit = (event: SystemEvent) => systemListeners[event].forEach((listener) => listener());
    let checkAutoLock: () => Promise<void> = async () => {};
    setDesktopBuild(desktop);
    if (desktop) window.ctxBridge = createTestBridge(systemListeners, (check) => (checkAutoLock = check));

    Object.assign(process.env, {
        API_URL: TEST_API_URL,
        APP_NAME: 'proton-pass',
        APP_VERSION: '1.0.0',
        SSO_URL: 'https://account.test',
        RTL_SKIP_AUTO_CLEANUP: 'true',
    });

    /** `fake-indexeddb` clones values with the Node `structuredClone`, which turns a jsdom `Blob`
     * into an empty object: the cache blobs written by the app would be read back empty */
    globalThis.Blob = NodeBlob as typeof Blob;
    globalThis.indexedDB = new IDBFactory();

    mockLayout();
    mockAppStyles();

    localStorage.clear();
    localStorage.setItem('ps-0', persisted.encrypted);
    window.history.pushState({}, '', '/u/0');

    vi.resetModules();
    const { setupCryptoProxyForTesting } = await import('@proton/pass/utils/tests/fixtures/crypto');
    const { loadCryptoWorker } = await import('@proton/shared/lib/helpers/setupCryptoWorker');
    const { writeDBCache } = await import('proton-pass-web/lib/database');
    const { render } = await import('@testing-library/react');

    await setupCryptoProxyForTesting();
    vi.mocked(loadCryptoWorker).mockResolvedValue(undefined);
    await writeDBCache(persisted.session.UserID, cache.encrypted, '1.0.0');

    const { App } = await import('proton-pass-web/app/App');
    unmount = render(<App />).unmount;

    const { store } = await import('proton-pass-web/app/Store/store');
    const { authStore } = await import('@proton/pass/lib/auth/store');
    const { lockCreateSuccess } = await import('@proton/pass/store/actions/creators/auth');
    const { getEpoch } = await import('@proton/pass/utils/time/epoch');

    return {
        /** What a successful lock update from the settings does: the password check needs SRP, which the test backend lacks */
        setLockTTL: (ttl: number) => {
            authStore.setLockTTL(ttl);
            authStore.setLockLastExtendTime(getEpoch());
            store.dispatch(lockCreateSuccess('test-lock-ttl', { mode: authStore.getLockMode(), locked: false, ttl }));
        },
        /** What the Electron main process sends when the system resumes or the screen unlocks */
        systemWake: () => emit('onSystemWake'),
        /** What the Electron main process sends when the screen locks or the system sleeps */
        systemLock: () => emit('onSystemLock'),
        /** What the Electron main process sends when the window moves or resizes */
        windowActivity: () => emit('onWindowActivity'),
        /** What the Electron main process asks before the SSH agent uses a key */
        checkAutoLock: () => checkAutoLock(),
    };
};
