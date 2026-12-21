import { LumoApiClient } from '@proton/lumo-api-client/core/client';
import type { AssistantCallOptions, ResponseFormat, Turn } from '@proton/lumo-api-client/core/types';
import { HTTP_ERROR_CODES } from '@proton/shared/lib/errors';
import { isProduction } from '@proton/shared/lib/helpers/sentry';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { whenCryptoReady } from './cryptoReady';
import { removeInvisibleCharacters } from './invisibleCharacters';
import type { Usage } from './usage';

/**
 * Every request uses Lumo Preview, which also reads images natively, but the APIs name it differently.
 * translate.proton.me's API serves it as `lumo-max`, and answers `lumo-preview` with another, weaker model.
 * lumo.proton.me's API, which development servers go through, serves it as `lumo-preview`. (Seen from the model id each
 * stream reports, 2026-12-18.) Once both APIs name it the same, this is `lumo-preview` everywhere again.
 */
export const MODEL_TIER: NonNullable<AssistantCallOptions['modelTier']> = isProduction(self.location.host)
    ? 'lumo-max'
    : 'lumo-preview';

// U2L encryption on: prompts and images are encrypted for the Lumo backend before they leave the browser.
// Answers have to come encrypted too: a text chunk sent in clear, or one that fails to decrypt, ends the request
// with an error instead of being shown or silently dropped.
// A line of the stream carries one encrypted chunk of a few tokens, so a million characters is far more than any
// line Translate receives (it asks for no images or tools); the limit only stops a line that never ends.
const client = new LumoApiClient({
    enableU2LEncryption: true,
    requireEncryptedResponses: true,
    maxResponseLineLength: 1_000_000,
});

interface CompleteOptions {
    usage: Usage;
    characters: number;
    signal?: AbortSignal;
    /** Called with the whole output received so far, on every streamed chunk. */
    onProgress?: (raw: string) => void;
    onModel?: (model: string) => void;
    responseFormat?: ResponseFormat;
    /**
     * Lets the model reason before it answers: fewer mistakes of meaning, at several times the time. Asked for in any
     * mode, on a plan that includes careful translation (see `useCare`).
     */
    isCareful?: boolean;
}

/**
 * The most output one request may stream before it is cut off, for a prompt of `promptLength` characters.
 *
 * The largest answer the app asks for is the variations one: the translation repeated in up to four alternatives,
 * plus a summary and notes, as JSON. The prompt contains the source and the translation, so an answer is assumed to
 * stay within 8 times the prompt's length; the fixed 50,000 characters cover the instructions and JSON around a
 * short text. A normal answer stays far below this: the limit only stops a server that keeps streaming.
 */
const getMaxOutputLength = (promptLength: number) => 8 * promptLength + 50_000;

/**
 * Lumo's requests through `api`, without its retries on "too many requests". It retries a 429 up to 5 times, also one
 * without `Retry-After` as when no Lumo server is free, which takes the server some 12s each: a minute of spinner
 * before the app can show what happened.
 */
const withoutRetries =
    (api: Api): Api =>
    (options: object) =>
        api({ ...options, ignoreHandler: [HTTP_ERROR_CODES.TOO_MANY_REQUESTS] });

class OutputTooLongError extends Error {
    constructor() {
        super('The answer was longer than any answer to this request can be');
        this.name = 'OutputTooLongError';
    }
}

/**
 * The stream ended before the server's terminal marker: the connection closed or the server stopped. What arrived is
 * part of an answer at most, so it is never used as one. Asked again like a broken connection (`retryRequest.ts`).
 */
export class IncompleteAnswerError extends Error {
    constructor() {
        super('The answer ended before it was complete');
        this.name = 'IncompleteAnswerError';
    }
}

/** The server ended the answer with a failure of its own: an error, a timeout, or a refusal. Not asked again. */
export class FailedAnswerError extends Error {
    constructor(readonly kind: string) {
        super(`The answer failed: ${kind}`);
        this.name = 'FailedAnswerError';
    }
}

const FAILURES = new Set(['error', 'timeout', 'rejected', 'harmful', 'tool-error']);

/**
 * Sends one user turn to the Lumo chat endpoint, with tools off and reasoning off unless a careful translation is asked
 * for, and returns the output. What the model reasons is not part of the output.
 *
 * Invisible characters are removed from the prompt and from the output (see `invisibleCharacters.ts`): every
 * request goes through here, so text from the user, from files and from the model is covered in one place.
 */
export const complete = async (
    api: Api,
    turn: Turn,
    { usage, characters, signal, onProgress, onModel, responseFormat, isCareful = false }: CompleteOptions
) => {
    const content = turn.content === undefined ? undefined : removeInvisibleCharacters(turn.content);
    const maxOutputLength = getMaxOutputLength(content?.length ?? 0);
    // The request stops when the output is too long, along with the caller's own signal.
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    if (signal?.aborted) {
        abort();
    }
    signal?.addEventListener('abort', abort);

    let raw = '';
    let tooLong = false;
    let failure: string | undefined;
    let isComplete = false;
    try {
        // Encryption needs the crypto worker, which a visitor's page doesn't wait for (see `cryptoReady.ts`).
        await whenCryptoReady();
        const result = await client.callAssistant(withoutRetries(api), [{ ...turn, content }], {
            enableExternalTools: false,
            enableReasoning: isCareful,
            modelTier: MODEL_TIER,
            responseFormat,
            translate: { kind: usage.kind, id: usage.id, characters },
            signal: controller.signal,
            chunkCallback: async (message) => {
                if (tooLong || failure) {
                    return;
                }
                if (FAILURES.has(message.type)) {
                    failure = message.type;
                    return;
                }
                if (message.type === 'model' && message.target === 'message') {
                    onModel?.(message.model);
                    return;
                }
                if (message.type !== 'token_data' || message.target !== 'message') {
                    return;
                }
                raw += message.content;
                if (raw.length > maxOutputLength) {
                    tooLong = true;
                    controller.abort();
                    return;
                }
                onProgress?.(removeInvisibleCharacters(raw));
            },
        });
        isComplete = result.isComplete === true;
    } catch (error) {
        if (!tooLong) {
            throw error;
        }
    } finally {
        signal?.removeEventListener('abort', abort);
    }
    if (tooLong) {
        throw new OutputTooLongError();
    }
    if (failure) {
        throw new FailedAnswerError(failure);
    }
    // Stopped by the caller, who ignores what comes back: as before, what arrived.
    if (!isComplete && !signal?.aborted) {
        throw new IncompleteAnswerError();
    }
    return removeInvisibleCharacters(raw);
};
