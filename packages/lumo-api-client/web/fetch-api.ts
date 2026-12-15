import type { Api } from '@proton/shared/lib/interfaces/Api';

import type { LumoWebFetch, LumoWebHeaders } from './types';

interface FetchApiOptions {
    baseUrl?: string;
    getHeaders?: () => LumoWebHeaders | Promise<LumoWebHeaders>;
    fetch?: LumoWebFetch;
}

interface ApiRequest {
    url: string;
    method?: string;
    data?: unknown;
    headers?: LumoWebHeaders;
    signal?: AbortSignal;
    output?: 'json' | 'stream' | 'raw';
    /** Time to response headers, in milliseconds. */
    timeout?: number;
}

/** Error shaped like the ones thrown by `@proton/shared`'s api, so `getApiError` can read it. */
class FetchApiError extends Error {
    constructor(
        readonly status: number,
        readonly data: { Code?: number; Error?: string } | undefined
    ) {
        super(data?.Error || `Request failed with status ${status}`);
        this.name = 'FetchApiError';
    }
}

const withTimeout = (signal: AbortSignal | undefined, timeout: number | undefined) => {
    const controller = new AbortController();
    const abort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) {
        abort();
    }
    const timer =
        timeout === undefined
            ? undefined
            : setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), timeout);
    return {
        signal: controller.signal,
        clear: () => clearTimeout(timer),
    };
};

/**
 * Minimal implementation of the Proton `Api` call signature on top of `fetch`, covering what the
 * Lumo client uses: JSON requests and streamed responses.
 */
export const createFetchApi = ({ baseUrl = '', getHeaders, fetch: fetchImpl = fetch }: FetchApiOptions): Api => {
    const base = baseUrl.replace(/\/+$/, '');

    const call = async ({ url, method = 'get', data, headers, signal, output = 'json', timeout }: ApiRequest) => {
        const timed = withTimeout(signal, timeout);
        try {
            const response = await fetchImpl(`${base}/${url.replace(/^\/+/, '')}`, {
                method: method.toUpperCase(),
                headers: {
                    accept: 'application/vnd.protonmail.v1+json',
                    ...(data === undefined ? {} : { 'content-type': 'application/json;charset=utf-8' }),
                    ...(await getHeaders?.()),
                    ...headers,
                },
                body: data === undefined ? undefined : JSON.stringify(data),
                signal: timed.signal,
                credentials: 'include',
            });
            if (!response.ok) {
                const body = await response.json().catch(() => undefined);
                throw new FetchApiError(response.status, body);
            }
            if (output === 'stream') {
                return response.body;
            }
            if (output === 'raw') {
                return response;
            }
            return await response.json();
        } finally {
            timed.clear();
        }
    };

    return call as unknown as Api;
};
