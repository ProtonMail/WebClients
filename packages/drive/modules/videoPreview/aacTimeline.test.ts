import { EncodedPacket } from 'mediabunny';
import { assert } from 'vitest';

import { createMatroskaAacTimeline } from './aacTimeline';

const packet = (time: number, duration: number) => new EncodedPacket(Uint8Array.of(1, 2), 'key', time, duration);

it('keeps implicit HE-AAC on its 24 kHz core clock across rounded Matroska timestamps', () => {
    const normalize = createMatroskaAacTimeline(Uint8Array.of(0x13, 0x30, 0x56, 0xe5, 0x98));
    assert(normalize);
    const times = [0, 42, 85, 127, 170, 213, 255, 298, 341, 383, 426, 468];
    for (const [index, ms] of times.entries()) {
        const input = packet(ms / 1000, ((times[index + 1] ?? 511) - ms) / 1000);
        const output = normalize(input);
        expect(output.timestamp).toBeCloseTo((index * 2048) / 48000, 10);
        expect(output.duration).toBe(2048 / 48000);
        expect(output.data).toEqual(input.data);
    }
});

it('anchors LC audio at the first packet after seeking and preserves real gaps and trimmed frames', () => {
    const normalize = createMatroskaAacTimeline(Uint8Array.of(0x11, 0x90));
    assert(normalize);
    expect(normalize(packet(72, 0.021)).timestamp).toBe(72);
    expect(normalize(packet(72.021, 0.022)).timestamp).toBeCloseTo(72 + 1024 / 48000, 10);
    expect(normalize(packet(73, 0.021)).timestamp).toBe(73);
    const trimmed = packet(73.021, 0.009);
    expect(normalize(trimmed)).toBe(trimmed);
});

it('leaves absent, truncated and unsupported configurations alone', () => {
    for (const description of [undefined, Uint8Array.of(0x13), Uint8Array.of(0x17, 0x80), Uint8Array.of(0x29, 0x90)]) {
        expect(createMatroskaAacTimeline(description)).toBeUndefined();
    }
});

it('keeps a 44.1 kHz LC stream continuous through timestamp jitter but preserves a missing frame', () => {
    const normalize = createMatroskaAacTimeline(Uint8Array.of(0x12, 0x10));
    assert(normalize);
    const duration = 1024 / 44100;
    normalize(packet(0, 0.023));
    expect(normalize(packet(0.021, 0.026)).timestamp).toBeCloseTo(duration, 10);
    expect(normalize(packet(0.047, 0.023)).timestamp).toBeCloseTo(2 * duration, 10);
    expect(normalize(packet(0.093, 0.023)).timestamp).toBe(0.093);
});
