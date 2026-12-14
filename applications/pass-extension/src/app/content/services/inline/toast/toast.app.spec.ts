import type { AutosavePayload } from '@proton/pass/types/worker/autosave';

import browser, { clearBrowserMocks } from '../../../../../__mocks__/webextension-polyfill';
import { WorkerMessageType } from '../../../../../types/messages';
import { InlineToastAction } from '../../../constants.runtime';
import type { InlineToastRequest } from './toast.app';
import { createToastApp } from './toast.app';

/** Same contract as the real inline app: opening a visible iframe only publishes `abort` */
const inlineApp = vi.hoisted(() => {
    const state = { visible: false, action: null as any, request: null as any };
    const listeners: ((evt: any) => void)[] = [];
    const publish = (evt: any) => listeners.forEach((listener) => listener(evt));

    return {
        state,
        open: vi.fn(async (request: any) => {
            if (state.visible) return publish({ type: 'abort', request });
            state.visible = true;
            state.action = request.action;
            state.request = request;
            publish({ type: 'open', state });
        }),
        close: vi.fn(),
        destroy: vi.fn(),
        init: vi.fn(),
        registerMessageHandler: vi.fn(),
        sendPortMessage: vi.fn(),
        setPosition: vi.fn(),
        subscribe: vi.fn((listener: (evt: any) => void) => listeners.push(listener)),
    };
});

vi.mock('../inline.app', () => ({ createInlineApp: () => inlineApp }));

const autosave: InlineToastRequest = { action: InlineToastAction.AUTOSAVE, data: {} as AutosavePayload };
const message: InlineToastRequest = { action: InlineToastAction.TOAST, message: 'Copied' };
const passkey: InlineToastRequest = {
    action: InlineToastAction.PASSKEY_GET,
    domain: 'domain.com',
    passkeys: [],
    request: '',
    token: '',
};

const workerToldAutosaveDisplayed = () =>
    browser.runtime.sendMessage.mock.calls.some(([, msg]) => msg.type === WorkerMessageType.FORM_ENTRY_DISPLAYED);

describe('ToastApp', () => {
    const toast = createToastApp({} as any);

    afterEach(() => {
        Object.assign(inlineApp.state, { visible: false, action: null, request: null });
        clearBrowserMocks();
    });

    test('tells the worker when the autosave prompt opens', async () => {
        await toast.open(autosave);
        expect(workerToldAutosaveDisplayed()).toBe(true);
    });

    test('tells the worker when the autosave prompt already on screen is updated after submit', async () => {
        await toast.open(autosave);
        clearBrowserMocks();

        await toast.open(autosave);
        expect(workerToldAutosaveDisplayed()).toBe(true);
    });

    test('tells the worker when the autosave prompt replaces a visible message', async () => {
        await toast.open(message);
        await toast.open(autosave);
        expect(workerToldAutosaveDisplayed()).toBe(true);
    });

    test('does not tell the worker when the autosave prompt fails to open', async () => {
        inlineApp.open.mockImplementationOnce(async () => {});
        await toast.open(autosave);
        expect(workerToldAutosaveDisplayed()).toBe(false);
    });

    test('does not tell the worker when a passkey prompt keeps the autosave prompt hidden', async () => {
        await toast.open(passkey);
        await toast.open(autosave);
        expect(workerToldAutosaveDisplayed()).toBe(false);
    });
});
