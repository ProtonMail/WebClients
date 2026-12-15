import type { BrowserWindow } from 'electron';

import { clientBooted } from '@proton/pass/lib/client';
import type { AppState } from '@proton/pass/types/worker/state';
import { AppStatus } from '@proton/pass/types/worker/state';
import { type Awaiter, awaiter } from '@proton/pass/utils/fp/promises';
import { uniqueId } from '@proton/pass/utils/string/unique-id';
import { wait } from '@proton/shared/lib/helpers/promise';

import { setupIpcHandler } from './ipc';

declare module './ipc' {
    interface IPCChannels {
        'client:setAppState': IPCChannel<[AppState], void>;
        'client:checkAutoLock': IPCChannel<[requestId: string], void>;
        'client:autoLockChecked': IPCChannel<[requestId: string], void>;
    }
}

const AUTO_LOCK_CHECK_TIMEOUT = 5_000;

const CLIENT_STATE: { app: AppState } = {
    app: {
        status: AppStatus.IDLE,
        authorized: false,
        booted: false,
    },
};

const pendingAutoLockChecks = new Map<string, Awaiter<void>>();

export const isClientBooted = () => clientBooted(CLIENT_STATE.app.status);

/** The renderer only checks the lock time while its window is visible:
 * a minimized app stays unlocked past it until asked to check. */
export const checkAutoLock = async (window: BrowserWindow) => {
    const requestId = uniqueId();
    const checked = awaiter<void>();

    pendingAutoLockChecks.set(requestId, checked);
    window.webContents.send('client:checkAutoLock', requestId);
    await Promise.race([checked, wait(AUTO_LOCK_CHECK_TIMEOUT)]);
    pendingAutoLockChecks.delete(requestId);
};

export const setupIpcHandlers = () => {
    setupIpcHandler('client:setAppState', (state) => {
        CLIENT_STATE.app = { ...state };
    });

    setupIpcHandler('client:autoLockChecked', (requestId) => pendingAutoLockChecks.get(requestId)?.resolve());
};
