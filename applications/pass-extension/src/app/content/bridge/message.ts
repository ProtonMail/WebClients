import { waitForPageReady, waitForPageVisible } from '@proton/pass/utils/dom/state';
import { type Awaiter, awaiter } from '@proton/pass/utils/fp/promises';
import { error, throwError } from '@proton/pass/utils/fp/throw';
import { uniqueId } from '@proton/pass/utils/string/unique-id';

import type { MessageFailure } from '../../../types/messages';
import { CLIENT_SCRIPT_READY_EVENT } from '../constants.static';
import { ALLOWED_MESSAGES, BRIDGE_ABORT, BRIDGE_DISCONNECT, BRIDGE_REQUEST, BRIDGE_RESPONSE } from './constants';
import type {
    AbstractBridgeMessage,
    BridgeMessage,
    BridgeMessageType,
    BridgeRequest,
    BridgeResponse,
    BridgeWorkerResponse,
} from './types';

type BridgeState = { connected: boolean; ready: Awaiter<void> };
export const BRIDGE_INIT_TIMEOUT = 5_000;

export const createBridgeAbortSignal = (token: string) => ({ token, type: BRIDGE_ABORT });
export const createBridgeDisconnectSignal = () => ({ type: BRIDGE_DISCONNECT });
export const createBridgeResponse = <T extends BridgeMessageType>(
    response: BridgeWorkerResponse<BridgeMessage<T>> | MessageFailure,
    token: string
): BridgeResponse<T> => ({ response, token, type: BRIDGE_RESPONSE });

export const messageValidator =
    <T extends string>(type: T) =>
    <R extends AbstractBridgeMessage<T>>(token?: string) =>
    (data: any): data is R =>
        typeof data === 'object' && data?.token === token && data?.type === type;

export const isBridgeAbortSignal = messageValidator(BRIDGE_ABORT);
export const isBridgeDisconnectSignal = messageValidator(BRIDGE_DISCONNECT);
export const isBridgeResponse = messageValidator(BRIDGE_RESPONSE);

export const isBridgeRequest = (data: any): data is BridgeRequest =>
    typeof data === 'object' &&
    typeof data?.token === 'string' &&
    data?.type === BRIDGE_REQUEST &&
    ALLOWED_MESSAGES.includes(data?.request?.type);

export const createMessageBridge = () => {
    const state: BridgeState = { connected: true, ready: awaiter<void>() };

    const onClientScriptReady = (event: MessageEvent) => {
        if (event.data?.type === CLIENT_SCRIPT_READY_EVENT) {
            state.ready.resolve();
            window.removeEventListener('message', onClientScriptReady);
        }
    };

    /** The bridge is created in the MAIN world on `document_start`, while
     * the content script is injected on `document_end` and only starts once
     * the page is visible. As such, we wait for the page to be ready and
     * visible before starting a timeout which prevents indefinite waiting
     * in case of a stale script. */
    const init = () => {
        window.addEventListener('message', onClientScriptReady);

        waitForPageReady()
            .catch(() => {
                state.connected = false;
                throwError({ name: 'BridgeDisconnected' });
            })
            .then(waitForPageVisible)
            .then(() => {
                const initTimeout = awaiter<void>();
                const timer = setTimeout(
                    () => initTimeout.reject(error({ name: 'BridgeTimeout' })),
                    BRIDGE_INIT_TIMEOUT
                );

                return Promise.race([
                    initTimeout,
                    state.ready.then(() => {
                        clearTimeout(timer);
                        initTimeout.resolve();
                    }),
                ]);
            })
            .catch(state.ready.reject);
    };

    const sendMessage = async <T extends BridgeMessageType>(
        request: BridgeMessage<T>,
        options?: { timeout?: number; signal?: AbortSignal }
    ): Promise<BridgeWorkerResponse<BridgeMessage<T>> | MessageFailure> => {
        const token = uniqueId(16);
        const message: BridgeRequest<T> = { request, token, type: BRIDGE_REQUEST };
        const response = awaiter<BridgeWorkerResponse<BridgeMessage<T>> | MessageFailure>();

        const abort = () => window.postMessage(createBridgeAbortSignal(token));
        options?.signal?.addEventListener('abort', abort);

        const timer = options?.timeout ? setTimeout(abort, options.timeout) : undefined;

        const handleMessage = ({ data }: MessageEvent<any>) => {
            if (isBridgeResponse<BridgeResponse<T>>(token)(data)) response.resolve(data.response);
            if (isBridgeAbortSignal(token)(data)) response.reject(error({ name: 'BridgeAbort' }));
            if (isBridgeDisconnectSignal()(data)) {
                state.connected = false;
                response.reject(error({ name: 'BridgeDisconnected' }));
            }
        };

        try {
            window.addEventListener('message', handleMessage);
            await Promise.race([state.connected ? state.ready : throwError({ name: 'BridgeDisconnected' }), response]);
            window.postMessage(message);
            return await response;
        } catch (err: unknown) {
            return {
                type: 'error',
                ...(err instanceof Error ? { error: err.name, message: err.message } : { error: 'UnknownError' }),
            };
        } finally {
            window.removeEventListener('message', handleMessage);
            options?.signal?.removeEventListener('abort', abort);
            clearTimeout(timer);
        }
    };

    return {
        init,
        getState: () => state,
        sendMessage,
    };
};
