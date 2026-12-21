import type { MockInstance, MockedObject } from 'vitest';

import { parseUrl } from '@proton/pass/lib/urls/utils/parser';
import type { ProxiedSettings } from '@proton/pass/store/reducers/settings';
import { PassFeature } from '@proton/pass/types/api/features';
import { AppStatus } from '@proton/pass/types/worker/state';
import { uniqueId } from '@proton/pass/utils/string/unique-id';

import browser, { clearBrowserMocks } from '../../../../__mocks__/webextension-polyfill';
import { WorkerMessageType } from '../../../../types/messages';
import { BRIDGE_REQUEST } from '../../bridge/constants';
import { createBridgeAbortSignal, createBridgeResponse } from '../../bridge/message';
import type { BridgeRequest } from '../../bridge/types';
import { InlineToastAction } from '../../constants.runtime';
import { CSContext } from '../../context/context';
import type { CSContextState, CSFeatures, ContentScriptContext } from '../../context/types';
import type { InlineToastHandler } from '../inline/toast/toast.abstract';
import { PasskeyServiceError } from './passkey.errors';
import { type PasskeyService, createPasskeyService } from './passkey.service';

const expectPasskeyError = async (fn: () => Promise<void>, allowNativeWebAuthn: boolean) => {
    try {
        await fn();
        throw new Error('Expected PasskeyError to be thrown');
    } catch (error) {
        expect(error).toBeInstanceOf(PasskeyServiceError);
        expect(error).toMatchObject({ allowNativeWebAuthn });
    }
};

describe('PasskeyService', () => {
    let service: PasskeyService;
    let postMessage: MockInstance;
    let context: MockedObject<ContentScriptContext>;
    let toast: InlineToastHandler;
    let settings: ProxiedSettings;
    let features: Record<CSFeatures, boolean>;
    let state: CSContextState;

    beforeEach(() => {
        postMessage = vi.spyOn(window, 'postMessage').mockImplementation(() => {});
        service = createPasskeyService();

        vi.useFakeTimers();

        browser.runtime.sendMessage.mockImplementation(async () => ({
            type: 'success',
            passkeys: [{ id: 'test-passkey' }],
        }));

        toast = { open: vi.fn(), close: vi.fn() } as any;
        settings = { passkeys: { get: true, create: true } } as any;
        features = { Passkeys: true } as any;

        context = {
            getState: () => state,
            getSettings: () => settings,
            getFeatures: () => features,
            getFeatureFlags: () => ({}),
            getExtensionContext: () => ({ frameUrl: parseUrl('https://localhost/') }),
            service: { inline: { toast: toast } },
        } as any;

        state = { ready: true, status: AppStatus.READY, stale: false } as any;
        CSContext.set(context);
    });

    afterEach(() => {
        postMessage.mockRestore();
        CSContext.clear();
        vi.clearAllTimers();
        vi.useRealTimers();
        vi.clearAllMocks();
        clearBrowserMocks();
    });

    describe('PasskeyService::abort', () => {
        test('should noop when no `requestToken` is set', () => {
            service.abort(null, false);
            expect(postMessage).not.toHaveBeenCalled();
            expect(service.state.get('requestToken')).toBeNull();
        });

        test('should post abort signal when `allowNativeWebAuthn` is `false`', () => {
            const token = uniqueId();
            service.state.set('requestToken', token);
            service.abort(token, false);
            expect(postMessage).toHaveBeenCalledWith(createBridgeAbortSignal(token));
        });

        test('should post success response when `allowNativeWebAuthn` is `true`', () => {
            const token = uniqueId();
            const expected = createBridgeResponse({ type: 'success', intercept: false }, token);
            service.state.set('requestToken', token);
            service.abort(token, true);
            expect(postMessage).toHaveBeenCalledWith(expected);
        });
    });

    describe('PasskeyService::approve', () => {
        test('should abort existing request and set new token', async () => {
            const prevToken = uniqueId();
            const nextToken = uniqueId();
            service.state.set('requestToken', prevToken);

            const approval = service.approve(nextToken, () => true);
            expect(postMessage).toHaveBeenCalledWith(createBridgeAbortSignal(prevToken));
            expect(service.state.get('requestToken')).toBe(nextToken);

            await vi.advanceTimersByTimeAsync(50);
            await expect(approval).resolves.toBeUndefined();
        });

        test('should wait for context ready', async () => {
            state.ready = false;
            const approval = service.approve(uniqueId(), () => true);
            await vi.advanceTimersByTimeAsync(50);

            state.ready = true;
            await vi.advanceTimersByTimeAsync(50);
            await expect(approval).resolves.toBeUndefined();
        });

        test('should throw `PasskeyServiceError` when context is cleared', async () => {
            CSContext.clear();
            await expectPasskeyError(() => service.approve(uniqueId(), () => true), true);
        });

        test('should throw `PasskeyServiceError` when context is stale', async () => {
            state.stale = true;
            await expectPasskeyError(() => service.approve(uniqueId(), () => true), true);
        });

        test('should throw `PasskeyServiceError` when no session is available', async () => {
            state.status = AppStatus.UNAUTHORIZED;
            state.ready = true;
            await expectPasskeyError(() => service.approve(uniqueId(), () => true), true);
        });

        test('should throw `PasskeyServiceError` when allow function returns false', async () => {
            state.status = AppStatus.READY;
            state.ready = true;
            await expectPasskeyError(() => service.approve(uniqueId(), () => false), true);
        });

        test('should throw `PasskeyServiceError` when token is mutated during approval', async () => {
            state.ready = false;

            await expectPasskeyError(
                async () =>
                    new Promise(async (_, rej) => {
                        service.approve(uniqueId(), () => true).catch(rej);
                        service.state.set('requestToken', uniqueId());
                        await vi.advanceTimersByTimeAsync(50);
                    }),
                false
            );
        });
    });

    describe('PasskeyService::onBridgeRequest', () => {
        const createPasskeyCreateRequest = (
            token: string = uniqueId()
        ): BridgeRequest<WorkerMessageType.PASSKEY_CREATE> => ({
            type: BRIDGE_REQUEST,
            token,
            request: {
                type: WorkerMessageType.PASSKEY_CREATE,
                payload: { request: 'test-challenge' },
            },
        });

        const createPasskeyGetRequest = (
            token: string = uniqueId(),
            rpId?: string
        ): BridgeRequest<WorkerMessageType.PASSKEY_GET> => ({
            type: BRIDGE_REQUEST,
            token,
            request: {
                type: WorkerMessageType.PASSKEY_GET,
                payload: {
                    request: JSON.stringify({
                        challenge: 'test-challenge',
                        rpId,
                        allowCredentials: [{ id: 'test-cred-id' }],
                    }),
                },
            },
        });

        const getPasskeyQueryPayload = () =>
            browser.runtime.sendMessage.mock.calls
                .map(([, message]) => message)
                .find((message) => message.type === WorkerMessageType.PASSKEY_QUERY)?.payload;

        const createPasskeyInterceptRequest = (
            token: string = uniqueId(),
            reason: string = 'conditionalMediationAvailable'
        ): BridgeRequest<WorkerMessageType.PASSKEY_INTERCEPT> => ({
            type: BRIDGE_REQUEST,
            token,
            request: { type: WorkerMessageType.PASSKEY_INTERCEPT, payload: { reason } },
        });

        describe('PASSKEY_CREATE handler', () => {
            test('should open toast with underlying request', async () => {
                const token = uniqueId();
                const req = createPasskeyCreateRequest(token);
                await service.handler(req);

                expect(toast.open).toHaveBeenCalledWith({
                    action: InlineToastAction.PASSKEY_CREATE,
                    domain: 'localhost',
                    request: 'test-challenge',
                    token,
                });
            });

            test('should include defaultItemName when PassAutosaveSiteName is enabled', async () => {
                const meta = document.createElement('meta');
                meta.setAttribute('property', 'og:site_name');
                meta.setAttribute('content', 'Netflix');
                document.head.appendChild(meta);

                (context as any).getFeatureFlags = () => ({ [PassFeature.PassAutosaveSiteName]: true });
                (context as any).getExtensionContext = () => ({ frameUrl: parseUrl('https://www.netflix.com/') });

                const token = uniqueId();
                await service.handler(createPasskeyCreateRequest(token));

                expect(toast.open).toHaveBeenCalledWith({
                    action: InlineToastAction.PASSKEY_CREATE,
                    domain: 'localhost',
                    request: 'test-challenge',
                    token,
                    defaultItemName: 'Netflix',
                });

                meta.remove();
            });

            test('should abort when passkey creation is disabled', async () => {
                settings.passkeys.create = false;

                const token = uniqueId();
                const req = createPasskeyCreateRequest(token);
                const res = createBridgeResponse({ type: 'success', intercept: false }, token);
                await service.handler(req);

                expect(postMessage).toHaveBeenCalledWith(res);
                expect(toast.open).not.toHaveBeenCalled();
            });

            test('should abort when feature is disabled', async () => {
                features.Passkeys = false;

                const token = uniqueId();
                const req = createPasskeyCreateRequest(token);
                const res = createBridgeResponse({ type: 'success', intercept: false }, token);
                await service.handler(req);

                expect(postMessage).toHaveBeenCalledWith(res);
                expect(toast.open).not.toHaveBeenCalled();
            });

            test('should block rapid requests within rate limit window', async () => {
                const token1 = uniqueId();
                const token2 = uniqueId();
                const token3 = uniqueId();

                await Promise.all([
                    service.handler(createPasskeyCreateRequest(token1)),
                    service.handler(createPasskeyCreateRequest(token2)),
                    service.handler(createPasskeyCreateRequest(token3)),
                ]);

                expect(service.state.get('requestToken')).toBe(null);
                expect(postMessage).toHaveBeenCalledWith(createBridgeAbortSignal(token1));
                expect(postMessage).toHaveBeenCalledWith(createBridgeAbortSignal(token2));
                expect(postMessage).toHaveBeenCalledWith(createBridgeAbortSignal(token3));
            });

            test('should allow requests after rate limit window', async () => {
                const token1 = uniqueId();
                const token2 = uniqueId();

                await service.handler(createPasskeyCreateRequest(token1));
                vi.advanceTimersByTime(500);

                await service.handler(createPasskeyCreateRequest(token2));
                expect(service.state.get('requestToken')).toBe(token2);
            });
        });

        describe('PASSKEY_GET handler', () => {
            test('should query passkeys and open toast with results', async () => {
                const token = uniqueId();
                const req = createPasskeyGetRequest(token);
                await service.handler(req);

                expect(toast.open).toHaveBeenCalledWith({
                    action: InlineToastAction.PASSKEY_GET,
                    domain: 'localhost',
                    passkeys: [{ id: 'test-passkey' }],
                    request: req.request.payload.request,
                    token,
                });
            });

            test('should query passkeys for the relying party of the request', async () => {
                await service.handler(createPasskeyGetRequest(uniqueId(), 'example.com'));
                expect(getPasskeyQueryPayload()).toMatchObject({ domain: 'localhost', rpId: 'example.com' });
            });

            test('should query passkeys for the page hostname when the request has no relying party', async () => {
                await service.handler(createPasskeyGetRequest());
                expect(getPasskeyQueryPayload()).toMatchObject({ domain: 'localhost', rpId: 'localhost' });
            });

            test('should abort when passkey retrieval is disabled', async () => {
                settings.passkeys.get = false;

                const token = uniqueId();
                const req = createPasskeyGetRequest(token);
                const res = createBridgeResponse({ type: 'success', intercept: false }, token);
                await service.handler(req);

                expect(postMessage).toHaveBeenCalledWith(res);
                expect(toast.open).not.toHaveBeenCalled();
            });

            test('should abort when feature is disabled', async () => {
                features.Passkeys = false;

                const token = uniqueId();
                const req = createPasskeyGetRequest(token);
                const res = createBridgeResponse({ type: 'success', intercept: false }, token);
                await service.handler(req);

                expect(postMessage).toHaveBeenCalledWith(res);
                expect(toast.open).not.toHaveBeenCalled();
            });

            test('should abort when no passkeys are found', async () => {
                browser.runtime.sendMessage.mockImplementation(async () => ({ type: 'success', passkeys: [] }));

                const token = uniqueId();
                const req = createPasskeyGetRequest(token);
                const res = createBridgeResponse({ type: 'success', intercept: false }, token);
                await service.handler(req);

                expect(postMessage).toHaveBeenCalledWith(res);
                expect(toast.open).not.toHaveBeenCalled();
            });

            test('should block rapid requests within rate limit window', async () => {
                const token1 = uniqueId();
                const token2 = uniqueId();
                const token3 = uniqueId();

                await Promise.all([
                    service.handler(createPasskeyGetRequest(token1)),
                    service.handler(createPasskeyGetRequest(token2)),
                    service.handler(createPasskeyGetRequest(token3)),
                ]);

                expect(service.state.get('requestToken')).toBe(null);
                expect(postMessage).toHaveBeenCalledWith(createBridgeAbortSignal(token1));
                expect(postMessage).toHaveBeenCalledWith(createBridgeAbortSignal(token2));
                expect(postMessage).toHaveBeenCalledWith(createBridgeAbortSignal(token3));
            });

            test('should not open toast if request token invalidated during processing', async () => {
                const token = uniqueId();
                const req = createPasskeyGetRequest(token);

                browser.runtime.sendMessage.mockImplementation(async () => {
                    service.state.set('requestToken', uniqueId());
                    return { type: 'success', passkeys: [] };
                });

                await service.handler(req);
                expect(toast.open).not.toHaveBeenCalled();
                expect(postMessage).toHaveBeenCalledWith(createBridgeAbortSignal(token));
            });

            test('should handle query errors gracefully', async () => {
                browser.runtime.sendMessage.mockImplementation(async () => ({ type: 'error', error: 'Test' }));

                const token = uniqueId();
                const req = createPasskeyGetRequest(token);
                const res = createBridgeResponse({ type: 'success', intercept: false }, token);
                await service.handler(req);

                expect(postMessage).toHaveBeenCalledWith(res);
                expect(toast.open).not.toHaveBeenCalled();
            });
        });

        describe('PASSKEY_INTERCEPT handler', () => {
            test('should respond with `intercept: true` when passkey operations enabled', async () => {
                const token = uniqueId();
                const req = createPasskeyInterceptRequest(token);
                const res = createBridgeResponse({ type: 'success', intercept: true }, token);
                await service.handler(req);

                expect(postMessage).toHaveBeenCalledWith(res);
            });

            test('should respond with `intercept: true` when only get is enabled', async () => {
                settings.passkeys.get = true;
                settings.passkeys.create = false;

                const token = uniqueId();
                const req = createPasskeyInterceptRequest(token);
                const res = createBridgeResponse({ type: 'success', intercept: true }, token);
                await service.handler(req);

                expect(postMessage).toHaveBeenCalledWith(res);
            });

            test('should respond with `intercept: true` when only create is enabled', async () => {
                settings.passkeys.get = false;
                settings.passkeys.create = true;

                const token = uniqueId();
                const req = createPasskeyInterceptRequest(token);
                const res = createBridgeResponse({ type: 'success', intercept: true }, token);
                await service.handler(req);

                expect(postMessage).toHaveBeenCalledWith(res);
            });

            test('should respond with `intercept: false` when both passkey operations disabled', async () => {
                settings.passkeys.get = false;
                settings.passkeys.create = false;

                const token = uniqueId();
                const req = createPasskeyInterceptRequest(token);
                const res = createBridgeResponse({ type: 'success', intercept: false }, token);
                await service.handler(req);

                expect(postMessage).toHaveBeenCalledWith(res);
            });

            test('should respond with `intercept: false` when Passkeys feature disabled', async () => {
                features.Passkeys = false;

                const token = uniqueId();
                const req = createPasskeyInterceptRequest(token);
                const res = createBridgeResponse({ type: 'success', intercept: false }, token);
                await service.handler(req);

                expect(postMessage).toHaveBeenCalledWith(res);
            });

            test('should block rapid requests exceeding per-reason rate limit window', async () => {
                /** PASSKEY_INTERCEPT uses windowMax=5 per reason key - send 6 to trigger blocking */
                const tokens = Array.from({ length: 6 }, () => uniqueId());
                const reason = 'conditionalMediationAvailable';

                await Promise.all(tokens.map((token) => service.handler(createPasskeyInterceptRequest(token, reason))));

                expect(postMessage).toHaveBeenCalledTimes(5);
                tokens.slice(0, 5).forEach((token) => {
                    expect(postMessage).toHaveBeenCalledWith(
                        createBridgeResponse<WorkerMessageType.PASSKEY_INTERCEPT>(
                            { type: 'success', intercept: true },
                            token
                        )
                    );
                });
            });

            test('should track rate limits independently per reason', async () => {
                const token1 = uniqueId();
                const token2 = uniqueId();

                /** each reason gets its own 5/500ms bucket */
                await service.handler(createPasskeyInterceptRequest(token1, 'conditionalMediationAvailable'));
                await service.handler(createPasskeyInterceptRequest(token2, 'verifyingPlatformAuthenticatorAvailable'));

                expect(postMessage).toHaveBeenCalledTimes(2);
            });

            test('should not modify request token state', async () => {
                const token = uniqueId();
                service.state.set('requestToken', token);
                await service.handler(createPasskeyInterceptRequest());
                expect(service.state.get('requestToken')).toBe(token);
            });
        });
    });
});
