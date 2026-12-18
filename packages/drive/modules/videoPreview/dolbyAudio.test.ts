import { describe, expect, it } from 'vitest';

import { downmixToStereo } from './dolbyAudio';
import { dolbyChannel } from './ffmpeg/channelLayout';

describe('Dolby stereo downmix', () => {
    it('duplicates mono into both channels', () => {
        expect(downmixToStereo([Float32Array.of(0.25, -0.5)], dolbyChannel.frontCenter)).toEqual(
            Float32Array.of(0.25, -0.5, 0.25, -0.5)
        );
    });

    it('keeps stereo channels separate', () => {
        expect(
            downmixToStereo(
                [Float32Array.of(0.25, 0.5), Float32Array.of(-0.25, -0.5)],
                dolbyChannel.frontLeft | dolbyChannel.frontRight
            )
        ).toEqual(Float32Array.of(0.25, 0.5, -0.25, -0.5));
    });

    it('centers mono dialogue and drops the separate LFE plane', () => {
        expect(
            downmixToStereo(
                [Float32Array.of(0.3, -0.6), Float32Array.of(-1, 1)],
                dolbyChannel.frontCenter | dolbyChannel.lfe
            )
        ).toEqual(Float32Array.of(0.3, -0.6, 0.3, -0.6));
    });

    it('mixes the center and surround channels, drops LFE, and clips overload', () => {
        const left = Float32Array.of(0.125, 0.75);
        const right = Float32Array.of(-0.25, -0.75);
        const center = Float32Array.of(0.5, 0);
        const lfe = Float32Array.of(1, 1);
        const rearLeft = Float32Array.of(0.25, 1);
        const rearRight = Float32Array.of(-0.25, -1);
        const stereo = downmixToStereo(
            [left, right, center, lfe, rearLeft, rearRight],
            dolbyChannel.frontLeft |
                dolbyChannel.frontRight |
                dolbyChannel.frontCenter |
                dolbyChannel.lfe |
                dolbyChannel.backLeft |
                dolbyChannel.backRight
        );
        expect(stereo[0]).toBeCloseTo(0.125 + Math.SQRT1_2 * 0.75);
        expect(stereo[1]).toBe(1);
        expect(stereo[2]).toBeCloseTo(-0.25 + Math.SQRT1_2 * 0.25);
        expect(stereo[3]).toBe(-1);
    });
});
