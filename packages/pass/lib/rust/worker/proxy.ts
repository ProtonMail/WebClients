import type { RustWorkerProxy, RustWorkerService } from './types';

/** The RustWorkerService provides an `exec` function that abstracts
 * the execution of rust worker methods, regardless of whether the
 * WASM module is loaded in a worker or within the same execution context.
 * The RustWorkerProxy enables duck-typing of the initial rust worker methods
 * through a proxy object, thereby offering a more user-friendly API. */
export const createRustWorkerProxy = (service: RustWorkerService): RustWorkerProxy =>
    new Proxy<RustWorkerProxy>({} as any, {
        get(_, property) {
            /* In case the object gets serialized during error reporting */
            if (property === 'toJSON') return () => ({ __type: 'RustWorkerProxy' });
            if (property === Symbol.toStringTag) return 'RustWorkerProxy';

            return (...args: any[]) => service.exec(property as any, ...args);
        },
    });
