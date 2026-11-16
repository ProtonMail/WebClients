import { type BrowserWindow, shell } from 'electron';

import type { MaybeNull } from '@proton/pass/types/utils';
import noop from '@proton/utils/noop';

import {
    type CredentialsRequest,
    type HttpRequest,
    type ItemAutofilledRequest,
    type ItemIconRequest,
    type ItemsRequest,
    type PasskeyCreationRequest,
    native_macos as nativeMacOS,
} from 'proton-pass-desktop-native';

import logger from '../utils/logger';
import { isMAS } from '../utils/platform';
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
    'native-macos:requestHttp': 'native-macos:deliverHttpResponse',
} satisfies Partial<Record<keyof IPCChannels, keyof IPCChannels>>;

declare module 'proton-pass-desktop/lib/ipc' {
    interface IPCChannels {
        /** One-shot: renderer → native */
        'native-macos:canEnableAutofillInApp': IPCChannel<[], boolean>;
        'native-macos:fetchPlans': IPCChannel<[], string>;
        'native-macos:purchasePlan': IPCChannel<[string], string>;
        'native-macos:enableAutofill': IPCChannel<[], void>;
        'native-macos:indexLogins': IPCChannel<[string], void>;
        'native-macos:isAutofillEnabled': IPCChannel<[], boolean>;
        'native-macos:isAutofillSupported': IPCChannel<[], boolean>;
        'native-macos:isMAS': IPCChannel<[], boolean>;
        'native-macos:notifyHostUnlocked': IPCChannel<[boolean], void>;
        'native-macos:openSystemSettings': IPCChannel<[], void>;
        'native-macos:setPaymentSessionStateStreaming': IPCChannel<[boolean], void>;

        /** Request: main → renderer (forward an inbound XPC request) */
        'native-macos:requestCredentials': IPCChannel<[CredentialsRequest], void>;
        'native-macos:requestItemIcon': IPCChannel<[ItemIconRequest], void>;
        'native-macos:requestItems': IPCChannel<[ItemsRequest], void>;
        'native-macos:itemAutofilled': IPCChannel<[ItemAutofilledRequest], void>;
        'native-macos:passkeyCreated': IPCChannel<[PasskeyCreationRequest], void>;
        'native-macos:requestHttp': IPCChannel<[HttpRequest], void>;
        'native-macos:paymentSessionState': IPCChannel<[boolean], void>;

        /** Response: renderer → main → XPC (null payload = empty/fallback) */
        'native-macos:deliverCredentials': IPCChannel<[string, MaybeNull<string>], void>;
        'native-macos:deliverItemIcon': IPCChannel<[string, MaybeNull<string>], void>;
        'native-macos:deliverItems': IPCChannel<[string, MaybeNull<string>], void>;
        'native-macos:deliverPasskeyCreationResult': IPCChannel<[string, boolean], void>;
        'native-macos:deliverHttpResponse': IPCChannel<[string, MaybeNull<string>], void>;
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

export const setupIpcHandlers = (getWindow: () => MaybeNull<BrowserWindow>) => {
    /** Registered on every macOS build: the renderer asks it to decide whether to use the native bridge */
    setupIpcHandler('native-macos:isMAS', isMAS);

    /** The napi Swift bridge is only linked in Mac App Store builds */
    if (!isMAS()) return;

    const MAS_CAN_ENABLE_AUTOFILL_IN_APP = process.env.MAS_CAN_ENABLE_AUTOFILL_IN_APP !== 'false';
    const MAS_AUTOFILL_SUPPORTED = process.env.MAS_AUTOFILL_SUPPORTED !== 'false';
    const MAX_AUTOFILL_EXTENSION_URI = 'x-apple.systempreferences:com.apple.Passwords-Settings.extension';

    const onCheckAutofillEnabled = () => MAS_CAN_ENABLE_AUTOFILL_IN_APP && nativeMacOS.canEnableAutofillInApp();
    const onCheckAutofillSupported = () => MAS_AUTOFILL_SUPPORTED && nativeMacOS.isAutofillSupported();
    const onOpenSystemSettings = () => shell.openExternal(MAX_AUTOFILL_EXTENSION_URI);

    /** renderer → native */
    setupIpcHandler('native-macos:canEnableAutofillInApp', onCheckAutofillEnabled);
    setupIpcHandler('native-macos:fetchPlans', () => nativeMacOS.fetchIapPlans());
    setupIpcHandler('native-macos:purchasePlan', (productId) => nativeMacOS.purchaseIapPlan(productId));
    setupIpcHandler('native-macos:enableAutofill', nativeMacOS.enableAutofill);
    setupIpcHandler('native-macos:indexLogins', nativeMacOS.indexLogins);
    setupIpcHandler('native-macos:isAutofillEnabled', nativeMacOS.isAutofillEnabled);
    setupIpcHandler('native-macos:notifyHostUnlocked', nativeMacOS.notifyHostUnlocked);
    setupIpcHandler('native-macos:isAutofillSupported', onCheckAutofillSupported);
    setupIpcHandler('native-macos:openSystemSettings', onOpenSystemSettings);
    setupIpcHandler('native-macos:setPaymentSessionStateStreaming', (on) =>
        nativeMacOS.setPaymentSessionStateStreaming(on)
    );

    nativeMacOS.onPaymentSessionStateChanged((err, active) => {
        if (err) {
            logger.error('[NativeMacOS] payment session state update failed', err);
            return;
        }
        getWindow()?.webContents.send('native-macos:paymentSessionState', active);
    });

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

    bindXPC(nativeMacOS.onPasskeyCreated, {
        request: 'native-macos:passkeyCreated',
        deliver: (requestId: string, handled: MaybeNull<boolean>) =>
            nativeMacOS.deliverPasskeyCreationResult(requestId, handled ?? false),
    });

    bindXPC(nativeMacOS.onHttpRequested, {
        request: 'native-macos:requestHttp',
        deliver: (requestId: string, response: MaybeNull<string>) =>
            nativeMacOS.deliverHttpResponse(requestId, response ?? JSON.stringify({ error: 'No renderer available' })),
    });
};
