import { type BrowserWindow, shell } from 'electron';

import type { MaybeNull } from '@proton/pass/types';

import { native_macos as nativeMacOS } from '../../native';
import logger from '../utils/logger';
import { isMAS } from '../utils/platform';
import { setupIpcHandler } from './ipc';

declare module 'proton-pass-desktop/lib/ipc' {
    interface IPCChannels {
        'native-macos:canEnableAutofillInApp': IPCChannel<[], boolean>;
        'native-macos:deliverCredentials': IPCChannel<[string, string], void>;
        'native-macos:deliverItemIcon': IPCChannel<[string, string | null], void>;
        'native-macos:deliverItems': IPCChannel<[string, string], void>;
        'native-macos:enableAutofill': IPCChannel<[], void>;
        'native-macos:indexLogins': IPCChannel<[string], void>;
        'native-macos:isAutofillEnabled': IPCChannel<[], boolean>;
        'native-macos:isMAS': IPCChannel<[], boolean>;
        'native-macos:isAutofillSupported': IPCChannel<[], boolean>;
        'native-macos:notifyHostUnlocked': IPCChannel<[boolean], void>;
        'native-macos:openSystemSettings': IPCChannel<[], void>;
        'native-macos:requestCredentials': IPCChannel<[string, string, string], void>;
        'native-macos:requestItemIcon': IPCChannel<[string, string, string], void>;
        'native-macos:requestItems': IPCChannel<[string], void>;
    }
}

export const setupIpcHandlers = (getWindow: () => MaybeNull<BrowserWindow>) => {
    setupIpcHandler('native-macos:canEnableAutofillInApp', () => {
        if (process.env.MAS_CAN_ENABLE_AUTOFILL_IN_APP === 'false') return false;
        return nativeMacOS.canEnableAutofillInApp();
    });
    setupIpcHandler('native-macos:enableAutofill', () => nativeMacOS.enableAutofill());
    setupIpcHandler('native-macos:indexLogins', (loginsJson) => nativeMacOS.indexLogins(loginsJson));
    setupIpcHandler('native-macos:isAutofillEnabled', () => nativeMacOS.isAutofillEnabled());
    setupIpcHandler('native-macos:isMAS', () => isMAS());
    setupIpcHandler('native-macos:notifyHostUnlocked', (isUnlocked) => nativeMacOS.notifyHostUnlocked(isUnlocked));
    setupIpcHandler('native-macos:isAutofillSupported', () => {
        if (process.env.MAS_AUTOFILL_SUPPORTED === 'false') return false;
        return nativeMacOS.isAutofillSupported();
    });
    setupIpcHandler('native-macos:openSystemSettings', () =>
        shell.openExternal('x-apple.systempreferences:com.apple.Passwords-Settings.extension')
    );

    setupIpcHandler('native-macos:deliverItems', (requestId, itemsJson) =>
        nativeMacOS.deliverItems(requestId, itemsJson)
    );

    setupIpcHandler('native-macos:deliverCredentials', (requestId, credentialsJson) =>
        nativeMacOS.deliverCredentials(requestId, credentialsJson)
    );

    setupIpcHandler('native-macos:deliverItemIcon', (_, requestId, iconDataURL) =>
        nativeMacOS.deliverItemIcon(requestId, iconDataURL)
    );

    // The AutoFill extension requests items from the XPC service, which forwards
    // the request here. Hand it off to the renderer (which holds the vault state)
    // and let the renderer call back through `native-macos:deliverItems` with the
    // full set of logins. The extension does its own matching.
    nativeMacOS.onItemsRequested((err, requestId) => {
        if (err) {
            logger.error('[native-macos] onItemsRequested failed', err);
            nativeMacOS.deliverItems(requestId, '[]');
            return;
        }

        const window = getWindow();
        if (!window) {
            logger.warn('[native-macos] no window available — returning empty items');
            nativeMacOS.deliverItems(requestId, '[]');
            return;
        }

        window.webContents.send('native-macos:requestItems', requestId);
    });

    // Same flow as items, but for the secret material of a single login that
    // the user just picked from the AutoFill list.
    nativeMacOS.onCredentialsRequested((err, req) => {
        if (err) {
            logger.error('[native-macos] onCredentialsRequested failed', err);
            return;
        }

        const window = getWindow();
        if (!window) {
            logger.warn('[native-macos] no window available — returning empty credentials');
            nativeMacOS.deliverCredentials(req.requestId, '');
            return;
        }

        window.webContents.send('native-macos:requestCredentials', req.requestId, req.shareId, req.itemId);
    });

    // The AutoFill extension requests a favicon for a single login item. Forward
    // to the renderer which has vault access and can fetch the image. The renderer
    // replies via `native-macos:deliverItemIcon`.
    nativeMacOS.onItemIconRequested((err, req) => {
        if (err) {
            logger.error('[native-macos] onItemIconRequested failed', err);
            return;
        }

        const window = getWindow();
        if (!window) {
            logger.warn('[native-macos] no window available — skipping icon request');
            return;
        }

        window.webContents.send('native-macos:requestItemIcon', req.requestId, req.shareId, req.itemId);
    });
};
