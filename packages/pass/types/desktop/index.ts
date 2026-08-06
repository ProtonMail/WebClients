import type { ItemId, ShareId } from '../crypto/pass-types';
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
import type { NativeAutofillCredentials, NativeAutofillLogin, NativePasskeyCreation } from './native-autofill';
import type { UpdateStore } from './update';

export * from './autotype';
export * from './extension-unlock-with-desktop';
export * from './native-autofill';
export * from './update';

export interface MacOSBridge {
    canEnableAutofillInApp: () => Promise<boolean>;
    enableAutofill: () => Promise<void>;
    indexLogins: (logins: NativeAutofillLogin[]) => Promise<void>;
    isAutofillEnabled: () => Promise<boolean>;
    isAutofillSupported: () => Promise<boolean>;
    isMAS: () => Promise<boolean>;
    fetchIAPPlans: () => Promise<string>;
    purchaseIAPPlan: (productId: string) => Promise<string>;
    notifyHostUnlocked: (isUnlocked: boolean) => Promise<void>;
    openSystemSettings: () => Promise<void>;

    /** Native extension requests answered from the renderer. `resolve`
     * returns the data. `preload.ts` owns the `requestId` and replies
     * back to the native extension via XPC messaging. */
    onItemsRequested: (resolve: (filter: { passkeys: boolean }) => NativeAutofillLogin[]) => () => void;
    onCredentialsRequested: (resolve: (shareId: ShareId, itemId: ItemId) => NativeAutofillCredentials) => () => void;
    onItemIconRequested: (resolve: (shareId: ShareId, itemId: ItemId) => Promise<MaybeNull<string>>) => () => void;
    onItemAutofilled: (effect: (shareId: ShareId, itemId: ItemId, url?: MaybeNull<string>) => void) => () => void;
    onPasskeyCreated: (
        resolve: (shareId: ShareId, itemId: ItemId, passkey: NativePasskeyCreation) => Promise<boolean>
    ) => () => void;

    /** Payment SDK (Swift) delegates its HTTP calls to the renderer's authenticated api client.
     * `resolve` performs the request and returns the raw `{ status, body }` (the SDK core needs
     * the status for non-2xx). `preload.ts` owns the `requestId` and replies back to Swift. */
    onHttpRequested: (
        resolve: (req: {
            method: string;
            endpoint: string;
            body?: string;
        }) => Promise<{ status: number; body: Record<string, any> }>
    ) => () => void;

    setPaymentSessionStateStreaming: (on: boolean) => Promise<void>;
    onPaymentSessionStateChanged: (effect: (active: boolean) => void) => () => void;
}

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

    macos: MaybeNull<MacOSBridge>;
};

export type DesktopTheme = 'dark' | 'light' | 'system';
