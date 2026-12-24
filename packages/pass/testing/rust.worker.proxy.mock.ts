import * as RustWorkerModule from '@protontech/pass-rust-core/worker/proton_pass_web_bg';
import { __wbg_set_wasm } from '@protontech/pass-rust-core/worker/proton_pass_web_bg';
import fs from 'fs';
import { createRequire } from 'module';

import { createAsyncModuleProxy } from '../utils/tests/rust';

const require = createRequire(import.meta.url);

const wasmBuffer = fs.readFileSync(require.resolve('@protontech/pass-rust-core/worker/proton_pass_web_bg.wasm'));
const wasmModule = new WebAssembly.Module(wasmBuffer);
const wasm = new WebAssembly.Instance(wasmModule, {
    './proton_pass_web_bg.js': RustWorkerModule as unknown as WebAssembly.ModuleImports,
});

__wbg_set_wasm(wasm.exports);
(wasm.exports.__wbindgen_start as () => void)();

export const createRustWorkerProxy = () => createAsyncModuleProxy(RustWorkerModule);
