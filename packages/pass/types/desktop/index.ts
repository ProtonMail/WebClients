import type { SSHKeyItem } from '../data/items';
import type { Maybe, MaybeNull } from '../utils/index';
import type { AppState } from '../worker/state';
import type { AutotypeProperties } from './autotype';
import type { ContextMenuItemSerializable } from './context-menu';
import type {
    NativeMessagePayload,
    NativeMessageRequest,
    NativeMessageResponse,
    NativeMessagingInstallReport,
} from './extension-unlock-with-desktop';
import type { NativeAutofillCredentials, NativeAutofillLogin } from './native-autofill';
import type { UpdateStore } from './update';

export * from './autotype';
export * from './extension-unlock-with-desktop';
export * from './native-autofill';
export * from './update';

export type ContextBridgeApi = {
    windowShow: () => Promise<void>;

    onWindowHide: (callback: () => void) => () => void;

    onSystemWake: (callback: () => void) => () => void;

    writeToClipboard: (text: string) => Promise<void>;
    readFromClipboard: () => Promise<string>;

    navigate: (href: string) => Promise<void>;
    setAppState: (state: AppState) => void;

    canCheckPresence: () => Promise<boolean>;
    checkPresence: (reason?: string) => Promise<void>;

    /** Resolved by the preload script from the running OS. Do not deduce it in the
     * renderer from `BUILD_TARGET`: webpack inlines that constant from the build
     * host's platform, so a macOS-built package would claim `true` on Windows. */
    biometricsKeyAppBound: boolean;

    getSecret: (key: string, version: number) => Promise<MaybeNull<string>>;
    setSecret: (key: string, data: Uint8Array<ArrayBuffer>) => Promise<void>;
    deleteSecret: (key: string) => Promise<void>;

    flushStorageData: () => Promise<void>;

    getInstallInfo: () => Promise<MaybeNull<string>>;
    setInstallSourceReported: () => Promise<void>;

    getTheme: () => Promise<Maybe<DesktopTheme>>;
    setTheme: (theme: DesktopTheme) => Promise<void>;

    autotype: ({ fields, enterAtTheEnd }: AutotypeProperties) => Promise<void>;

    openContextMenu: (items: ContextMenuItemSerializable[]) => Promise<number>;

    getUpdateStore: () => Promise<UpdateStore>;
    setUpdateStore: (update: Partial<UpdateStore>) => Promise<void>;
    checkForUpdates: () => Promise<boolean>;
    restartToUpdate: () => Promise<void>;
    onUpdateStoreChange: (callback: (store: UpdateStore) => void) => () => void;

    onNmRequest: (callback: (request: NativeMessagePayload<NativeMessageRequest>) => void) => () => void;
    nmResponse: (response: NativeMessagePayload<NativeMessageResponse>) => Promise<void>;
    getNmInstallReport: () => Promise<NativeMessagingInstallReport[]>;

    sshAgent: {
        clear: () => Promise<void>;
        destroy: () => Promise<void>;
        getEnabled: () => Promise<boolean>;
        getStatus: () => Promise<{ socketPath?: string }>;
        setEnabled: (enabled: boolean) => Promise<void>;
        setKeys: (items: SSHKeyItem[]) => Promise<void>;
        start: () => Promise<void>;
    };

    nativeMacOsCanEnableAutofillInApp: () => Promise<boolean>;
    nativeMacOsDeliverCredentials: (requestId: string, credentials: NativeAutofillCredentials) => Promise<void>;
    nativeMacOsDeliverItemIcon: (requestId: string, dataURL: string) => Promise<void>;
    nativeMacOsDeliverItems: (requestId: string, items: NativeAutofillLogin[]) => Promise<void>;
    nativeMacOsEnableAutofill: () => Promise<void>;
    nativeMacOsIndexLogins: (logins: NativeAutofillLogin[]) => Promise<void>;
    nativeMacOsIsAutofillEnabled: () => Promise<boolean>;
    nativeMacOsIsMAS: () => Promise<boolean>;
    nativeMacOsIsAutofillSupported: () => Promise<boolean>;
    nativeMacOsNotifyHostUnlocked: (isUnlocked: boolean) => Promise<void>;
    nativeMacOsOnCredentialsRequested: (
        callback: (requestId: string, shareId: string, itemId: string) => void
    ) => () => void;
    nativeMacOsOnItemIconRequested: (
        callback: (requestId: string, shareId: string, itemId: string) => Promise<void>
    ) => () => void;
    nativeMacOsOnItemsRequested: (callback: (requestId: string) => void) => () => void;
    nativeMacOsOpenSystemSettings: () => Promise<void>;
};

export type DesktopTheme = 'dark' | 'light' | 'system';
