import { type AesGcmCryptoKey, deriveKey } from '@protontech/crypto/subtle/aesGcm.ts';

import { SECOND } from '@proton/shared/lib/constants';

import { subscribeToGroupKey } from '../../utils/groupKeyChanges';
import type { MeetCoreClient } from '../../wasm/MeetCoreClient';

const textEncoder = new TextEncoder();
const WHITEBOARD_KEY_INFO = textEncoder.encode('meet-whiteboard');

export const PREVIOUS_EPOCH_GRACE_MS = 10 * SECOND;
export const NEXT_KEY_TIMEOUT_MS = 6 * SECOND;
export const MAX_EVENTS_WAITING_FOR_NEXT_KEY = 64;

interface KeyringEntry {
    epoch: bigint;
    groupKey: string;
    key: Promise<AesGcmCryptoKey>;
    expiresAt?: number;
}

/**
 * Whiteboard keys come from meet-core's MLS exporter key (`meet-key`), separated from the media key by HKDF, so they
 * use up no MLS message generations: participants who never read the whiteboard keep decrypting chat.
 */
export const createWhiteboardKeyring = (meetCoreClient: MeetCoreClient) => {
    const entries = new Map<bigint, KeyringEntry>();
    let current: KeyringEntry | undefined;
    let pendingRefresh: Promise<KeyringEntry> | undefined;
    const waiting = new Set<{ deadline: number; resolve: (keyChanged: boolean) => void }>();
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const dropExpired = () => {
        const now = Date.now();
        entries.forEach((entry, epoch) => {
            if (entry.expiresAt !== undefined && entry.expiresAt <= now) {
                entries.delete(epoch);
            }
        });
    };

    const install = (groupKey: string, epoch: bigint) => {
        const known = entries.get(epoch);
        const entry: KeyringEntry =
            known?.groupKey === groupKey
                ? known
                : {
                      epoch,
                      groupKey,
                      key: deriveKey(Uint8Array.fromBase64(groupKey), new Uint8Array(), WHITEBOARD_KEY_INFO),
                  };
        entries.set(epoch, entry);

        if (entry !== current) {
            if (current) {
                current.expiresAt = Date.now() + PREVIOUS_EPOCH_GRACE_MS;
            }
            entry.expiresAt = undefined;
            current = entry;
        }
        return entry;
    };

    const wakeEventsWaitingForNextKey = (keyChanged: boolean) => {
        const woken = Array.from(waiting);
        waiting.clear();
        clearTimeout(expiryTimer);
        expiryTimer = undefined;
        woken.forEach(({ resolve }) => resolve(keyChanged));
    };

    const refresh = () => {
        pendingRefresh ??= meetCoreClient
            .getGroupKey()
            .then(({ key, epoch }) => current ?? install(key, epoch))
            .finally(() => {
                pendingRefresh = undefined;
            });
        return pendingRefresh;
    };

    const unsubscribe = subscribeToGroupKey((groupKey, epoch) => {
        const previous = current;
        install(groupKey, epoch);
        if (current !== previous) {
            wakeEventsWaitingForNextKey(true);
        }
    });

    const getCurrent = async () => {
        const { epoch, key } = current ?? (await refresh());
        return { epoch, key: await key };
    };

    const getForEpoch = (epoch: bigint) => {
        dropExpired();
        return entries.get(epoch)?.key;
    };

    const expireWaiting = () => {
        clearTimeout(expiryTimer);
        expiryTimer = undefined;
        const now = Date.now();
        waiting.forEach((waiter) => {
            if (waiter.deadline <= now) {
                waiting.delete(waiter);
                waiter.resolve(false);
            }
        });
        if (waiting.size > 0) {
            const earliestDeadline = Math.min(...Array.from(waiting, ({ deadline }) => deadline));
            expiryTimer = setTimeout(expireWaiting, earliestDeadline - now);
        }
    };

    /**
     * Resolves with true when a new key is installed, or false once `deadline` passes. Every waiting event has its own
     * deadline, and one timer serves them all.
     */
    const waitForNextKey = (deadline: number) => {
        if (disposed || waiting.size >= MAX_EVENTS_WAITING_FOR_NEXT_KEY || deadline <= Date.now()) {
            return Promise.resolve(false);
        }
        return new Promise<boolean>((resolve) => {
            waiting.add({ deadline, resolve });
            expireWaiting();
        });
    };

    return {
        getCurrent,
        getCurrentEpoch: () => current?.epoch,
        getForEpoch,
        waitForNextKey,
        dispose: () => {
            disposed = true;
            unsubscribe();
            wakeEventsWaitingForNextKey(false);
        },
    };
};
