import { fireEvent, screen, waitFor } from '@testing-library/react';
import 'fake-indexeddb/auto';

import { LockMode } from '@proton/pass/lib/auth/lock/types';
import { itemList, unlockWithPassword } from '@proton/pass/utils/tests/actions';
import { createTestBackend, getSessionResumeHandlers } from '@proton/pass/utils/tests/backend';
import { createTestCache, hydrateTestPassCrypto } from '@proton/pass/utils/tests/fixtures/cache';
import { releaseCryptoProxy, setupCryptoProxyForTesting } from '@proton/pass/utils/tests/fixtures/crypto';
import {
    TEST_OFFLINE_PASSWORD,
    createTestOfflineComponents,
    createTestPersistedSession,
    createTestSession,
} from '@proton/pass/utils/tests/fixtures/session';

import { renderApp, unmountApp } from './render.app';

vi.setConfig({ testTimeout: 90_000 });

/** Everything but `nextTick`, `setImmediate` and `queueMicrotask`, which Node's streams and MSW rely on */
const FAKE_TIMERS: NonNullable<NonNullable<Parameters<typeof vi.useFakeTimers>[0]>['toFake']> = [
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

const LOCK_TTL = 60;
const UNLOCK_PROMPT = /Unlock .* with your .* password/;
/** Shorter than the 10 seconds lock tick: a lock in this window comes from the event under test */
const BEFORE_NEXT_TICK = { timeout: 2_000 };

describe('Auto-lock', () => {
    const backend = createTestBackend();

    beforeAll(() => setupCryptoProxyForTesting());
    afterAll(releaseCryptoProxy);

    beforeEach(() => {
        vi.useFakeTimers({ toFake: FAKE_TIMERS, shouldAdvanceTime: true });
        vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    });

    afterEach(() => {
        unmountApp();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    /** The app boots on the password lock screen: the unlock sets the start of the delay */
    const renderUnlocked = async ({ lockTTL = LOCK_TTL, ...options }: { desktop?: boolean; lockTTL?: number } = {}) => {
        const cryptoUser = await hydrateTestPassCrypto();
        const offline = await createTestOfflineComponents();
        const cache = await createTestCache({
            cryptoUser,
            offlineKD: offline.offlineKD,
            logins: [{ name: 'Bank', password: 'bank-pass' }],
        });
        const persisted = await createTestPersistedSession(
            createTestSession({
                ...offline,
                keyPassword: cryptoUser.keyPassword,
                LocalID: 0,
                lockMode: LockMode.PASSWORD,
                lockTTL,
            })
        );

        backend.use(...getSessionResumeHandlers(persisted));
        const app = await renderApp({ persisted, cache, ...options });

        await screen.findByText(UNLOCK_PROMPT, undefined, { timeout: 30_000 });
        await unlockWithPassword(TEST_OFFLINE_PASSWORD);
        await waitFor(() => expect(itemList().getByText('Bank')).toBeInTheDocument(), { timeout: 30_000 });

        return app;
    };

    const idle = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1_000);
    /** Moves the clock without running timers, like a system that suspended them */
    const suspend = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1_000);
    const type = () => fireEvent.keyDown(window, { key: 'a' });

    const expectUnlocked = () => {
        expect(screen.queryByText(UNLOCK_PROMPT)).not.toBeInTheDocument();
        expect(itemList().getByText('Bank')).toBeInTheDocument();
    };

    const findLockScreen = (options?: { timeout: number }) => screen.findByText(UNLOCK_PROMPT, undefined, options);

    test('locks one delay after the unlock while idle in the focused window', async () => {
        await renderUnlocked();

        await idle(LOCK_TTL - 15);
        expectUnlocked();

        await idle(30);
        await findLockScreen();
    });

    test('an input pushes the lock back by one delay', async () => {
        await renderUnlocked();

        await idle(LOCK_TTL - 20);
        type();

        await idle(LOCK_TTL - 20);
        expectUnlocked();

        await idle(30);
        await findLockScreen();
    });

    test('a pointer over an unfocused window pushes the lock back', async () => {
        await renderUnlocked();
        vi.mocked(document.hasFocus).mockReturnValue(false);

        await idle(LOCK_TTL - 20);
        fireEvent.pointerMove(window);

        await idle(LOCK_TTL - 20);
        expectUnlocked();

        await idle(30);
        await findLockScreen();
    });

    test('an input after the delay locks instead of pushing the lock back', async () => {
        await renderUnlocked();
        suspend(LOCK_TTL + 10);

        type();

        await findLockScreen(BEFORE_NEXT_TICK);
    });

    test('coming back to the window after the delay locks', async () => {
        await renderUnlocked();
        suspend(LOCK_TTL + 10);

        window.dispatchEvent(new Event('focus'));

        await findLockScreen(BEFORE_NEXT_TICK);
    });

    test('a shorter delay does not lock an active user', async () => {
        const { setLockTTL } = await renderUnlocked({ lockTTL: 3_600 });
        type();

        await idle(60);
        setLockTTL(LOCK_TTL);

        for (let elapsed = 0; elapsed < LOCK_TTL + 30; elapsed += 5) {
            await idle(5);
            type();
        }

        expectUnlocked();
    });

    test('a new delay locks one new delay after the change while idle', async () => {
        const { setLockTTL } = await renderUnlocked({ lockTTL: 3_600 });

        await idle(60);
        setLockTTL(LOCK_TTL);

        await idle(LOCK_TTL - 15);
        expectUnlocked();

        await idle(30);
        await findLockScreen();
    });

    test('locking the screen locks the desktop app right away', async () => {
        const { systemLock } = await renderUnlocked({ desktop: true });

        systemLock();

        await findLockScreen(BEFORE_NEXT_TICK);
    });

    test('moving the desktop window pushes the lock back', async () => {
        const { windowActivity } = await renderUnlocked({ desktop: true });

        await idle(LOCK_TTL - 20);
        windowActivity();

        await idle(LOCK_TTL - 20);
        expectUnlocked();

        await idle(30);
        await findLockScreen();
    });

    test('a system wake after the delay locks the desktop app', async () => {
        const { systemWake } = await renderUnlocked({ desktop: true });
        suspend(LOCK_TTL + 10);

        systemWake();

        await findLockScreen(BEFORE_NEXT_TICK);
    });
});
