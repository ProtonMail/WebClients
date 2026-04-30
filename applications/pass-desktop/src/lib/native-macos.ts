import { shell } from 'electron';

import { native_macos as nativeMacOS } from '../../native';
import { isMAS } from '../utils/platform';
import { setupIpcHandler } from './ipc';

declare module 'proton-pass-desktop/lib/ipc' {
    interface IPCChannels {
        'native-macos:canEnableAutofillInApp': IPCChannel<[], boolean>;
        'native-macos:enableAutofill': IPCChannel<[], void>;
        'native-macos:indexLogins': IPCChannel<[string], void>;
        'native-macos:isAutofillEnabled': IPCChannel<[], boolean>;
        'native-macos:isMAS': IPCChannel<[], boolean>;
        'native-macos:isAutofillSupported': IPCChannel<[], boolean>;
        'native-macos:openSystemSettings': IPCChannel<[], void>;
    }
}

export const setupIpcHandlers = () => {
    setupIpcHandler('native-macos:canEnableAutofillInApp', () => {
        if (process.env.MAS_CAN_ENABLE_AUTOFILL_IN_APP === 'false') return false;
        return nativeMacOS.canEnableAutofillInApp();
    });
    setupIpcHandler('native-macos:enableAutofill', () => nativeMacOS.enableAutofill());
    setupIpcHandler('native-macos:indexLogins', (loginsJson) => nativeMacOS.indexLogins(loginsJson));
    setupIpcHandler('native-macos:isAutofillEnabled', () => nativeMacOS.isAutofillEnabled());
    setupIpcHandler('native-macos:isMAS', () => isMAS());
    setupIpcHandler('native-macos:isAutofillSupported', () => {
        if (process.env.MAS_AUTOFILL_SUPPORTED === 'false') return false;
        return nativeMacOS.isAutofillSupported();
    });
    setupIpcHandler('native-macos:openSystemSettings', () =>
        shell.openExternal('x-apple.systempreferences:com.apple.Passwords-Settings.extension')
    );
};
