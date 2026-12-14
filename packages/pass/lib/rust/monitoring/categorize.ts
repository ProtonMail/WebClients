import type { WasmCategory } from './types';

const getErrorText = (error: unknown): string =>
    error instanceof Error ? `${error.name}: ${error.message}` : String(error);

const matches = (error: unknown, regex: RegExp): boolean => regex.test(getErrorText(error));

const isCompileError = (error: unknown): boolean =>
    error instanceof Error && (error.name === 'CompileError' || error.name === 'LinkError');

/** Matched by name: errors crossing a Comlink boundary lose their prototype */
export const isWasmPanic = (error: unknown): boolean => error instanceof Error && error.name === 'RuntimeError';

/** Classifies a WASM load failure. Order matters: the most specific signals
 * win (a `RangeError` carrying a CSP hint is `csp-blocked`, not `oom`). Must
 * stay free of extension globals: it runs in every app. */
export const categorizeWasm = (error: unknown): WasmCategory => {
    if (typeof WebAssembly === 'undefined') return 'unsupported';
    if (matches(error, /content security policy|wasm-unsafe-eval|unsafe-eval/i)) return 'csp-blocked';
    if (matches(error, /ChromeMethodBFE/)) return 'chrome-bfe';
    if (matches(error, /Loading chunk|ChunkLoadError|Failed to fetch|Load failed|importScripts/i)) return 'network';
    if (matches(error, /failed to construct ['"]?worker|worker.*(blocked|not allowed|not permitted)/i)) {
        return 'worker-spawn';
    }
    if (isCompileError(error)) return 'compile';
    if (error instanceof RangeError || matches(error, /out of memory|allocation|memory access/i)) return 'oom';
    return 'unknown';
};
