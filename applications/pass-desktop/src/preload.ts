import type { IpcRendererEvent } from 'electron';
import { contextBridge, ipcRenderer } from 'electron';

import { disableMouseNavigation } from '@proton/desktop/disableMouseNavigation';
import type { ContextBridgeApi } from '@proton/pass/types/desktop';
import noop from '@proton/utils/noop';

import { setupAccountBackButton } from './lib/account-back-button';
import type { IPCChannelResult, IPCChannels } from './lib/ipc';

const invoke = <T extends keyof IPCChannels, P extends IPCChannels[T]['args'], R extends IPCChannels[T]['result']>(
    method: T,
    ...args: P
): Promise<R> =>
    ipcRenderer.invoke(method, ...args).then((res: IPCChannelResult<R>) => {
        if (!res.ok) throw new Error(res.error ?? 'Unknown error');
        return res.result;
    });

const handler = <T extends keyof IPCChannels, P extends IPCChannels[T]['args']>(
    method: T,
    callback: (...args: P) => void
): (() => void) => {
    const internalHandler = (_: IpcRendererEvent, ...args: P) => callback(...args);
    ipcRenderer.on(method, internalHandler);
    return () => ipcRenderer.off(method, internalHandler);
};

const contextBridgeApi: ContextBridgeApi = {
    /* window */
    windowShow: () => invoke('window:show'),
    onWindowHide: (callback) => handler('window:hide', callback),
    onWindowActivity: (callback) => handler('window:activity', callback),

    /** client */
    setAppState: (state) => invoke('client:setAppState', state),
    onCheckAutoLock: (check) =>
        handler('client:checkAutoLock', async (requestId) => {
            await check().catch(noop);
            return invoke('client:autoLockChecked', requestId);
        }),

    /* system */
    onSystemWake: (callback) => handler('system:wake', callback),
    onSystemLock: (callback) => handler('system:lock', callback),

    /* clipboard */
    writeToClipboard: (text) => invoke('clipboard:write', text),
    readFromClipboard: () => invoke('clipboard:read'),

    /* theming */
    getTheme: () => invoke('theming:getTheme'),
    setTheme: (theme) => invoke('theming:setTheme', theme),

    /* routing */
    navigate: (href) => invoke('router:navigate', href),

    /* secrets */
    /** Only the macOS keychain scopes a stored item to the requesting app signature.
     * On Windows any same-user process can read the store — and drive Hello — so no
     * key material may live there. */
    biometricsKeyAppBound: process.platform === 'darwin',
    canCheckPresence: () => invoke('biometrics:canCheckPresence'),
    checkPresence: (reason) => invoke('biometrics:checkPresence', reason),
    getSecret: (key, version) => invoke('biometrics:getSecret', key, version),
    setSecret: (key, data) => invoke('biometrics:setSecret', key, data),
    deleteSecret: (key) => invoke('biometrics:deleteSecret', key),

    /* session storage */
    flushStorageData: () => invoke('storage:flush'),

    /* install info */
    getInstallInfo: () => invoke('installInfo:getInfo'),
    setInstallSourceReported: () => invoke('installInfo:setInstallSourceReported'),

    /* autotype fields */
    autotype: (props) => invoke('autotype:execute', props),

    /* context menus */
    openContextMenu: (items) => invoke('contextMenu:open', items),

    /* update system */
    getUpdateStore: () => invoke('update:getUpdateStore'),
    setUpdateStore: (update) => invoke('update:setUpdateStore', update),
    checkForUpdates: () => invoke('update:checkNow'),
    restartToUpdate: () => invoke('update:restartToUpdate'),
    onUpdateStoreChange: (callback) => handler('update:onUpdateStoreChange', callback),

    /* native messaging */
    onNmRequest: (callback) => handler('nm:request', callback),
    nmResponse: (props) => invoke('nm:response', props),
    getNmInstallReport: () => invoke('nm:getInstallReport'),

    /* ssh agent */
    sshAgent: {
        clear: () => invoke('sshAgent:clear'),
        destroy: () => invoke('sshAgent:destroy'),
        getEnabled: () => invoke('sshAgent:getSettingEnabled'),
        getStatus: () => invoke('sshAgent:getStatus'),
        setEnabled: (enabled) => invoke('sshAgent:setSettingEnabled', enabled),
        setKeys: (items) => invoke('sshAgent:setSshKeyItems', items),
        start: () => invoke('sshAgent:start'),
    },

    /* native macOS */
    macos:
        BUILD_TARGET === 'darwin'
            ? {
                  canEnableAutofillInApp: () => invoke('native-macos:canEnableAutofillInApp'),
                  enableAutofill: () => invoke('native-macos:enableAutofill'),
                  indexLogins: (logins) => invoke('native-macos:indexLogins', JSON.stringify(logins)),
                  isAutofillEnabled: () => invoke('native-macos:isAutofillEnabled'),
                  isAutofillSupported: () => invoke('native-macos:isAutofillSupported'),
                  notifyHostState: (isUnlocked, passkeysDisabled) =>
                      invoke('native-macos:notifyHostState', isUnlocked, passkeysDisabled),
                  openSystemSettings: () => invoke('native-macos:openSystemSettings'),

                  onItemsRequested: (resolve) =>
                      handler('native-macos:requestItems', ({ requestId }) => {
                          const items = JSON.stringify(resolve());
                          return invoke('native-macos:deliverItems', requestId, items);
                      }),

                  onCredentialsRequested: (resolve) =>
                      handler('native-macos:requestCredentials', ({ requestId, shareId, itemId }) => {
                          const creds = resolve(shareId, itemId);
                          return invoke('native-macos:deliverCredentials', requestId, creds && JSON.stringify(creds));
                      }),

                  onItemIconRequested: (resolve) =>
                      handler('native-macos:requestItemIcon', async ({ requestId, shareId, itemId }) => {
                          const data = await resolve(shareId, itemId).catch(() => null);
                          return invoke('native-macos:deliverItemIcon', requestId, data);
                      }),

                  onItemAutofilled: (effect) =>
                      handler('native-macos:itemAutofilled', ({ shareId, itemId, url }) =>
                          effect(shareId, itemId, url)
                      ),

                  onPasskeyCreated: (resolve) =>
                      handler('native-macos:passkeyCreated', async ({ requestId, shareId, itemId, passkey }) => {
                          const handled = await resolve(shareId, itemId, passkey).catch(() => false);
                          return invoke('native-macos:deliverPasskeyCreationResult', requestId, handled);
                      }),

                  onTelemetryEvent: (effect) =>
                      handler('native-macos:telemetryEvent', ({ eventJson }) => effect(eventJson)),
              }
            : null,
};

contextBridge.exposeInMainWorld('ctxBridge', contextBridgeApi);
disableMouseNavigation();
setupAccountBackButton({
    getLabel: () => invoke('router:getBackLabel'),
    goBack: () => {
        invoke('router:goBackFromAccount').catch(noop);
    },
});
