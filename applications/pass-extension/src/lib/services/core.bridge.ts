import type {
    RustWorkerMethod,
    RustWorkerParams,
    RustWorkerResult,
    RustWorkerService,
} from '@proton/pass/lib/rust/worker/types';

import { WorkerMessageType } from '../../types/messages';
import { type MessageWithSenderFactory, sendMessage } from '../message/send-message';

export const createCoreServiceBridge = (messageFactory: MessageWithSenderFactory): RustWorkerService => ({
    exec: async <T extends RustWorkerMethod>(method: T, ...args: RustWorkerParams<T>) => {
        const res = await sendMessage(
            messageFactory({
                type: WorkerMessageType.PASS_CORE_RPC,
                payload: { method, args },
            })
        );

        if (res.type === 'error') throw new Error(res.error);
        return res.result as RustWorkerResult<T>;
    },
});
