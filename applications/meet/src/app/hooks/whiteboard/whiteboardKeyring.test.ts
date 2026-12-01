import { decryptData, deriveKey, encryptData, importKey } from '@protontech/crypto/subtle/aesGcm.ts';
import { hkdfSync } from 'node:crypto';

import { forgetGroupKey, publishGroupKey } from '../../utils/groupKeyChanges';
import { createMeetCoreClientMock } from '../../wasm/__mocks__/MeetCoreClient.mock';
import {
    MAX_EVENTS_WAITING_FOR_NEXT_KEY,
    NEXT_KEY_TIMEOUT_MS,
    PREVIOUS_EPOCH_GRACE_MS,
    createWhiteboardKeyring,
} from './whiteboardKeyring';

const GROUP_KEY_BYTES = new Uint8Array(32).fill(7);
const GROUP_KEY = GROUP_KEY_BYTES.toBase64();
const NEXT_GROUP_KEY = new Uint8Array(32).fill(8).toBase64();
const LATER_GROUP_KEY = new Uint8Array(32).fill(9).toBase64();

const inTimeout = () => Date.now() + NEXT_KEY_TIMEOUT_MS;

const disposers: (() => void)[] = [];

const setup = () => {
    const meetCoreClient = createMeetCoreClientMock({
        getGroupKey: vi.fn().mockResolvedValue({ key: GROUP_KEY, epoch: 5n }),
    });
    const keyring = createWhiteboardKeyring(meetCoreClient);
    disposers.push(keyring.dispose);
    return { meetCoreClient, keyring };
};

const deriveWhiteboardKey = (groupKey: string) =>
    deriveKey(Uint8Array.fromBase64(groupKey), new Uint8Array(), new TextEncoder().encode('meet-whiteboard'));

const opensWith = async (key: CryptoKey | undefined, expectedKey: CryptoKey) => {
    if (!key) {
        return false;
    }
    const plaintext = new TextEncoder().encode('board');
    try {
        await decryptData(key, await encryptData(expectedKey, plaintext));
        return true;
    } catch {
        return false;
    }
};

describe('createWhiteboardKeyring', () => {
    afterEach(() => {
        disposers.splice(0).forEach((dispose) => dispose());
        forgetGroupKey();
        vi.restoreAllMocks();
        vi.useRealTimers();
    });

    it('derives the key from the MLS exporter key with HKDF-SHA-256 and the meet-whiteboard label', async () => {
        const { keyring } = setup();
        const expected = await importKey(
            new Uint8Array(hkdfSync('sha256', GROUP_KEY_BYTES, new Uint8Array(), 'meet-whiteboard', 32))
        );

        const { epoch, key } = await keyring.getCurrent();

        expect(epoch).toBe(5n);
        expect(await opensWith(key, expected)).toBe(true);
    });

    it('asks meet-core once, then keeps the key until a new one is published', async () => {
        const { keyring, meetCoreClient } = setup();

        await keyring.getCurrent();
        await keyring.getCurrent();
        await keyring.getForEpoch(5n);

        expect(meetCoreClient.getGroupKey).toHaveBeenCalledTimes(1);
    });

    it('uses a published key without asking meet-core', async () => {
        const { keyring, meetCoreClient } = setup();

        publishGroupKey(NEXT_GROUP_KEY, 6n);
        const { epoch, key } = await keyring.getCurrent();

        expect(epoch).toBe(6n);
        expect(await opensWith(key, await deriveWhiteboardKey(NEXT_GROUP_KEY))).toBe(true);
        expect(meetCoreClient.getGroupKey).not.toHaveBeenCalled();
    });

    it('starts with the last key published before it was created', async () => {
        publishGroupKey(NEXT_GROUP_KEY, 6n);
        const { keyring, meetCoreClient } = setup();

        expect(await opensWith(await keyring.getForEpoch(6n), await deriveWhiteboardKey(NEXT_GROUP_KEY))).toBe(true);
        expect((await keyring.getCurrent()).epoch).toBe(6n);
        expect(meetCoreClient.getGroupKey).not.toHaveBeenCalled();
    });

    it('starts empty once the published key is forgotten with its MLS session', () => {
        publishGroupKey(NEXT_GROUP_KEY, 6n);
        forgetGroupKey();
        const { keyring } = setup();

        expect(keyring.getForEpoch(6n)).toBeUndefined();
    });

    it('shares one meet-core call between concurrent first sends', async () => {
        const { keyring, meetCoreClient } = setup();

        await Promise.all([keyring.getCurrent(), keyring.getCurrent(), keyring.getCurrent()]);

        expect(meetCoreClient.getGroupKey).toHaveBeenCalledTimes(1);
    });

    it('wakes the events waiting for the next key when a new key is published, not on a republish', async () => {
        const { keyring } = setup();
        publishGroupKey(GROUP_KEY, 5n);
        let woken = 0;
        const waits = [keyring.waitForNextKey(inTimeout()), keyring.waitForNextKey(inTimeout())].map((wait) =>
            wait.then(() => woken++)
        );

        publishGroupKey(GROUP_KEY, 5n);
        await Promise.resolve();
        expect(woken).toBe(0);
        publishGroupKey(NEXT_GROUP_KEY, 5n);
        await Promise.all(waits);

        expect(woken).toBe(2);
    });

    it('stops each waiting event at its own deadline, with one timer for all of them', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        const { keyring } = setup();
        const firstWait = keyring.waitForNextKey(inTimeout());
        await vi.advanceTimersByTimeAsync(NEXT_KEY_TIMEOUT_MS / 2);
        let secondWoken: boolean | undefined;
        void keyring.waitForNextKey(inTimeout()).then((keyChanged) => (secondWoken = keyChanged));
        expect(vi.getTimerCount()).toBe(1);

        await vi.advanceTimersByTimeAsync(NEXT_KEY_TIMEOUT_MS / 2);
        expect(await firstWait).toBe(false);
        expect(secondWoken).toBeUndefined();
        await vi.advanceTimersByTimeAsync(NEXT_KEY_TIMEOUT_MS / 2);

        expect(secondWoken).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('gives an event that waits again after a new key the rest of its own deadline', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        const { keyring } = setup();
        publishGroupKey(GROUP_KEY, 5n);
        const firstDeadline = inTimeout();
        const firstWait = keyring.waitForNextKey(firstDeadline);
        await vi.advanceTimersByTimeAsync(NEXT_KEY_TIMEOUT_MS / 2);
        publishGroupKey(NEXT_GROUP_KEY, 6n);
        expect(await firstWait).toBe(true);
        expect(vi.getTimerCount()).toBe(0);

        const laterWait = keyring.waitForNextKey(inTimeout());
        const firstWaitAgain = keyring.waitForNextKey(firstDeadline);
        await vi.advanceTimersByTimeAsync(NEXT_KEY_TIMEOUT_MS / 2);
        expect(await firstWaitAgain).toBe(false);
        publishGroupKey(LATER_GROUP_KEY, 7n);

        expect(await laterWait).toBe(true);
    });

    it('refuses to hold more events waiting for the next key than the cap, or past their deadline', async () => {
        const { keyring } = setup();
        const waits = Array.from({ length: MAX_EVENTS_WAITING_FOR_NEXT_KEY }, () =>
            keyring.waitForNextKey(inTimeout())
        );

        expect(await keyring.waitForNextKey(inTimeout())).toBe(false);
        publishGroupKey(NEXT_GROUP_KEY, 6n);
        expect(await Promise.all(waits)).toEqual(waits.map(() => true));
        expect(await keyring.waitForNextKey(Date.now())).toBe(false);
    });

    it('wakes the waiting events and clears its timer on dispose', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
        const { keyring } = setup();
        const wait = keyring.waitForNextKey(inTimeout());

        keyring.dispose();

        expect(await wait).toBe(false);
        expect(vi.getTimerCount()).toBe(0);
        expect(await keyring.waitForNextKey(inTimeout())).toBe(false);
    });

    it('keeps a key published while meet-core was answering over the older answer', async () => {
        const { keyring, meetCoreClient } = setup();
        let answer: (groupKey: { key: string; epoch: bigint }) => void = () => {};
        meetCoreClient.getGroupKey.mockReturnValue(new Promise((resolve) => (answer = resolve)));

        const send = keyring.getCurrent();
        publishGroupKey(NEXT_GROUP_KEY, 6n);
        answer({ key: GROUP_KEY, epoch: 5n });

        expect((await send).epoch).toBe(6n);
    });

    it('keeps the previous epoch for the grace period once a newer key is published', async () => {
        const { keyring } = setup();
        const { key: previousKey } = await keyring.getCurrent();
        const now = Date.now();
        const dateNow = vi.spyOn(Date, 'now').mockReturnValue(now);
        publishGroupKey(NEXT_GROUP_KEY, 6n);

        dateNow.mockReturnValue(now + PREVIOUS_EPOCH_GRACE_MS - 1);
        expect(await opensWith(await keyring.getForEpoch(5n), previousKey)).toBe(true);

        dateNow.mockReturnValue(now + PREVIOUS_EPOCH_GRACE_MS);
        expect(await keyring.getForEpoch(5n)).toBeUndefined();
    });

    it('derives a new key when a recreated group reuses an epoch number', async () => {
        const { keyring } = setup();
        const { key: previousKey } = await keyring.getCurrent();

        publishGroupKey(NEXT_GROUP_KEY, 5n);
        const { key } = await keyring.getCurrent();

        expect(await opensWith(key, previousKey)).toBe(false);
        expect(await opensWith(key, await deriveWhiteboardKey(NEXT_GROUP_KEY))).toBe(true);
    });

    it('stops following published keys once disposed', async () => {
        const { keyring } = setup();
        await keyring.getCurrent();

        keyring.dispose();
        publishGroupKey(NEXT_GROUP_KEY, 6n);

        expect((await keyring.getCurrent()).epoch).toBe(5n);
    });
});
