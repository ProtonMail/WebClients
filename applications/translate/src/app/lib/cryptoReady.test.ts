import { startLoadingCrypto, whenCryptoReady } from './cryptoReady';

describe('cryptoReady', () => {
    it('lets a request wait for the crypto worker that is loading', async () => {
        let finish = () => {};
        startLoadingCrypto(() => new Promise<void>((resolve) => (finish = resolve)));
        let isReady = false;
        const waiting = whenCryptoReady().then(() => (isReady = true));
        await Promise.resolve();
        expect(isReady).toBe(false);
        finish();
        await waiting;
        expect(isReady).toBe(true);
    });

    it('reports a failed load to the request that waits for it', async () => {
        startLoadingCrypto(() => Promise.reject(new Error('no worker')));
        await expect(whenCryptoReady()).rejects.toThrow('no worker');
    });
});
