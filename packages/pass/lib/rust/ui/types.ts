import type * as RustUIModule from '@protontech/pass-rust-core/ui';

import type { Callback, ExtractKeysOfType } from '../../../types/utils';

type RustUILib = typeof RustUIModule;

type RustUI = Pick<RustUILib, ExtractKeysOfType<RustUILib, Callback>>;
export type RustUIMethod = keyof RustUI;
export type RustUIParams<T extends RustUIMethod> = Parameters<RustUI[T]>;
export type RustUIResult<T extends RustUIMethod> = ReturnType<RustUI[T]>;
export type RustUIProxy = { [K in RustUIMethod]: (...params: RustUIParams<K>) => Promise<RustUIResult<K>> };
