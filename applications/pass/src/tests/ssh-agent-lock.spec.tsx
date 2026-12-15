import { screen, waitFor } from '@testing-library/react';
import 'fake-indexeddb/auto';

import { LockMode } from '@proton/pass/lib/auth/lock/types';
import { UNLOCK_PROMPT, itemList, unlockWithPassword } from '@proton/pass/utils/tests/actions';
import { createTestBackend, getSessionResumeHandlers } from '@proton/pass/utils/tests/backend';
import { createTestCache, hydrateTestPassCrypto } from '@proton/pass/utils/tests/fixtures/cache';
import { releaseCryptoProxy, setupCryptoProxyForTesting } from '@proton/pass/utils/tests/fixtures/crypto';
import {
    TEST_OFFLINE_PASSWORD,
    createTestOfflineComponents,
    createTestPersistedSession,
    createTestSession,
} from '@proton/pass/utils/tests/fixtures/session';

import { FAKE_TIMERS, renderApp, unmountApp } from './render.app';

vi.setConfig({ testTimeout: 90_000 });

const LOCK_TTL = 60;

describe('Desktop SSH agent lock check', () => {
    const backend = createTestBackend();

    beforeAll(() => setupCryptoProxyForTesting());
    afterAll(releaseCryptoProxy);

    beforeEach(() => vi.useFakeTimers({ toFake: FAKE_TIMERS, shouldAdvanceTime: true }));

    afterEach(() => {
        unmountApp();
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    const openUnlockedApp = async () => {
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
                lockTTL: LOCK_TTL,
            })
        );

        backend.use(...getSessionResumeHandlers(persisted));
        const app = await renderApp({ persisted, cache, desktop: true });

        await screen.findByText(UNLOCK_PROMPT, undefined, { timeout: 30_000 });
        await unlockWithPassword(TEST_OFFLINE_PASSWORD);
        await waitFor(() => expect(itemList().getByText('Bank')).toBeInTheDocument(), { timeout: 30_000 });

        return app;
    };

    const minimize = async () => {
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        vi.spyOn(document, 'hasFocus').mockReturnValue(false);
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.advanceTimersByTimeAsync(100);
    };

    const waitWhileMinimized = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1_000);

    test('locks the app when the lock time ran out while the window was minimized', async () => {
        const { checkAutoLock } = await openUnlockedApp();
        await minimize();
        waitWhileMinimized(LOCK_TTL + 1);

        await checkAutoLock();

        await screen.findByText(UNLOCK_PROMPT);
        expect(screen.queryByText('Bank')).not.toBeInTheDocument();
    });

    test('keeps the app unlocked within the lock time', async () => {
        const { checkAutoLock } = await openUnlockedApp();
        await minimize();
        waitWhileMinimized(LOCK_TTL / 2);

        await checkAutoLock();

        expect(itemList().getByText('Bank')).toBeInTheDocument();
        expect(screen.queryByText(UNLOCK_PROMPT)).not.toBeInTheDocument();
    });
});
