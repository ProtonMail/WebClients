import type { Mock, MockInstance } from 'vitest';

import * as domUtils from '@proton/pass/utils/dom/state';
import * as stringUtils from '@proton/pass/utils/string/unique-id';

import { CLIENT_SCRIPT_READY_EVENT } from '../constants.static';
import { ALLOWED_MESSAGES, BRIDGE_ABORT, BRIDGE_DISCONNECT, BRIDGE_REQUEST, BRIDGE_RESPONSE } from './constants';
import {
    BRIDGE_INIT_TIMEOUT,
    createBridgeAbortSignal,
    createBridgeDisconnectSignal,
    createBridgeResponse,
    createMessageBridge,
    isBridgeAbortSignal,
    isBridgeDisconnectSignal,
    isBridgeRequest,
    isBridgeResponse,
    messageValidator,
} from './message';

vi.mock('@proton/pass/utils/string/unique-id', () => ({ uniqueId: vi.fn() }));
vi.mock('@proton/pass/utils/dom/state', async (importOriginal) => ({
    ...(await importOriginal<typeof domUtils>()),
    waitForPageReady: vi.fn(),
}));

const uniqueId = stringUtils.uniqueId as Mock;
const waitForPageReady = domUtils.waitForPageReady as Mock;

const setPageVisibility = (visibility: DocumentVisibilityState) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    document.dispatchEvent(new Event('visibilitychange'));
};

describe('Bridge', () => {
    let removeEventListenerSpy: MockInstance, addEventListenerSpy: MockInstance;
    let counter = 0;

    beforeEach(() => {
        counter = 0;
        removeEventListenerSpy = vi.spyOn(window, 'removeEventListener');
        addEventListenerSpy = vi.spyOn(window, 'addEventListener');
        uniqueId.mockImplementation(() => `token-${counter++}`);
        setPageVisibility('visible');
        vi.useFakeTimers();
    });

    afterEach(() => {
        addEventListenerSpy.mockRestore();
        removeEventListenerSpy.mockRestore();
        uniqueId.mockClear();
        waitForPageReady.mockReset();
        vi.useRealTimers();
    });

    afterAll(() => {
        uniqueId.mockRestore();
        waitForPageReady.mockRestore();
    });

    describe('message utils', () => {
        test('validators', () => {
            expect(messageValidator('type')('token')({ token: 'token', type: 'type' })).toBe(true);
            expect(messageValidator('type')('token')({ token: 'token', type: 'invalid' })).toBe(false);
            expect(messageValidator('type')('token')({ token: 'invalid', type: 'type' })).toBe(false);
            expect(messageValidator('type')()({ token: 'invalid', type: 'type' })).toBe(false);
            expect(messageValidator('type')('token')({ type: 'type' })).toBe(false);
            expect(messageValidator('type')('token')([])).toBe(false);
            expect(messageValidator('type')('token')({})).toBe(false);
            expect(messageValidator('type')('token')(null)).toBe(false);
            expect(messageValidator('type')('token')(undefined)).toBe(false);
        });

        test('abort signals', () => {
            expect(createBridgeAbortSignal('token')).toEqual({ token: 'token', type: BRIDGE_ABORT });
            expect(isBridgeAbortSignal('token')({ token: 'token', type: BRIDGE_ABORT })).toBe(true);
            expect(isBridgeAbortSignal('token')({ token: 'invalid', type: BRIDGE_ABORT })).toBe(false);
            expect(isBridgeAbortSignal('token')({ token: 'token', type: 'invalid' })).toBe(false);
        });

        test('disconnect signals', () => {
            expect(createBridgeDisconnectSignal()).toEqual({ type: BRIDGE_DISCONNECT });
            expect(isBridgeDisconnectSignal()({ type: BRIDGE_DISCONNECT })).toBe(true);
            expect(isBridgeDisconnectSignal()({ type: 'invalid' })).toBe(false);
        });

        test('response', () => {
            const data = {
                response: { type: 'success' },
                type: BRIDGE_RESPONSE,
                token: 'token',
            };

            expect(createBridgeResponse({ type: 'success' } as any, 'token')).toEqual(data);
            expect(isBridgeResponse('token')(data)).toBe(true);
            expect(isBridgeResponse('invalid')(data)).toBe(false);
            expect(isBridgeResponse('token')({ ...data, token: 'invalid' })).toBe(false);
            expect(isBridgeResponse('token')({ ...data, type: 'invalid' })).toBe(false);
        });

        test('request', () => {
            const data = {
                request: { type: 'type' },
                type: BRIDGE_REQUEST,
                token: 'token',
            };

            ALLOWED_MESSAGES.forEach((type) => expect(isBridgeRequest({ ...data, request: { type } })).toBe(true));
            expect(isBridgeRequest(data)).toBe(false);
            expect(isBridgeRequest({ ...data, token: undefined })).toBe(false);
            expect(isBridgeRequest({ ...data, type: undefined })).toBe(false);
        });
    });

    describe('createMessageBridge', () => {
        describe('getState', () => {
            test('should setup default state', async () => {
                const bridge = createMessageBridge();
                const { connected, ready } = bridge.getState();
                ready.resolve();

                expect(connected).toBe(true);
                await expect(ready).resolves.toBe(undefined);
            });
        });

        describe('init', () => {
            test('ready state should resolve if page and content-script ready', async () => {
                waitForPageReady.mockReturnValueOnce(Promise.resolve());
                const bridge = createMessageBridge();
                bridge.init();
                window.postMessage({ type: CLIENT_SCRIPT_READY_EVENT });

                await expect(bridge.getState().ready).resolves.toBeUndefined();
            });

            test('ready state should reject if page ready throws', async () => {
                waitForPageReady.mockReturnValueOnce(Promise.reject());
                const bridge = createMessageBridge();
                bridge.init();

                await expect(bridge.getState().ready).rejects.toHaveProperty('name', 'BridgeDisconnected');
            });

            test('ready state should reject after timeout', async () => {
                waitForPageReady.mockReturnValueOnce(Promise.resolve());
                const bridge = createMessageBridge();
                bridge.init();

                await vi.advanceTimersByTimeAsync(BRIDGE_INIT_TIMEOUT + 1);
                await expect(bridge.getState().ready).rejects.toHaveProperty('name', 'BridgeTimeout');
            });

            test('ready state should not time out while the page is hidden', async () => {
                setPageVisibility('hidden');
                waitForPageReady.mockReturnValueOnce(Promise.resolve());
                const bridge = createMessageBridge();
                bridge.init();

                await vi.advanceTimersByTimeAsync(BRIDGE_INIT_TIMEOUT * 2);
                setPageVisibility('visible');
                await vi.advanceTimersByTimeAsync(BRIDGE_INIT_TIMEOUT - 1);
                window.postMessage({ type: CLIENT_SCRIPT_READY_EVENT });

                await expect(bridge.getState().ready).resolves.toBeUndefined();
            });

            test('ready state should reject after timeout once a hidden page is shown', async () => {
                setPageVisibility('hidden');
                waitForPageReady.mockReturnValueOnce(Promise.resolve());
                const bridge = createMessageBridge();
                bridge.init();

                await vi.advanceTimersByTimeAsync(BRIDGE_INIT_TIMEOUT * 2);
                setPageVisibility('visible');
                await vi.advanceTimersByTimeAsync(BRIDGE_INIT_TIMEOUT + 1);

                await expect(bridge.getState().ready).rejects.toHaveProperty('name', 'BridgeTimeout');
            });
        });

        describe('sendMessage', () => {
            const setupBridge = async (init: boolean = true) => {
                waitForPageReady.mockReturnValue(Promise.resolve());
                const bridge = createMessageBridge();
                if (init) {
                    bridge.init();
                    window.postMessage('some-other-window-event');
                    window.postMessage({ type: CLIENT_SCRIPT_READY_EVENT });
                    await bridge.getState().ready;
                }
                return bridge;
            };

            test('should proxy postMessage response', async () => {
                const bridge = await setupBridge();
                addEventListenerSpy.mockClear();
                removeEventListenerSpy.mockClear();

                const job = bridge.sendMessage({ type: 'bridge-message' } as any);
                await vi.advanceTimersByTimeAsync(0);

                expect(addEventListenerSpy).toHaveBeenCalledTimes(1);
                const params = addEventListenerSpy.mock.lastCall!;

                window.postMessage({ type: BRIDGE_RESPONSE, token: 'token-0', response: 'response-data' });
                await expect(job).resolves.toEqual('response-data');
                expect(removeEventListenerSpy).toHaveBeenCalledWith(...params);
            });

            test('should allow aborting via messaging', async () => {
                const bridge = await setupBridge();
                addEventListenerSpy.mockClear();
                removeEventListenerSpy.mockClear();

                const job = bridge.sendMessage({ type: 'bridge-message' } as any);
                await vi.advanceTimersByTimeAsync(0);

                expect(addEventListenerSpy).toHaveBeenCalledTimes(1);
                const params = addEventListenerSpy.mock.lastCall!;

                window.postMessage({ type: BRIDGE_ABORT, token: 'token-0' });
                await expect(job).resolves.toEqual({ error: 'BridgeAbort', message: '', type: 'error' });
                expect(removeEventListenerSpy).toHaveBeenCalledWith(...params);
            });

            test('should allow aborting via signal', async () => {
                const bridge = await setupBridge();
                const ctrl = new AbortController();
                const job = bridge.sendMessage({ type: 'bridge-message' } as any, { signal: ctrl.signal });
                await vi.advanceTimersByTimeAsync(0);

                ctrl.abort();
                await expect(job).resolves.toEqual({ error: 'BridgeAbort', message: '', type: 'error' });
            });

            test('should allow aborting via timeout', async () => {
                const bridge = await setupBridge();
                const job = bridge.sendMessage({ type: 'bridge-message' } as any, { timeout: 500 });
                await vi.advanceTimersByTimeAsync(501);

                await expect(job).resolves.toEqual({ error: 'BridgeAbort', message: '', type: 'error' });
            });

            test('should support content-script disconnection', async () => {
                const bridge = await setupBridge();
                const job = bridge.sendMessage({ type: 'bridge-message' } as any);

                window.postMessage({ type: BRIDGE_DISCONNECT });
                await expect(job).resolves.toEqual({ error: 'BridgeDisconnected', message: '', type: 'error' });
                expect(bridge.getState().connected).toBe(false);

                /* next calls should all fail */
                const nextJob = bridge.sendMessage({ type: 'bridge-message' } as any);
                await expect(nextJob).resolves.toEqual({ error: 'BridgeDisconnected', message: '', type: 'error' });
            });

            test('should send a message made while the page is hidden once the content-script is ready', async () => {
                setPageVisibility('hidden');
                const bridge = await setupBridge(false);
                bridge.init();

                const job = bridge.sendMessage({ type: 'bridge-message' } as any);
                await vi.advanceTimersByTimeAsync(BRIDGE_INIT_TIMEOUT * 2);
                setPageVisibility('visible');
                window.postMessage({ type: CLIENT_SCRIPT_READY_EVENT });
                await bridge.getState().ready;

                window.postMessage({ type: BRIDGE_RESPONSE, token: 'token-0', response: 'response-data' });
                await expect(job).resolves.toEqual('response-data');
            });

            test('should not send a message aborted while the page is hidden', async () => {
                setPageVisibility('hidden');
                const bridge = await setupBridge(false);
                bridge.init();

                const ctrl = new AbortController();
                const job = bridge.sendMessage({ type: 'bridge-message' } as any, { signal: ctrl.signal });
                ctrl.abort();
                await expect(job).resolves.toEqual({ error: 'BridgeAbort', message: '', type: 'error' });

                const postMessageSpy = vi.spyOn(window, 'postMessage');
                setPageVisibility('visible');
                window.postMessage({ type: CLIENT_SCRIPT_READY_EVENT });
                await bridge.getState().ready;

                expect(postMessageSpy).not.toHaveBeenCalledWith(expect.objectContaining({ type: BRIDGE_REQUEST }));
                postMessageSpy.mockRestore();
            });

            test('should handle unknown errors', async () => {
                const bridge = await setupBridge(false);
                bridge.getState().ready.reject({ not: 'an-error' });

                const job = bridge.sendMessage({ type: 'bridge-message' } as any);
                await vi.advanceTimersByTimeAsync(0);
                await expect(job).resolves.toEqual({ error: 'UnknownError', type: 'error' });
            });
        });
    });
});
