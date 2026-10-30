import type { MockInstance, MockedFunction } from 'vitest';

import { logger } from '@proton/pass/utils/logger';

import { sendSafariMessage as sendSafari } from './safari';
import { fetchRelatedOrigins, webauthnFetcher } from './webauthn';

vi.mock('./safari');

const setBuildTarget = (value: string) => ((global as any).BUILD_TARGET = value);
const sendSafariMessage = sendSafari as MockedFunction<typeof sendSafari>;

const WELL_KNOWN = 'https://sub.proton.test/.well-known/webauthn';
const ORIGINS = ['https://www.proton.test', 'https://proton.test'];
const FETCH_OPTIONS = { credentials: 'omit', referrerPolicy: 'no-referrer' };

const fetchResponse = (url: string, json: unknown, status = 200) =>
    ({ ok: status === 200, status, url, headers: new Headers(), json: async () => json }) as unknown as Response;

const badJson = async () => {
    throw new SyntaxError('Unexpected token');
};

const nativeResponse = (body: unknown, finalUrl = WELL_KNOWN, status = 200) =>
    JSON.stringify({
        status,
        finalUrl,
        body: JSON.stringify(body),
    });

describe('webauthnFetcher', () => {
    let fetchSpy: MockInstance;

    beforeAll(() => {
        fetchSpy = vi.spyOn(globalThis, 'fetch');
    });

    afterAll(() => fetchSpy.mockRestore());

    beforeEach(() => {
        fetchSpy.mockReset();
        sendSafariMessage.mockReset();
        setBuildTarget('test');
    });

    describe('browser path (`browserWebauthnFetcher`)', () => {
        test('returns `origins` and `finalUrl` from a 2xx JSON response', async () => {
            fetchSpy.mockResolvedValueOnce(fetchResponse(WELL_KNOWN, { origins: ORIGINS }));
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: ORIGINS, finalUrl: WELL_KNOWN });
            expect(fetchSpy).toHaveBeenCalledWith(WELL_KNOWN, FETCH_OPTIONS);
            expect(sendSafariMessage).not.toHaveBeenCalled();
        });

        test('returns empty origins on a non-2xx response', async () => {
            fetchSpy.mockResolvedValueOnce(fetchResponse(WELL_KNOWN, {}, 400));
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: [] });
        });

        test('returns empty origins when the body is malformed', async () => {
            fetchSpy.mockResolvedValueOnce({ ok: true, url: WELL_KNOWN, json: badJson } as unknown as Response);
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: [] });
        });

        test('returns empty origins when `origins` is not an array', async () => {
            fetchSpy.mockResolvedValueOnce(fetchResponse(WELL_KNOWN, { origins: 'nope' }));
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: [] });
        });

        test('returns empty origins on network failure', async () => {
            fetchSpy.mockRejectedValueOnce(new TypeError('Failed to fetch'));
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: [] });
        });

        test('forwards the post-redirect `res.url` as finalUrl', async () => {
            const redirected = 'https://sub.proton.test/.well-known/webauthn?redirected';
            fetchSpy.mockResolvedValueOnce(fetchResponse(redirected, { origins: ORIGINS }));
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: ORIGINS, finalUrl: redirected });
        });
    });

    describe('native path (`nativeWebauthnFetcher`)', () => {
        beforeEach(() => setBuildTarget('safari'));

        test('routes through the native host and returns origins and finalUrl', async () => {
            sendSafariMessage.mockResolvedValue(nativeResponse({ origins: ORIGINS }));
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: ORIGINS, finalUrl: WELL_KNOWN });
            expect(sendSafariMessage).toHaveBeenCalledWith({ fetchRelatedOrigins: { url: WELL_KNOWN } });
            expect(fetchSpy).not.toHaveBeenCalled();
        });

        test('returns empty origins when the native host reports an error', async () => {
            sendSafariMessage.mockResolvedValue(JSON.stringify({ error: 'bad request' }));
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: [] });
        });

        test('returns empty origins on a non-2xx native responses', async () => {
            sendSafariMessage.mockResolvedValue(nativeResponse({ origins: ORIGINS }, WELL_KNOWN, 404));
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: [] });
        });

        test('returns empty origins when the bridge yields no response', async () => {
            sendSafariMessage.mockResolvedValue(undefined);
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: [] });
        });

        test('returns empty origins when the native body is not usable JSON', async () => {
            sendSafariMessage.mockResolvedValue(JSON.stringify({ status: 200, finalUrl: WELL_KNOWN, body: '!' }));
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: [] });
        });

        test('returns empty origins when native `origins` is not an array', async () => {
            sendSafariMessage.mockResolvedValue(nativeResponse({ origins: 'nope' }));
            await expect(webauthnFetcher(WELL_KNOWN)).resolves.toEqual({ origins: [] });
        });
    });
});

describe('fetchRelatedOrigins', () => {
    let fetchSpy: MockInstance;
    const FACEBOOK_WELL_KNOWN = 'https://facebook.com/.well-known/webauthn';

    beforeAll(() => {
        fetchSpy = vi.spyOn(globalThis, 'fetch');
    });

    afterAll(() => fetchSpy.mockRestore());

    beforeEach(() => {
        fetchSpy.mockReset();
        setBuildTarget('test');
    });

    test('should return the origins listed by the domain', async () => {
        fetchSpy.mockResolvedValue(fetchResponse(FACEBOOK_WELL_KNOWN, { origins: ORIGINS }));
        await expect(fetchRelatedOrigins('facebook.com')).resolves.toEqual(ORIGINS);
        expect(fetchSpy).toHaveBeenCalledWith(FACEBOOK_WELL_KNOWN, expect.objectContaining(FETCH_OPTIONS));
    });

    test('should accept a redirect within the same domain', async () => {
        fetchSpy.mockResolvedValue(
            fetchResponse('https://www.facebook.com/.well-known/webauthn', { origins: ORIGINS })
        );
        await expect(fetchRelatedOrigins('facebook.com')).resolves.toEqual(ORIGINS);
    });

    test('should ignore a redirect to http', async () => {
        fetchSpy.mockResolvedValue(fetchResponse('http://facebook.com/.well-known/webauthn', { origins: ORIGINS }));
        await expect(fetchRelatedOrigins('facebook.com')).resolves.toEqual([]);
    });

    test('should ignore a file larger than 64 KB', async () => {
        const response = fetchResponse(FACEBOOK_WELL_KNOWN, { origins: ORIGINS });
        Object.assign(response, { headers: new Headers({ 'content-length': String(65 * 1024) }) });
        fetchSpy.mockResolvedValue(response);

        await expect(fetchRelatedOrigins('facebook.com')).resolves.toEqual([]);
    });

    test('should cancel the request after 3 seconds', async () => {
        fetchSpy.mockResolvedValue(fetchResponse(FACEBOOK_WELL_KNOWN, { origins: ORIGINS }));
        await fetchRelatedOrigins('facebook.com');

        const [, options] = fetchSpy.mock.lastCall!;
        expect(options.signal).toBeInstanceOf(AbortSignal);
    });

    test('should ignore a redirect to another domain', async () => {
        fetchSpy.mockResolvedValue(fetchResponse('https://evil.com/.well-known/webauthn', { origins: ORIGINS }));
        await expect(fetchRelatedOrigins('facebook.com')).resolves.toEqual([]);
    });

    test('should return no origins when the request fails', async () => {
        fetchSpy.mockResolvedValue(fetchResponse(FACEBOOK_WELL_KNOWN, {}, 404));
        await expect(fetchRelatedOrigins('facebook.com')).resolves.toEqual([]);
    });

    test('should not log the domain', async () => {
        const info = vi.spyOn(logger, 'info');
        const error = vi.spyOn(logger, 'error');
        fetchSpy.mockRejectedValue(new Error('network'));

        await fetchRelatedOrigins('facebook.com');

        const logged = JSON.stringify([...info.mock.calls, ...error.mock.calls]);
        expect(logged).not.toContain('facebook');
    });

    test('should give up after 3 seconds', async () => {
        vi.useFakeTimers();
        fetchSpy.mockReturnValue(new Promise(() => {}));

        const origins = fetchRelatedOrigins('facebook.com');
        await vi.advanceTimersByTimeAsync(3_000);

        await expect(origins).resolves.toEqual([]);
        vi.useRealTimers();
    });
});
