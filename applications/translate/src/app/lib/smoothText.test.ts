import { describe, expect, it } from 'vitest';

import type { SmoothTextState } from './smoothText';
import { advance, getCommonPrefixLength, getShownLength } from './smoothText';

const FRAME = 1 / 60;

/** Writes towards texts that arrive at the given times, in seconds, and returns the state at each frame. */
const simulate = (arrivals: [time: number, length: number][], duration: number, streamEnd = Infinity) => {
    let state: SmoothTextState = { position: 0, speed: 0 };
    let length = 0;
    const frames: (SmoothTextState & { time: number; length: number })[] = [];
    for (let time = FRAME; time <= duration; time += FRAME) {
        for (const [at, arrived] of arrivals) {
            if (at <= time) {
                length = arrived;
            }
        }
        state = advance(state, length, FRAME, time < streamEnd);
        frames.push({ ...state, time, length });
    }
    return frames;
};

describe('advance', () => {
    it('never writes past the text', () => {
        const frames = simulate([[0, 40]], 2);
        expect(frames.every(({ position, length }) => position <= length)).toBe(true);
        expect(frames.at(-1)?.position).toBe(40);
    });

    it('writes a chunk over several frames instead of at once', () => {
        const [first, second] = simulate([[0, 40]], 1);
        expect(first.position).toBeGreaterThan(0);
        expect(first.position).toBeLessThan(10);
        expect(second.position).toBeGreaterThan(first.position);
    });

    it('keeps up with a steady stream, a fraction of a second behind', () => {
        // 150 characters a second, in chunks of 15.
        const arrivals = Array.from({ length: 30 }, (_, index): [number, number] => [index / 10, (index + 1) * 15]);
        const frames = simulate(arrivals, 3);
        const late = frames.filter(({ time }) => time > 1 && time < 2.9);
        expect(Math.max(...late.map(({ position, length }) => length - position))).toBeLessThan(150 * 0.4);
        expect(Math.min(...late.map(({ speed }) => speed))).toBeGreaterThan(80);
    });

    it('finishes soon after the stream has ended', () => {
        const frames = simulate([[0, 600]], 1, 0);
        const done = frames.find(({ position }) => position === 600);
        expect(done?.time).toBeLessThan(0.8);
    });

    it('writes the last few characters at a readable speed, not crawling', () => {
        const frames = simulate([[0, 3]], 0.3);
        expect(frames.at(-1)?.position).toBe(3);
    });
});

describe('getCommonPrefixLength', () => {
    it('counts the characters both texts start with', () => {
        expect(getCommonPrefixLength('Hello world', 'Hello there')).toBe(6);
        expect(getCommonPrefixLength('Hello', 'Hello world')).toBe(5);
        expect(getCommonPrefixLength('', 'Hello')).toBe(0);
    });
});

describe('getShownLength', () => {
    it('rounds a position down to a whole character', () => {
        expect(getShownLength('Hello', 2.7)).toBe(2);
        expect(getShownLength('Hello', 9)).toBe(5);
    });

    it("doesn't cut a character made of two code units in half", () => {
        expect(getShownLength('a😀b', 2)).toBe(3);
        expect(getShownLength('a😀b', 1)).toBe(1);
    });
});
