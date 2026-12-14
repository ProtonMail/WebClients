import { createRustWorkerMainThreadService } from '@proton/pass/lib/rust/worker/main.service';
import { createRustWorkerProxy } from '@proton/pass/lib/rust/worker/proxy';
import type { RustWorkerMethod, RustWorkerResult } from '@proton/pass/lib/rust/worker/types';

import { WorkerMessageType } from '../../../types/messages';
import WorkerMessageBroker from '../channel';

export const createRustWorkerProxyService = () => {
    const core = createRustWorkerMainThreadService();
    const service = createRustWorkerProxy(core);

    WorkerMessageBroker.registerMessage(WorkerMessageType.PASS_CORE_RPC, async ({ payload }) => ({
        result: (await core.exec(payload.method, ...payload.args)) as RustWorkerResult<RustWorkerMethod>,
    }));

    return service;
};
