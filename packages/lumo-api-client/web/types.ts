/**
 * Public types of the `web` entry. Self-contained on purpose: the published bundle must not
 * reference `@proton/*` workspace types.
 */

export type LumoWebServerTool = 'proton_info' | 'web_search' | 'web_extract' | 'weather' | 'stock' | 'cryptocurrency';

export type LumoWebHeaders = Record<string, string>;

/** `fetch`-like transport. Receives the API path (e.g. `/ai/v1/chat/completions`) prefixed with `baseUrl`. */
export type LumoWebFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface LumoWebClientOptions {
    /** Base URL of the Proton API, e.g. `https://proton.me/api`. Defaults to `''`, for a custom `fetch`. */
    baseUrl?: string;
    /** Session headers (`x-pm-uid`, `Authorization`, `x-pm-appversion`…), read before each request. */
    getHeaders?: () => LumoWebHeaders | Promise<LumoWebHeaders>;
    /** Server tools the model may use. Defaults to `['proton_info']`. */
    tools?: LumoWebServerTool[];
    /** Encrypt the conversation end to end with the Lumo key. Defaults to `true`. */
    encrypt?: boolean;
    /** Ask for follow-up question suggestions after the answer. Defaults to `true`. */
    suggestQuestions?: boolean;
    /** Replaces the global `fetch`, e.g. to reuse a site's own API client and session. */
    fetch?: LumoWebFetch;
}

export interface LumoWebTurn {
    role: 'system' | 'user' | 'assistant';
    content: string;
}

export interface LumoWebSource {
    title: string;
    url: string;
    description: string;
    snippets?: string[];
    ref?: number;
}

export type LumoWebFailure = 'timeout' | 'rejected' | 'harmful' | 'error';

export type LumoWebEvent =
    | { type: 'queued' }
    | { type: 'token'; content: string }
    | { type: 'tool_call'; callId: string; name: string; arguments?: string }
    | { type: 'tool_result'; callId: string; name?: string; sources: LumoWebSource[]; content: string }
    | { type: 'suggested_questions'; questions: string[] }
    | { type: 'done' }
    | { type: 'error'; reason: LumoWebFailure };

export interface LumoWebAskOptions {
    onEvent: (event: LumoWebEvent) => void;
    signal?: AbortSignal;
}

export interface LumoWebClient {
    /** Streams the assistant's reply to `turns` through `onEvent`. Resolves when the reply ends. */
    ask: (turns: LumoWebTurn[], options: LumoWebAskOptions) => Promise<void>;
}
