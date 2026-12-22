import { LumoApiClient } from '@proton/lumo-api-client/core/client';
import { HTTP_ERROR_CODES } from '@proton/shared/lib/errors';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { SCAM_CHECK_RESPONSE_FORMAT, buildScamCheckTurns } from './scamCheckPrompt';
import { parseScamCheckReply } from './scamCheckReply';
import type { ScamCheckInput, ScamCheckResult } from './scamCheckTypes';
import { ScamCheckReplyError } from './scamCheckTypes';

// The check sends no tools, so every text chunk comes encrypted and a clear or undecryptable one is a failure.
const scamCheckLumoClient = new LumoApiClient({
    enableSmoothing: false,
    enableU2LEncryption: true,
    requireEncryptedResponses: true,
});

// The client still resolves when the stream ends on one of these.
const FAILED_STREAM_CHUNK_TYPES = new Set<string>(['error', 'timeout', 'rejected', 'harmful', 'tool-error']);

// The user waits in a modal, so a 429 shows the busy screen at once instead of being retried.
const withoutTooManyRequestsRetry = (api: Api): Api => {
    return (args: object) => {
        return api({ ...args, ignoreHandler: [HTTP_ERROR_CODES.TOO_MANY_REQUESTS] });
    };
};

/**
 * Rejects with the AbortError on abort, the API error (with its `status`) on an HTTP failure, and a
 * `ScamCheckReplyError` on a failed stream or a reply that is not a valid verdict. A plaintext or undecryptable
 * reply rejects with the client's `UnencryptedResponseError` instead.
 */
export const runScamCheck = async (api: Api, input: ScamCheckInput, signal: AbortSignal): Promise<ScamCheckResult> => {
    let reply = '';
    let streamFailed = false;

    await scamCheckLumoClient.callAssistant(withoutTooManyRequestsRetry(api), buildScamCheckTurns(input), {
        signal,
        enableReasoning: false,
        modelTier: 'auto',
        responseFormat: SCAM_CHECK_RESPONSE_FORMAT,
        chunkCallback: (message) => {
            if (FAILED_STREAM_CHUNK_TYPES.has(message.type)) {
                streamFailed = true;
                return;
            }
            if (message.type === 'token_data' && message.target === 'message') {
                reply += message.content;
            }
        },
    });

    // The client ends an aborted call quietly rather than rejecting.
    signal.throwIfAborted();

    if (streamFailed) {
        throw new ScamCheckReplyError('The scam check stream failed');
    }

    return parseScamCheckReply(reply);
};
