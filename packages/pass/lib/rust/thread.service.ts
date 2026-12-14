import { type ProxyMarked, type Remote, wrap } from 'comlink';

import type { Callback, MaybeNull } from '../../types/utils';
import { WASM_PROCEDURE_TIMEOUT } from './constants';
import { reportWasmFailure, reportWasmPanic } from './monitoring/report';
import type { WasmEntrypoint } from './monitoring/types';

export type RustThread<T> = { load: () => Promise<T & ProxyMarked> };

type RustMethods = Record<string, { args: any[]; return: any }>;
type RustRemote = Remote<Record<string, Callback>>;

export type RustThreadService<T extends RustMethods> = {
    exec: <M extends keyof T>(method: M, ...args: T[M]['args']) => Promise<T[M]['return']>;
};

const withTimeout = <R>(call: Promise<R>, onTimeout: () => Error): Promise<R> =>
    new Promise<R>((resolve, reject) => {
        const timer = setTimeout(() => reject(onTimeout()), WASM_PROCEDURE_TIMEOUT);
        call.then(resolve, reject).finally(() => clearTimeout(timer));
    });

/** Spawns the worker on the first call. `load` resolves once the worker has
 * instantiated the WASM module and rejects if it can't, so a failed load
 * rejects every call instead of leaving them hanging. A worker that dies
 * after loading sends no event: a call that times out terminates it, and
 * the next call spawns a new one. */
export const createRustThreadService = <T extends RustMethods>(
    id: string,
    entrypoint: WasmEntrypoint,
    spawn: () => Worker
): RustThreadService<T> => {
    let thread: MaybeNull<Promise<RustRemote>> = null;
    let worker: MaybeNull<Worker> = null;

    const load = () =>
        (thread =
            thread ??
            new Promise<RustRemote>((resolve, reject) => {
                const spawned = (worker = spawn());

                /** Fires when the worker script fails to load or run. A 404,
                 * network or blocked script event carries no message */
                const onError = (event: ErrorEvent) => {
                    const error = new Error(event.message || `${id} worker script failed`);
                    reportWasmFailure({ error, entrypoint, category: 'worker-script' });
                    reject(error);
                };

                spawned.addEventListener('error', onError, { once: true });
                wrap<RustThread<Record<string, Callback>>>(spawned)
                    .load()
                    .then(
                        (remote) => {
                            spawned.removeEventListener('error', onError);
                            resolve(remote);
                        },
                        (error) => {
                            reportWasmFailure({ error, entrypoint });
                            reject(error);
                        }
                    );
            }));

    /** Concurrent calls to a dead worker all time out: only the
     * first one terminates it, the others leave its successor alone */
    const terminate = (stale: Promise<RustRemote>) => {
        if (thread !== stale) return;
        worker?.terminate();
        worker = null;
        thread = null;
    };

    return {
        exec: async (method, ...args) => {
            const current = load();

            try {
                const remote = await current;
                return await withTimeout(remote[method as string](...args), () => {
                    const error = new Error(`${id} call timed out [${method as string}]`);
                    reportWasmFailure({ error, entrypoint: method as string, category: 'timeout' });
                    terminate(current);
                    return error;
                });
            } catch (err) {
                reportWasmPanic(err, method as string);
                throw err instanceof Error ? err : new Error(String(err));
            }
        },
    };
};
