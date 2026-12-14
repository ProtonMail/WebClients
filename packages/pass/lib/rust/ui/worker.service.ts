import { createRustThreadService } from '../thread.service';
import type { RustUIMethod, RustUIParams, RustUIResult } from './types';

export const RustUIThreadService = createRustThreadService<{
    [K in RustUIMethod]: {
        args: RustUIParams<K>;
        return: RustUIResult<K>;
    };
}>(
    'RustUI',
    'ui-load',
    () =>
        new Worker(
            /* webpackChunkName: "rust.ui.worker" */
            new URL('./worker', import.meta.url)
        )
);
