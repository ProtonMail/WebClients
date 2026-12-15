/**
 * Framework-agnostic entry for using Lumo outside the Proton web apps (e.g. the proton.me
 * websites). It runs on `fetch`, sets up the crypto it needs on first use, and turns the
 * stream into a small set of events.
 */
import { CryptoProxy } from '@protontech/crypto';

import { LumoApiClient } from './core/client';
import { getTerminalTypeFromApiError } from './core/generation-terminal';
export { convertRefTokensToSpans } from './core/citations';
import { parseSearchResults } from './core/search-results';
import { Role, type Turn } from './core/types';
import { createFetchApi } from './web/fetch-api';
import type { LumoWebClient, LumoWebClientOptions, LumoWebFailure, LumoWebTurn } from './web/types';

export type * from './web/types';

let cryptoReady: Promise<void> | undefined;

/** Runs OpenPGP on the main thread: it only encrypts one small key per request. */
const initCrypto = () => {
    cryptoReady ??= import('@protontech/crypto/proxy/endpoint/api.ts').then(({ Api: CryptoApi }) => {
        CryptoApi.init({});
        CryptoProxy.setEndpoint(new CryptoApi(), (endpoint) => endpoint.clearKeyStore());
    });
    return cryptoReady;
};

/**
 * Failure of a request that ended before its stream: the terminal code of the error body, or
 * `rejected` when the API is over capacity (429, 503), so sites can say that Lumo is busy.
 */
const getFailureReason = (error: unknown): LumoWebFailure => {
    const terminal = getTerminalTypeFromApiError(error);
    if (terminal) {
        return terminal;
    }
    const status = (error as { status?: unknown } | null)?.status;
    return status === 429 || status === 503 ? 'rejected' : 'error';
};

const ROLES: Record<LumoWebTurn['role'], Role> = {
    system: Role.System,
    user: Role.User,
    assistant: Role.Assistant,
};

const parseQuestions = (content: string): string[] => {
    try {
        const questions = JSON.parse(content);
        return Array.isArray(questions) ? questions.filter((q): q is string => typeof q === 'string') : [];
    } catch {
        return [];
    }
};

export const createLumoWebClient = ({
    baseUrl,
    getHeaders,
    tools = ['proton_info'],
    encrypt = true,
    suggestQuestions = true,
    fetch,
}: LumoWebClientOptions): LumoWebClient => {
    const api = createFetchApi({ baseUrl, getHeaders, fetch });
    const client = new LumoApiClient({ enableU2LEncryption: encrypt, externalTools: tools });

    const ask: LumoWebClient['ask'] = async (turns, { onEvent, signal }) => {
        if (encrypt) {
            await initCrypto();
        }

        const toolNames = new Map<string, string>();
        let failed = false;
        const fail = (reason: LumoWebFailure) => {
            failed = true;
            onEvent({ type: 'error', reason });
        };

        const wireTurns: Turn[] = [
            ...turns.map((turn) => ({ role: ROLES[turn.role], content: turn.content })),
            { role: Role.Assistant, content: '' },
        ];

        try {
            await client.callAssistant(api, wireTurns, {
                signal,
                enableExternalTools: tools.length > 0,
                enableSuggestedQuestions: suggestQuestions,
                chunkCallback: (message) => {
                    switch (message.type) {
                        case 'queued':
                            onEvent({ type: 'queued' });
                            break;
                        case 'token_data':
                            if (message.target === 'message') {
                                onEvent({ type: 'token', content: message.content });
                            } else if (message.target === 'suggested_questions') {
                                onEvent({ type: 'suggested_questions', questions: parseQuestions(message.content) });
                            }
                            break;
                        case 'server_tool_call':
                            toolNames.set(message.call_id, message.name);
                            onEvent({
                                type: 'tool_call',
                                callId: message.call_id,
                                name: message.name,
                                arguments: message.arguments,
                            });
                            break;
                        case 'server_tool_result':
                            onEvent({
                                type: 'tool_result',
                                callId: message.call_id,
                                name: toolNames.get(message.call_id),
                                sources: parseSearchResults(message.content)?.results ?? [],
                                content: message.content,
                            });
                            break;
                        case 'timeout':
                        case 'rejected':
                        case 'harmful':
                        case 'error':
                            fail(message.type);
                            break;
                    }
                },
            });
        } catch (error) {
            if (signal?.aborted) {
                return;
            }
            if (!failed) {
                fail(getFailureReason(error));
            }
            console.warn('[Lumo] Generation failed', error);
            return;
        }

        if (!failed) {
            onEvent({ type: 'done' });
        }
    };

    return { ask };
};
