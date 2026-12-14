import { createRustThreadService } from '../thread.service';
import type { RustWorkerMethodMap } from './types';

export const RustWorkerThreadService = createRustThreadService<RustWorkerMethodMap>(
    'RustWorker',
    'worker-load',
    () =>
        new Worker(
            /* webpackChunkName: "rust.worker" */
            new URL('./worker', import.meta.url)
        )
);
