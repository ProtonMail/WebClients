import { parseUrl } from '@proton/pass/lib/urls/utils/parser';
import type { MaybeNull } from '@proton/pass/types/utils';
import { logger } from '@proton/pass/utils/logger';
import { promiseWithTimeout } from '@proton/shared/lib/helpers/promise';

import { sendSafariMessage } from './safari';

type RelatedOrigins = { origins: string[]; finalUrl?: string };
type RelatedOriginsNativeResponse = { body: string; status: number; finalUrl: string } | { error: string };

type FetchLimits = { signal?: AbortSignal; maxBytes?: number };

const browserWebauthnFetcher = async (url: string, limits: FetchLimits = {}): Promise<MaybeNull<RelatedOrigins>> => {
    const { signal, maxBytes } = limits;
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', ...(signal && { signal }) });
    if (!res.ok) return null;
    if (maxBytes && Number(res.headers.get('content-length') ?? 0) > maxBytes) return null;

    const json = await res.json();
    if (!Array.isArray(json.origins)) return null;

    return { origins: json.origins, finalUrl: res.url };
};

/** NOTE: Safari classifies extension-initiated fetches as `Sec-Fetch-Site: cross-site`,
 * which RPs running with Fetch-Metadata isolation policy reject (HTTP 400).
 * Route through the native host (`URLSession`), which sends no `Sec-Fetch-*`. */
const nativeWebauthnFetcher = async (url: string): Promise<MaybeNull<RelatedOrigins>> => {
    const raw = await sendSafariMessage<string>({ fetchRelatedOrigins: { url } });
    if (!raw) return null;

    const res = JSON.parse(raw) as RelatedOriginsNativeResponse;
    if ('error' in res || res.status < 200 || res.status >= 300) return null;

    const json = JSON.parse(res.body);
    if (!Array.isArray(json.origins)) return null;
    return { origins: json.origins, finalUrl: res.finalUrl };
};

/** Fetches `/.well-known/webauthn` when the RP ID doesn't match the request
 * origin. Per the WebAuthn spec, a relying party can authorize cross-origin
 * credential use by listing allowed origins in this well-known file. The rust
 * library calls this fetcher, and checks whether the request origin appears in
 * the returned `origins` array before permitting the operation. `finalUrl` is
 * forwarded so the library can validate the redirect chain.
 * Spec: https://www.w3.org/TR/webauthn-3/#sctn-related-origins */
const fetchWellKnown = (url: string, limits?: FetchLimits) =>
    BUILD_TARGET === 'safari' ? nativeWebauthnFetcher(url) : browserWebauthnFetcher(url, limits);

export const webauthnFetcher = async (url: string): Promise<RelatedOrigins> => {
    logger.info(`[WebAuthnFetcher] Fetching ${url} related origins`);

    const res = await fetchWellKnown(url).catch((err) => {
        logger.error(`[WebAuthnFetcher] Request failure`, err);
        return null;
    });

    return res ?? { origins: [] };
};

const RELATED_ORIGINS_TIMEOUT_MS = 3_000;
const RELATED_ORIGINS_MAX_BYTES = 64 * 1024;

/** Origins a domain lists in its `/.well-known/webauthn` file, for checks done
 * outside the passkey flow. A redirect to another domain is not trusted. */
export const fetchRelatedOrigins = async (domain: string): Promise<string[]> => {
    const { origins, finalUrl } = (await promiseWithTimeout({
        promise: fetchWellKnown(`https://${domain}/.well-known/webauthn`, {
            signal: AbortSignal.timeout(RELATED_ORIGINS_TIMEOUT_MS),
            maxBytes: RELATED_ORIGINS_MAX_BYTES,
        }),
        timeoutMs: RELATED_ORIGINS_TIMEOUT_MS,
    }).catch(() => null)) ?? { origins: [] };

    const redirectedAway =
        finalUrl !== undefined && (!finalUrl.startsWith('https://') || parseUrl(finalUrl).domain !== domain);
    return redirectedAway ? [] : origins;
};
