import { createRustWorkerProxy } from '@proton/pass/lib/rust/worker/proxy';
import { RustWorkerThreadService } from '@proton/pass/lib/rust/worker/worker.service';

export const core = createRustWorkerProxy(RustWorkerThreadService);
