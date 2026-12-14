import type * as RustWorkerModule from '@protontech/pass-rust-core/worker';
import { expose, proxy } from 'comlink';

import type { RustThread } from '../thread.service';
import { registerCryptoTransferHandlers } from '../transfer';

registerCryptoTransferHandlers();

const thread: RustThread<typeof RustWorkerModule> = {
    load: async () =>
        proxy(await import(/* webpackChunkName: "rust.worker.module" */ '@protontech/pass-rust-core/worker')),
};

expose(thread);
