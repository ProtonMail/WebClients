import type { Mock } from 'vitest';
import type { Runtime } from 'webextension-polyfill';

import browser from '@proton/pass/lib/globals/browser';

import { contentScriptMessage, popupMessage } from '../../lib/message/send-message';
import { WorkerMessageType } from '../../types/messages';
import type WorkerMessageBroker from './channel';

const EXTENSION_ORIGIN = 'https://extension.test';

describe('WorkerMessageBroker', () => {
    describe('AUTH_LITE_FORK', () => {
        const handler = vi.fn().mockResolvedValue({ ok: true, selector: 'lite-selector' });
        let broker: typeof WorkerMessageBroker;

        beforeAll(async () => {
            /** The broker reads the extension origin when it is created */
            (browser.runtime.getURL as Mock).mockReturnValue(`${EXTENSION_ORIGIN}/`);
            broker = (await import('./channel')).default;
            broker.registerMessage(WorkerMessageType.AUTH_LITE_FORK, handler);
        });

        beforeEach(() => handler.mockClear());

        test('rejects a content script: the selector can be redeemed for a session', async () => {
            const sender = { url: 'https://example.com/login' } as Runtime.MessageSender;
            const message = contentScriptMessage({ type: WorkerMessageType.AUTH_LITE_FORK });

            expect(await broker.onMessage(message, sender)).toMatchObject({ type: 'error', error: 'unauthorized' });
            expect(handler).not.toHaveBeenCalled();
        });

        test('serves extension pages', async () => {
            const sender = { url: `${EXTENSION_ORIGIN}/popup.html` } as Runtime.MessageSender;
            const message = popupMessage({ type: WorkerMessageType.AUTH_LITE_FORK });

            expect(await broker.onMessage(message, sender)).toEqual({
                type: 'success',
                ok: true,
                selector: 'lite-selector',
            });
            expect(handler).toHaveBeenCalledTimes(1);
        });
    });
});
