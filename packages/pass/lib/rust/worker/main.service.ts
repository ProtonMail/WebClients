import type { MaybeNull } from '../../../types/utils';
import { logger } from '../../../utils/logger';
import browser from '../../globals/browser';
import { reportWasmFailure, reportWasmPanic } from '../monitoring/report';
import { isNativeJSError } from '../utils';
import type { RustWorker, RustWorkerService } from './types';

export const createRustWorkerMainThreadService = (): RustWorkerService => {
    let wasmPromise: MaybeNull<Promise<RustWorker>> = null;

    const loadWASM = async () =>
        (wasmPromise =
            wasmPromise ??
            import(/* webpackChunkName: "rust.main" */ '@protontech/pass-rust-core/worker')
                .then((value) => {
                    logger.debug(`[RustWorker] Module v${value.library_version()} loaded`);
                    return value;
                })
                .catch((error) => {
                    /** Chrome extensions may encounter internal runtime
                     * errors (ie: `ChromeMethodBFE`) during WASM instantiation.
                     * We explicitly read `browser.runtime.lastError` to prevent
                     * these errors from interfering with other extension API calls. */
                    const chromeMethodBFE = Boolean(browser.runtime?.lastError);
                    reportWasmFailure({
                        error,
                        entrypoint: 'worker-load',
                        actor: 'background',
                        category: chromeMethodBFE ? 'chrome-bfe' : undefined,
                    });

                    throw new Error('Module not initialized');
                }));

    const service: RustWorkerService = {
        exec: async (method, ...args) => {
            try {
                const core = await loadWASM();
                return await (core[method] as any)(...args);
            } catch (err) {
                if (isNativeJSError(err)) logger.warn(`[RustWorker] Failed executing ${method}`, err);
                reportWasmPanic(err, method, 'background');
                throw err;
            }
        },
    };

    return service;
};
