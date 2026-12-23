import { createContext } from 'react';

import { createUseContext } from '../../hooks/useContextFactory';
import type { UsePeriodOtpCodeOptions } from '../../hooks/useOTPCode';
import type { PassConfig } from '../../hooks/usePassConfig';
import type { AuthStore } from '../../lib/auth/store';
import type { I18nService } from '../../lib/i18n/service';
import type { MonitorService } from '../../lib/monitor/service';
import type { NativeAutofillService } from '../../lib/native-autofill/service';
import type { ConnectivityService } from '../../lib/network/connectivity.service';
import type { RustWorkerProxy } from '../../lib/rust/worker/types';
import type { SettingsService } from '../../lib/settings/service';
import type { SpotlightProxy } from '../../lib/spotlight/service';
import type { SshAgentService } from '../../lib/ssh-agent/service';
import type { ParsedUrl } from '../../lib/urls/types';
import type { B2BEvent } from '../../types/data/b2b';
import type { OnTelemetryEvent } from '../../types/data/telemetry';
import type { ContextBridgeApi } from '../../types/desktop';
import type { Maybe, MaybeNull } from '../../types/utils';
import type { TotpCaptureResult } from '../../types/worker/otp';
import type { ClientEndpoint, TabId } from '../../types/worker/runtime';
import type { EventDispatcher } from '../../utils/event/dispatcher';
import type { PassThemeService } from '../Layout/Theme/ThemeService';

export interface PopupController {
    /** Opens popup in new window */
    expand: (pathname?: string) => void;
    /** `true` if popup is opened in a new window */
    expanded: boolean;
}

export type ExtensionClientState = {
    /** Parsed URL of the underlying active tab */
    url: MaybeNull<ParsedUrl>;
    /** Extension-only default login title from the active tab (meta or domain rules) */
    defaultItemName?: MaybeNull<string>;
    /** tabID of the current context window */
    tabId?: TabId;
    /** Port name of the current client */
    port: string;
};

export type PassCoreContextValue = {
    endpoint: ClientEndpoint;
    /** client configuration */
    config: PassConfig;
    /** connectivity service/proxy */
    connectivity: ConnectivityService;
    /** Core proxy instance */
    core: RustWorkerProxy;
    /** i18n service instance */
    i18n: I18nService;
    /** PassMonitor service */
    monitor: MonitorService;
    /** Settings service */
    settings: SettingsService;
    /** Spotlight proxy service */
    spotlight: SpotlightProxy;
    /** Theme manager */
    theme: PassThemeService;
    /** In the extension: leverage worker communication to generate
     * a token. In the web-app: use the OTP utils in-place */
    generateOTP: UsePeriodOtpCodeOptions['generate'];
    /** Resolves the current tab's parsed url - only relevant for extension */
    getExtensionClientState?: () => MaybeNull<ExtensionClientState>;
    /** Resolves a domain image as a data URL. Uses an abort signal to
     * cancel the image request if the image component is unmounted,
     * applying back-pressure when users scroll rapidly through items */
    getDomainImage: (domain: string, signal: AbortSignal) => Promise<Maybe<string>>;
    /** Resolves the locally stored app logs */
    getLogs: () => Promise<string[]>;
    /** Forks the current session for the account-lite app and resolves the
     * fork selector, so the upgrade page opens without a new sign-in.
     * Only implemented on clients that cannot rely on a web session. */
    getLiteForkSelector?: () => Promise<MaybeNull<string>>;
    /** Returns the URL that should be opened when prompting for rating */
    getRatingURL?: () => string;
    /** defines how a client handles external links.
     * In extension, this will leverage the `browser.tabs` API
     * whereas in the web-app, we can use `window.location` */
    onLink: (url: string, options?: { replace?: boolean }) => void;
    /** Processes a telemetry event */
    onTelemetry: OnTelemetryEvent;
    /** Processes an event for B2B users only */
    onB2BEvent: EventDispatcher<B2BEvent>['push'];
    /* Will get called when user tries to update a client manually */
    onForceUpdate?: () => void;
    /** Open the settings view at a particular page */
    openSettings: (page?: string) => void;
    /** Sets the current tab's url - only relevant for extension */
    setExtensionClientState?: (current: ExtensionClientState) => void;
    /** Writes text to the clipboard. `promptForPermissions` should only be used
     * for prompting clipboard permissions in extensions when setting up a TTL
     * as part of an on-going `writeToClipboard` request. (see: ClipboardSettingsModal.tsx) */
    writeToClipboard: (text: string, clipboardTTL: Maybe<number>, promptForPermissions?: boolean) => Promise<boolean>;
    /** Checks whether biometrics functionalities can be used */
    supportsBiometrics?: () => Promise<boolean>;
    /** Whether the biometric unlock key is bound to this application by the
     * platform — a gesture-coupled store read (WebAuthn PRF, app-signed keychain)
     * as opposed to a shared per-user store any same-user process can read.
     * When `false`, no key material may be persisted at rest for the biometric
     * lock: the envelope is dropped and the biometric lock is a UI lock only. */
    biometricsKeyAppBound?: boolean;
    /** Shows the OS biometric prompt, resolves once the user is verified. Distinct from
     * `supportsBiometrics`, a non-prompting capability probe. Unlocks the biometric UI
     * lock where no key is app-bound (`biometricsKeyAppBound: false`): not a
     * cryptographic factor. Rejects with `UnlockDeclinedError` when the user dismisses
     * the prompt, with any other `Error` when the prompt fails. */
    promptBiometricsCheck?: () => Promise<void>;
    /** Gets the unlock key via biometrics. Resolves `null` when no key is stored.
     * Rejects with `UnlockDeclinedError` when the user dismisses the prompt, with
     * any other `Error` when the read fails. */
    getBiometricsKey?: (authStore: AuthStore) => Promise<MaybeNull<string>>;
    /** Generates the unlock key for biometrics */
    generateBiometricsKey?: () => Promise<CryptoKey>;
    /** Removes the biometric key held by the OS store, if any */
    removeBiometricsKey?: (authStore: AuthStore) => Promise<void>;
    /** Checks if this is the first time Pass is being launched */
    isFirstLaunch?: () => boolean;
    /** Screenshots the underlying active tab and decodes an `otpauth://`
     * QR code from it. Only defined in the extension popup: everywhere else
     * there is no page underneath to scan. */
    captureTotpFromPage?: () => Promise<TotpCaptureResult>;
    /** Only relevant for extension */
    popup?: PopupController;
    /** SSH agent service, only relevant for desktop */
    sshAgent?: MaybeNull<SshAgentService>;
    /** MacOS desktop-only native autofill service */
    nativeAutofill?: MaybeNull<NativeAutofillService>;
};

export type PassCoreProviderProps = PassCoreContextValue & { wasm?: boolean; bridge?: ContextBridgeApi };

export const PassCoreContext = createContext<MaybeNull<PassCoreContextValue>>(null);

export const usePassCore = createUseContext(PassCoreContext);

export const useCurrentTabID = (): Maybe<TabId> => {
    const { getExtensionClientState } = usePassCore();
    return getExtensionClientState?.()?.tabId;
};

export const useCurrentPort = (): Maybe<string> => {
    const { getExtensionClientState } = usePassCore();
    return getExtensionClientState?.()?.port;
};
