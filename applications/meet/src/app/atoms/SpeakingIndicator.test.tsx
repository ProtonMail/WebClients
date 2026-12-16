import { act, cleanup, render } from '@testing-library/react';
import { Participant } from 'livekit-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SpeakingIndicator } from './SpeakingIndicator';

const getBars = (container: HTMLElement) => container.querySelector<HTMLElement>('.speaking-indicator > *');

const getLevel = (container: HTMLElement) => getBars(container)?.style.getPropertyValue('--speaking-level');

const isSpeakingState = (container: HTMLElement) => container.querySelector('.speaking-indicator--speaking') !== null;

describe('SpeakingIndicator', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
    });

    it('draws three bars at level 0 when idle', () => {
        const participant = new Participant('PA_speaker', 'speaker');
        const { container } = render(<SpeakingIndicator size={32} participant={participant} stopped />);

        expect(getBars(container)?.children).toHaveLength(3);
        expect(getLevel(container)).toBe('0');
        expect(isSpeakingState(container)).toBe(false);
    });

    it('raises the bars to the audio level heard while speaking', () => {
        const participant = new Participant('PA_speaker', 'speaker');
        const { container } = render(<SpeakingIndicator size={32} participant={participant} />);

        participant.audioLevel = 1;
        participant.setIsSpeaking(true);
        act(() => {
            vi.advanceTimersByTime(100);
        });

        expect(getLevel(container)).toBe('1');
    });

    it.each([
        { audioLevel: 0.01, level: 0 },
        { audioLevel: 0.0316, level: 0.25 },
        { audioLevel: 0.1, level: 0.75 },
        { audioLevel: 0.178, level: 1 },
    ])('draws audio level $audioLevel at bar level $level', ({ audioLevel, level }) => {
        const participant = new Participant('PA_speaker', 'speaker');
        const { container } = render(<SpeakingIndicator size={32} participant={participant} />);

        participant.audioLevel = audioLevel;
        participant.setIsSpeaking(true);
        act(() => {
            vi.advanceTimersByTime(100);
        });

        expect(Number(getLevel(container))).toBeCloseTo(level, 2);
    });

    it.each([
        { size: 24, area: '12px', barWidth: '2px' },
        { size: 32, area: '16px', barWidth: '3px' },
    ])('draws the bars at half the $size px circle', ({ size, area, barWidth }) => {
        const participant = new Participant('PA_speaker', 'speaker');
        const { container } = render(<SpeakingIndicator size={size} participant={participant} stopped />);
        const bars = getBars(container);

        expect(bars?.style.getPropertyValue('--w-custom')).toBe(area);
        expect(bars?.style.getPropertyValue('--h-custom')).toBe(area);
        expect(bars?.style.getPropertyValue('--speaking-bar-width')).toBe(barWidth);
    });

    it('holds the last level heard after the participant stops talking until stopped', () => {
        const participant = new Participant('PA_speaker', 'speaker');
        const { container, rerender } = render(<SpeakingIndicator size={32} participant={participant} />);

        participant.audioLevel = 1;
        participant.setIsSpeaking(true);
        act(() => {
            vi.advanceTimersByTime(100);
        });
        participant.audioLevel = 0;
        participant.setIsSpeaking(false);
        act(() => {
            vi.advanceTimersByTime(900);
        });

        expect(getLevel(container)).toBe('1');

        rerender(<SpeakingIndicator size={32} participant={participant} stopped />);

        expect(getLevel(container)).toBe('0');
        expect(isSpeakingState(container)).toBe(false);
    });
});
