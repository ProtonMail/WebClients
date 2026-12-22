import { type BrowserWindow, shell } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { MaybeNull } from '@proton/pass/types/utils';
import noop from '@proton/utils/noop';

import {
    type CredentialsRequest,
    type ItemAutofilledRequest,
    type ItemIconRequest,
    type ItemsRequest,
    type PasskeyCreationRequest,
    type TelemetryEventRequest,
    native_macos as nativeMacOS,
} from 'proton-pass-desktop-native';

import logger from '../utils/logger';
import { type IPCChannels, setupIpcHandler } from './ipc';

/** Each AutoFill request channel (main → renderer) paired with its response
 * channel (renderer → main → XPC). Single source for the pairing: the response
 * is derived from the request, so the two can't drift. */
export const XPC_RESPONSE = {
    'native-macos:requestItems': 'native-macos:deliverItems',
    'native-macos:requestCredentials': 'native-macos:deliverCredentials',
    'native-macos:requestItemIcon': 'native-macos:deliverItemIcon',
    'native-macos:itemAutofilled': undefined,
    'native-macos:passkeyCreated': 'native-macos:deliverPasskeyCreationResult',
    'native-macos:telemetryEvent': undefined,
} satisfies Partial<Record<keyof IPCChannels, keyof IPCChannels>>;

declare module './ipc' {
    interface IPCChannels {
        /** One-shot: renderer → native */
        'native-macos:canEnableAutofillInApp': IPCChannel<[], boolean>;
        'native-macos:enableAutofill': IPCChannel<[], void>;
        'native-macos:indexLogins': IPCChannel<[string], void>;
        'native-macos:isAutofillEnabled': IPCChannel<[], boolean>;
        'native-macos:isAutofillSupported': IPCChannel<[], boolean>;
        'native-macos:notifyHostState': IPCChannel<[boolean, boolean], void>;
        'native-macos:openSystemSettings': IPCChannel<[], void>;

        /** Request: main → renderer (forward an inbound XPC request) */
        'native-macos:requestCredentials': IPCChannel<[CredentialsRequest], void>;
        'native-macos:requestItemIcon': IPCChannel<[ItemIconRequest], void>;
        'native-macos:requestItems': IPCChannel<[ItemsRequest], void>;
        'native-macos:itemAutofilled': IPCChannel<[ItemAutofilledRequest], void>;
        'native-macos:passkeyCreated': IPCChannel<[PasskeyCreationRequest], void>;
        'native-macos:telemetryEvent': IPCChannel<[TelemetryEventRequest], void>;

        /** Response: renderer → main → XPC (null payload = empty/fallback) */
        'native-macos:deliverCredentials': IPCChannel<[string, MaybeNull<string>], void>;
        'native-macos:deliverItemIcon': IPCChannel<[string, MaybeNull<string>], void>;
        'native-macos:deliverItems': IPCChannel<[string, MaybeNull<string>], void>;
        'native-macos:deliverPasskeyCreationResult': IPCChannel<[string, boolean], void>;
    }
}

type XPCRequest = keyof typeof XPC_RESPONSE;

/** Returns a binder that wires one request/response flow between the AutoFill
 * XPC service and the renderer (which holds the data). Every request must reach
 * `deliver` or the XPC continuation hangs: the error / no-renderer paths deliver
 * `null`, which each `deliver` maps to its own empty reply. */
const createXPCBinder =
    (getWindow: () => MaybeNull<BrowserWindow>) =>
    <Arg extends { requestId: string }, R extends XPCRequest, Payload>(
        register: (cb: (err: MaybeNull<Error>, arg: Arg) => void) => void,
        config: {
            request: R;
            deliver: (requestId: string, payload: MaybeNull<Payload>) => void;
        }
    ) => {
        /** Renderer's reply (see `preload.ts`) → native `deliver` → XPC.
         * `XPC_RESPONSE` pairs each request with a response channel whose payload
         * matches `deliver`; TS widens the payload to a union across the generic
         * and can't verify the pairing, so it is asserted here. */
        const channel = XPC_RESPONSE[config.request];
        if (channel) {
            setupIpcHandler(
                channel,
                config.deliver as (requestId: string, payload: MaybeNull<string> | boolean) => void
            );
        }

        /** Inbound XPC request → forward the whole request to the renderer */
        register((err, arg) => {
            if (err) {
                /** NAPI error */
                logger.error(`[NativeMacOS::XPC] ${config.request} failed`, err);
                if (arg?.requestId) config.deliver(arg.requestId, null);
                return;
            }

            const window = getWindow();

            if (!window) {
                /** no renderer: deliver `null` so the XPC continuation does not hang */
                logger.warn(`[NativeMacOS::XPC] no window for ${config.request}`);
                return config.deliver(arg.requestId, null);
            }

            window.webContents.send(config.request, arg);
        });
    };

/** AutoFill needs its extension and XPC service in the app, which only signed CI builds bundle (in dev or
 * an unsigned package, the bridge would keep reconnecting to the missing service), and macOS 14.4, which
 * the bridge checks. Otherwise the bridge is left untouched: the app itself still runs on macOS 13. */
export const isNativeAutofillSupported = () =>
    existsSync(join(process.resourcesPath, '../XPCServices/Proton Pass XPC Service.xpc')) &&
    nativeMacOS.isAutofillSupported();

export const setupIpcHandlers = (getWindow: () => MaybeNull<BrowserWindow>) => {
    const AUTOFILL_SUPPORTED = process.env.AUTOFILL_SUPPORTED !== 'false';
    const supported = isNativeAutofillSupported();

    /** Registered on every macOS build: the renderer asks it whether to use the native bridge */
    setupIpcHandler('native-macos:isAutofillSupported', () => supported && AUTOFILL_SUPPORTED);

    if (!supported) return;

    const CAN_ENABLE_AUTOFILL_IN_APP = process.env.CAN_ENABLE_AUTOFILL_IN_APP !== 'false';
    const MAX_AUTOFILL_EXTENSION_URI = 'x-apple.systempreferences:com.apple.Passwords-Settings.extension';

    const onCheckAutofillEnabled = () => CAN_ENABLE_AUTOFILL_IN_APP && nativeMacOS.canEnableAutofillInApp();
    const onOpenSystemSettings = () => shell.openExternal(MAX_AUTOFILL_EXTENSION_URI);

    /** renderer → native */
    setupIpcHandler('native-macos:canEnableAutofillInApp', onCheckAutofillEnabled);
    setupIpcHandler('native-macos:enableAutofill', nativeMacOS.enableAutofill);
    setupIpcHandler('native-macos:indexLogins', nativeMacOS.indexLogins);
    setupIpcHandler('native-macos:isAutofillEnabled', nativeMacOS.isAutofillEnabled);
    setupIpcHandler('native-macos:notifyHostState', nativeMacOS.notifyHostState);
    setupIpcHandler('native-macos:openSystemSettings', onOpenSystemSettings);

    const bindXPC = createXPCBinder(getWindow);

    bindXPC(nativeMacOS.onItemsRequested, {
        request: 'native-macos:requestItems',
        deliver: nativeMacOS.deliverItems,
    });

    bindXPC(nativeMacOS.onCredentialsRequested, {
        request: 'native-macos:requestCredentials',
        deliver: nativeMacOS.deliverCredentials,
    });

    bindXPC(nativeMacOS.onItemIconRequested, {
        request: 'native-macos:requestItemIcon',
        deliver: nativeMacOS.deliverItemIcon,
    });

    bindXPC(nativeMacOS.onItemAutofilled, {
        request: 'native-macos:itemAutofilled',
        deliver: noop /** fire-and-forget */,
    });

    bindXPC(nativeMacOS.onTelemetryEvent, {
        request: 'native-macos:telemetryEvent',
        deliver: noop /** fire-and-forget */,
    });

    bindXPC(nativeMacOS.onPasskeyCreated, {
        request: 'native-macos:passkeyCreated',
        deliver: (requestId: string, handled: MaybeNull<boolean>) =>
            nativeMacOS.deliverPasskeyCreationResult(requestId, handled ?? false),
    });
};
