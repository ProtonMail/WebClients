import { native_macos as nativeMacOS } from '../../native';
import { setupIpcHandler } from './ipc';

declare module 'proton-pass-desktop/lib/ipc' {
    interface IPCChannels {
        'native-macos:indexLogins': IPCChannel<[], void>;
    }
}

export const setupIpcHandlers = () => {
    setupIpcHandler('native-macos:indexLogins', () => nativeMacOS.indexLogins());
};
