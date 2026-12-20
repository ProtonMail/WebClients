import noop from '@proton/utils/noop';

let ready: Promise<void> = Promise.resolve();

/**
 * Starts loading the crypto worker, which encrypts the requests to Lumo, without holding up the first screen: on a slow
 * connection the page is usable while it loads. A signed-in visit loads it with the account instead, before the page.
 */
export const startLoadingCrypto = (load: () => Promise<unknown>) => {
    ready = load().then(noop);
    // A failure is reported by the first request that waits for it, not as an unhandled rejection now.
    ready.catch(noop);
};

/** Resolves once the crypto worker can encrypt, and rejects if it failed to load. */
export const whenCryptoReady = () => ready;
