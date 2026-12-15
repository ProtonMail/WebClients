import type { BrowserWindow } from 'electron';

import type { SSHKeyItem } from '@proton/pass/types/data/items';
import type { AppState } from '@proton/pass/types/worker/state';
import { AppStatus } from '@proton/pass/types/worker/state';

const handlers = vi.hoisted(() => new Map<string, (event: unknown, ...args: any[]) => Promise<any>>());
const agent = vi.hoisted(() => ({ isUnlocked: undefined as unknown as (...args: any[]) => Promise<boolean> }));

vi.mock('electron', () => ({ ipcMain: { handle: (channel: string, fn: any) => handlers.set(channel, fn) } }));
vi.mock('../store', () => ({ store: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../utils/logger', () => {
    const noop = () => {};
    return { default: { log: noop, debug: noop, info: noop, warn: noop, error: noop } };
});
vi.mock('proton-pass-desktop-native', () => ({
    ssh_agent_napi: {
        startAgent: vi.fn((cb) => (agent.isUnlocked = cb)),
        setKeys: vi.fn(),
        removeAllKeys: vi.fn(),
    },
}));

const WEBPACK_ENTRY = 'file:///app/index.html';
const fromApp = { senderFrame: { url: WEBPACK_ENTRY } };
const call = (channel: string, ...args: any[]) => handlers.get(channel)!(fromApp, ...args);

const setStatus = (status: AppStatus) =>
    call('client:setAppState', { status, booted: status === AppStatus.READY, authorized: true } satisfies AppState);

const unlock = async () => {
    await setStatus(AppStatus.READY);
    await call('sshAgent:setSshKeyItems', [] satisfies SSHKeyItem[]);
};

describe('SSH agent lock check', () => {
    const window = { show: vi.fn(), isFocused: vi.fn(), isMinimized: vi.fn(), webContents: { send: vi.fn() } };
    let lockTimeRanOut: boolean;
    let rendererHangs: boolean;

    /** Renderer side, a separate process: answers later, locks if its lock time ran out, then replies */
    window.webContents.send.mockImplementation(async (channel: string, requestId: string) => {
        if (channel !== 'client:checkAutoLock' || rendererHangs) return;
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (lockTimeRanOut) {
            await setStatus(AppStatus.PASSWORD_LOCKED);
            await call('sshAgent:clear');
        }
        await call('client:autoLockChecked', requestId);
    });

    beforeEach(async () => {
        vi.resetModules();
        handlers.clear();
        window.show.mockClear();
        lockTimeRanOut = false;
        rendererHangs = false;
        (globalThis as any).MAIN_WINDOW_WEBPACK_ENTRY = WEBPACK_ENTRY;

        const client = await import('./client');
        const sshAgent = await import('./ssh-agent');
        client.setupIpcHandlers();
        sshAgent.setupIpcHandlers(() => window as unknown as BrowserWindow);

        await call('sshAgent:start');
        await unlock();
    });

    test('uses the key right away while the lock time has not run out', async () => {
        await expect(agent.isUnlocked(null, 'public-key')).resolves.toBe(true);
        expect(window.show).not.toHaveBeenCalled();
    });

    test('asks to unlock when the lock time ran out while the window was minimized', async () => {
        lockTimeRanOut = true;
        let answer: boolean | undefined;
        const request = agent.isUnlocked(null, 'public-key').then((result) => (answer = result));

        await vi.waitFor(() => expect(window.show).toHaveBeenCalled());
        expect(answer).toBeUndefined();

        await unlock();
        await request;
        expect(answer).toBe(true);
    });

    test('falls back to the app status when the app does not answer within 5 seconds', async () => {
        vi.useFakeTimers();
        rendererHangs = true;
        const request = agent.isUnlocked(null, 'public-key');

        await vi.advanceTimersByTimeAsync(5_000);
        await expect(request).resolves.toBe(true);
        vi.useRealTimers();
    });
});
