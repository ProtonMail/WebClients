import { transferHandlers } from 'comlink';

/** `@protontech/crypto` registers a `Uint8Array` transfer handler on the
 * main thread, so comlink encodes our `Uint8Array` arguments with it. A
 * worker without the matching handler throws on them and never replies.
 * Decode only: the worker never encodes with it.
 * Limitation: this mirrors a handler name internal to `@protontech/crypto`.
 * If crypto renames it, or adds a handler for another type we pass to rust,
 * calls hang again until the call timeout, and no spec catches it. */
export const registerCryptoTransferHandlers = () =>
    transferHandlers.set('Uint8Array', {
        canHandle: (_): _ is never => false,
        serialize: (bytes: Uint8Array<ArrayBuffer>) => [bytes, []],
        deserialize: (bytes: Uint8Array<ArrayBuffer>) => bytes,
    });
