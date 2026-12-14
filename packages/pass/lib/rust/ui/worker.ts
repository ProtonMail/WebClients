import type * as RustUIModule from '@protontech/pass-rust-core/ui';
import { expose, proxy } from 'comlink';

import type { RustThread } from '../thread.service';
import { registerCryptoTransferHandlers } from '../transfer';

registerCryptoTransferHandlers();

const thread: RustThread<typeof RustUIModule> = {
    load: async () => proxy(await import(/* webpackMode: "eager" */ '@protontech/pass-rust-core/ui')),
};

expose(thread);
