import { requestLiteFork } from '@proton/pass/lib/auth/lite';
import { PassFeature } from '@proton/pass/types/api/features';
import { releaseCryptoProxy, setupCryptoProxyForTesting } from '@proton/pass/utils/tests/fixtures/crypto';
import { createTestPersistedSession, createTestSession } from '@proton/pass/utils/tests/fixtures/session';

import { mockHandlers } from '../app/worker/__mocks__/channel.handlers';
import { popupMessage } from '../lib/message/send-message';
import { WorkerMessageType } from '../types/messages';
import { setupAuthWorker } from './auth';

vi.mock('../app/worker/channel');
vi.mock('@proton/pass/lib/auth/lite', () => ({ requestLiteFork: vi.fn() }));

describe('AUTH_LITE_FORK', () => {
    beforeAll(() => setupCryptoProxyForTesting());
    afterAll(releaseCryptoProxy);
    beforeEach(() => vi.mocked(requestLiteFork).mockReset().mockResolvedValue('lite-selector'));

    const requestFork = async (liteUpgrade: boolean) => {
        const worker = setupAuthWorker(await createTestPersistedSession(createTestSession()));
        worker.ctx.service.store.getState = () => ({
            user: { features: { [PassFeature.PassLiteUpgrade]: liteUpgrade } },
        });

        const handler = mockHandlers.get(WorkerMessageType.AUTH_LITE_FORK)!;
        return handler(popupMessage({ type: WorkerMessageType.AUTH_LITE_FORK }), {});
    };

    test('forks the session for the lite app when PassLiteUpgrade is on', async () => {
        expect(await requestFork(true)).toEqual({ ok: true, selector: 'lite-selector' });
        expect(requestLiteFork).toHaveBeenCalledTimes(1);
    });

    test('creates no session when PassLiteUpgrade is off: the client opens the regular upgrade page', async () => {
        expect(await requestFork(false)).toEqual({ ok: false });
        expect(requestLiteFork).not.toHaveBeenCalled();
    });
});
