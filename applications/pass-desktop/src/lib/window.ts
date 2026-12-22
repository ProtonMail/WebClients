import type { BrowserWindow } from 'electron';
import debounce from 'lodash/debounce';

import type { MaybeNull } from '@proton/pass/types/utils';

import { setupIpcHandler } from './ipc';

declare module './ipc' {
    interface IPCChannels {
        'window:show': IPCChannel<[void], void>;
        'window:hide': IPCChannel<[void], void>;
        'window:activity': IPCChannel<[void], void>;
    }
}

export const setupIpcHandlers = (getWindow: () => MaybeNull<BrowserWindow>) => {
    setupIpcHandler('window:show', () => getWindow()?.show());
};

export const onHideWindow = (getWindow: () => MaybeNull<BrowserWindow>) => {
    getWindow()?.webContents.send('window:hide');
};

/** Moving or resizing the window is user activity the page never sees */
export const forwardWindowActivity = (window: BrowserWindow) => {
    const onActivity = debounce(() => window.webContents.send('window:activity'), 250);
    window.on('move', onActivity);
    window.on('resize', onActivity);
};
