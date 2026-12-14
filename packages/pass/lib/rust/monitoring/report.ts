import { isEdgeChromium, isSafari } from '@proton/shared/lib/helpers/browser';
import { captureMessage, setSentryTags } from '@proton/shared/lib/helpers/sentry';

import type { Maybe } from '../../../types/utils';
import type { ClientEndpoint } from '../../../types/worker/runtime';
import { hasWASMSupport } from '../../../utils/dom/wasm';
import { categorizeWasm, isWasmPanic } from './categorize';
import type { WasmCapability, WasmCategory, WasmEntrypoint, WasmFailureReport } from './types';

const MAX_MESSAGE_LENGTH = 256;

/** One event per key (`category:entrypoint`, `capability:<value>`) for the
 * lifetime of the context: a broken module would otherwise report on every call */
const reported = new Set<string>();
let persistReported: Maybe<(keys: string[]) => void>;

/** A context that restarts (MV3 service worker) restores the keys its
 * previous life reported, and gets the full list back on every new key */
export const restoreWasmReports = (keys: string[], persist: (keys: string[]) => void): void => {
    keys.forEach((key) => reported.add(key));
    persistReported = persist;
    if (reported.size > keys.length) persist(Array.from(reported));
};

const markReported = (key: string): boolean => {
    if (reported.has(key)) return false;
    reported.add(key);
    persistReported?.(Array.from(reported));
    return true;
};

const isOnline = (): boolean => (typeof navigator !== 'undefined' ? navigator.onLine : true);

/** A panic message can echo the call argument (credentials, file content):
 * only its name is sent. Load failures carry no user input. */
const scrubError = (error: unknown, category: WasmCategory): { name: string; message?: string } => {
    const name = error instanceof Error ? error.name : 'NonError';
    if (category === 'panic') return { name };
    const message = (error instanceof Error ? error.message : String(error)).slice(0, MAX_MESSAGE_LENGTH);
    return { name, message };
};

/** Sent at `info` level: monitoring only, Sentry alert rules must never fire on it */
export const reportWasmFailure = ({
    error,
    entrypoint,
    actor,
    category: categoryOverride,
}: WasmFailureReport): void => {
    const category = categoryOverride ?? categorizeWasm(error);

    if (!markReported(`${category}:${entrypoint}`)) return;

    captureMessage(`Rust WASM failure: ${category}`, {
        level: 'info',
        fingerprint: ['wasm', category, entrypoint],
        tags: {
            'wasm.category': category,
            'wasm.entrypoint': entrypoint,
            'wasm.build': BUILD_TARGET,
            'wasm.online': String(isOnline()),
            ...(actor && { 'wasm.actor': actor }),
        },
        extra: { error: scrubError(error, category) },
    });
};

/** Errors returned by rust (invalid input, validation) are expected and ignored */
export const reportWasmPanic = (error: unknown, entrypoint: WasmEntrypoint, actor?: Maybe<ClientEndpoint>): void => {
    if (isWasmPanic(error)) reportWasmFailure({ error, entrypoint, actor, category: 'panic' });
};

export const deriveWasmCapability = (): WasmCapability => {
    if (hasWASMSupport()) return 'supported';
    if (typeof WebAssembly === 'undefined') return 'unsupported';
    if (isEdgeChromium()) return 'edge-enhanced-security';
    if (isSafari()) return 'safari-lockdown';
    return 'blocked-unknown';
};

/** The global tag segments every event of the session by capability; a
 * degraded capability also emits one event so blocked users can be counted */
export const reportWasmCapability = (capability: WasmCapability = deriveWasmCapability()): WasmCapability => {
    setSentryTags({ 'wasm.capability': capability });

    if (capability !== 'supported' && markReported(`capability:${capability}`)) {
        captureMessage(`Rust WASM capability: ${capability}`, {
            level: 'info',
            fingerprint: ['wasm', 'capability', capability],
            tags: { 'wasm.capability': capability },
        });
    }

    return capability;
};
