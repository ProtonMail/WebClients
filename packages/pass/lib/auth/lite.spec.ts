import type { Api } from '../../types/api/api';
import { requestLiteFork, withLiteForkSelector } from './lite';

describe('lite app fork', () => {
    describe('requestLiteFork', () => {
        test('targets the web account-lite client with a session that ends with the Pass one', async () => {
            const api = vi.fn().mockResolvedValue({ Selector: 'lite-selector' }) as unknown as Api;

            expect(await requestLiteFork(api)).toEqual('lite-selector');
            expect(api).toHaveBeenCalledWith({
                method: 'post',
                url: 'auth/v4/sessions/forks',
                data: { ChildClientID: 'web-account-lite', Independent: 0 },
            });
        });

        test('pushes no payload: the lite app never decrypts one', async () => {
            const api = vi.fn().mockResolvedValue({ Selector: 'lite-selector' }) as unknown as Api;
            await requestLiteFork(api);

            const [{ data }] = (api as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
            expect(data).not.toHaveProperty('Payload');
        });

        test('propagates api failures', async () => {
            const api = vi.fn().mockRejectedValue(new Error('offline')) as unknown as Api;
            await expect(requestLiteFork(api)).rejects.toThrow('offline');
        });
    });

    describe('withLiteForkSelector', () => {
        test('appends the selector to the hash, where lite consumes it', () => {
            expect(withLiteForkSelector('https://account.proton.me/lite?action=subscribe-account', 'abc')).toEqual(
                'https://account.proton.me/lite?action=subscribe-account#selector=abc'
            );
        });

        test('encodes the selector', () => {
            expect(withLiteForkSelector('https://account.proton.me/lite', 'a b+c')).toEqual(
                'https://account.proton.me/lite#selector=a+b%2Bc'
            );
        });
    });
});
