import { type BrowserWindow, powerMonitor } from 'electron';
import debounce from 'lodash/debounce';

import type { MaybeNull } from '@proton/pass/types/utils';

declare module './ipc' {
    interface IPCChannels {
        'system:wake': IPCChannel<[void], void>;
        'system:lock': IPCChannel<[void], void>;
    }
}

const LOCKED_POLL_MS = 10_000;

/** Linux emits no `lock-screen`: the idle state reports a locked screen
 * on the desktops that expose it. The threshold does not matter for it. */
const watchLinuxScreenLock = (onLock: () => void) => {
    let locked = false;

    setInterval(() => {
        const wasLocked = locked;
        locked = powerMonitor.getSystemIdleState(60) === 'locked';
        if (locked && !wasLocked) onLock();
    }, LOCKED_POLL_MS);
};

export const system = (getWindow: () => MaybeNull<BrowserWindow>) => {
    const onWake = debounce(() => getWindow()?.webContents.send('system:wake'), 250);
    powerMonitor.on('resume', onWake);
    powerMonitor.on('unlock-screen', onWake);

    const onLock = () => getWindow()?.webContents.send('system:lock');
    powerMonitor.on('lock-screen', onLock);
    powerMonitor.on('suspend', onLock);
    if (process.platform === 'linux') watchLinuxScreenLock(onLock);
};
