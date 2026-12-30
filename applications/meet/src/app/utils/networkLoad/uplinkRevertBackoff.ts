import { UPLINK_TIMINGS } from './networkLoadSignals';

// Once on the low layer, a calm uplink only means that layer fits, not that every layer does. On a link between
// the two, each revert would be followed by a new drop and another republish, so each such cycle doubles the wait.
export const MAX_UPLINK_REVERT_AFTER_MS = 10 * 60_000;
export const UPLINK_STABLE_AFTER_REVERT_MS = 5 * 60_000;

export interface UplinkRevertBackoff {
    revertAfterMs: number;
    revertedAt: number | null;
}

export const createUplinkRevertBackoff = (): UplinkRevertBackoff => ({
    revertAfterMs: UPLINK_TIMINGS.revertAfterMs,
    revertedAt: null,
});

export const stepUplinkRevertBackoff = (
    backoff: UplinkRevertBackoff,
    { previousDropCount, dropCount, now }: { previousDropCount: number; dropCount: number; now: number }
): UplinkRevertBackoff => {
    if (dropCount < previousDropCount) {
        return { ...backoff, revertedAt: now };
    }
    if (dropCount > previousDropCount) {
        const isAgainSoonAfterRevert =
            backoff.revertedAt !== null && now - backoff.revertedAt < UPLINK_STABLE_AFTER_REVERT_MS;
        return {
            revertAfterMs: isAgainSoonAfterRevert
                ? Math.min(backoff.revertAfterMs * 2, MAX_UPLINK_REVERT_AFTER_MS)
                : UPLINK_TIMINGS.revertAfterMs,
            revertedAt: null,
        };
    }
    if (backoff.revertedAt !== null && now - backoff.revertedAt >= UPLINK_STABLE_AFTER_REVERT_MS) {
        return createUplinkRevertBackoff();
    }
    return backoff;
};
