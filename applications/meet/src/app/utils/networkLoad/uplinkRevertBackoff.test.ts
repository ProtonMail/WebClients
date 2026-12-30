import { describe, expect, it } from 'vitest';

import { UPLINK_TIMINGS } from './networkLoadSignals';
import {
    MAX_UPLINK_REVERT_AFTER_MS,
    UPLINK_STABLE_AFTER_REVERT_MS,
    createUplinkRevertBackoff,
    stepUplinkRevertBackoff,
} from './uplinkRevertBackoff';

const BASE = UPLINK_TIMINGS.revertAfterMs;

const revert = (backoff = createUplinkRevertBackoff(), now = 0) =>
    stepUplinkRevertBackoff(backoff, { previousDropCount: 1, dropCount: 0, now });
const drop = (backoff = createUplinkRevertBackoff(), now = 0) =>
    stepUplinkRevertBackoff(backoff, { previousDropCount: 0, dropCount: 1, now });
const hold = (backoff = createUplinkRevertBackoff(), now = 0) =>
    stepUplinkRevertBackoff(backoff, { previousDropCount: 0, dropCount: 0, now });

describe('stepUplinkRevertBackoff', () => {
    it('should start at the base revert delay', () => {
        expect(createUplinkRevertBackoff().revertAfterMs).toBe(BASE);
    });

    it('should double the delay when the uplink drops again soon after a revert', () => {
        const backoff = drop(revert(undefined, 0), 20_000);

        expect(backoff.revertAfterMs).toBe(2 * BASE);
    });

    it('should keep doubling on each flap, up to the cap', () => {
        let backoff = createUplinkRevertBackoff();
        for (let cycle = 0; cycle < 10; cycle++) {
            backoff = drop(revert(backoff, cycle * 100_000), cycle * 100_000 + 20_000);
        }

        expect(backoff.revertAfterMs).toBe(MAX_UPLINK_REVERT_AFTER_MS);
    });

    it('should go back to the base delay after a stable stretch on every layer', () => {
        const flapped = drop(revert(undefined, 0), 20_000);
        const reverted = revert(flapped, 200_000);

        expect(hold(reverted, 200_000 + UPLINK_STABLE_AFTER_REVERT_MS).revertAfterMs).toBe(BASE);
    });

    it('should not double for a drop long after the last revert', () => {
        const backoff = drop(revert(undefined, 0), UPLINK_STABLE_AFTER_REVERT_MS);

        expect(backoff.revertAfterMs).toBe(BASE);
    });
});
