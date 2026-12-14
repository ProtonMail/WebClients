import type * as RustWorkerModule from '@protontech/pass-rust-core/worker';

import type { Callback, ExtractKeysOfType } from '../../../types/utils';
import type { RustThreadService } from '../thread.service';

type RustWorkerLib = typeof RustWorkerModule;

export type RustWorker = Pick<RustWorkerLib, ExtractKeysOfType<RustWorkerLib, Callback>>;
export type RustWorkerMethod = keyof RustWorker;
export type RustWorkerParams<T extends RustWorkerMethod> = Parameters<RustWorker[T]>;
export type RustWorkerResult<T extends RustWorkerMethod> = ReturnType<RustWorker[T]>;
export type RustWorkerRPC<T extends RustWorkerMethod> = { method: T; args: RustWorkerParams<T> };
export type RustWorkerProxy = {
    [K in RustWorkerMethod]: (...params: RustWorkerParams<K>) => Promise<Awaited<RustWorkerResult<K>>>;
};

export type RustWorkerMethodMap = {
    [K in RustWorkerMethod]: {
        args: RustWorkerParams<K>;
        return: RustWorkerResult<K>;
    };
};

export type RustWorkerService = RustThreadService<RustWorkerMethodMap>;
