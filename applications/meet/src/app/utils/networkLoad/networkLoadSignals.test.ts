import { describe, expect, it } from 'vitest';

import { CONSTRAINED_UPLINK_BITRATE, getDownlinkLevel, getUplinkLevel } from './networkLoadSignals';

describe('getDownlinkLevel', () => {
    it('should hold while too few packets arrived to judge', () => {
        expect(getDownlinkLevel({ lost: 10, received: 20 })).toBe('serious');
    });

    it('should be relieved under 2% loss', () => {
        expect(getDownlinkLevel({ lost: 1, received: 999 })).toBe('relieved');
    });

    it('should hold between 2% and 5% loss', () => {
        expect(getDownlinkLevel({ lost: 30, received: 970 })).toBe('serious');
    });

    it('should be critical from 5% loss', () => {
        expect(getDownlinkLevel({ lost: 50, received: 950 })).toBe('critical');
    });
});

describe('getUplinkLevel', () => {
    it('should be relieved when no active layer is held back by bandwidth', () => {
        expect(
            getUplinkLevel([
                { framesPerSecond: 30, qualityLimitationReason: 'none', targetBitrate: 400_000 },
                { framesPerSecond: 0, qualityLimitationReason: 'bandwidth', targetBitrate: 0 },
            ])
        ).toBe('relieved');
    });

    it('should hold when bandwidth limits the camera but the low layers still fit', () => {
        expect(
            getUplinkLevel([
                { framesPerSecond: 30, qualityLimitationReason: 'bandwidth', targetBitrate: 160_000 },
                { framesPerSecond: 30, qualityLimitationReason: 'bandwidth', targetBitrate: 400_000 },
            ])
        ).toBe('serious');
    });

    it('should be critical when even the low layers do not fit', () => {
        expect(
            getUplinkLevel([
                {
                    framesPerSecond: 15,
                    qualityLimitationReason: 'bandwidth',
                    targetBitrate: CONSTRAINED_UPLINK_BITRATE - 1,
                },
            ])
        ).toBe('critical');
    });

    it('should be relieved without stats', () => {
        expect(getUplinkLevel([])).toBe('relieved');
    });
});
