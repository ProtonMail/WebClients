import { expect, it, vi } from 'vitest';

import { createVideoControls } from '@proton/file-preview/createVideoControls';

import { getVideoLabels } from './videoLabels';

it('commits the final position once even when change fires during a drag and again on release', async () => {
    const video = document.createElement('video');
    const seek = vi.fn((time: number) => {
        video.currentTime = time;
    });
    const controls = createVideoControls(video, getVideoLabels(), {
        durationHint: 100,
        seek,
        toggle: vi.fn(),
        selectAudio: vi.fn(),
    });
    document.body.append(controls.player);
    try {
        const slider = controls.player.querySelector<HTMLInputElement>('input[type=range]');
        if (!slider) {
            throw new Error('Missing timeline');
        }
        for (const target of [31, 12, 45]) {
            slider.value = String(target);
            slider.dispatchEvent(new Event('change'));
        }
        expect(seek.mock.calls).toEqual([[31]]);
        slider.dispatchEvent(new PointerEvent('pointerdown', { isPrimary: true }));
        for (const target of [65, 5, 48, 72]) {
            slider.value = String(target);
            slider.dispatchEvent(new Event('input'));
            slider.dispatchEvent(new Event('change'));
            controls.update(false);
            expect(slider.valueAsNumber).toBe(target);
        }
        expect(seek.mock.calls).toEqual([[31]]);
        slider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
        slider.dispatchEvent(new Event('change'));
        await expect.poll(() => seek.mock.calls).toEqual([[31], [72]]);
    } finally {
        controls.dispose();
    }
});

it('does not seek on an unrelated release after a secondary press or an interrupted drag', () => {
    const video = document.createElement('video');
    const seek = vi.fn();
    const controls = createVideoControls(video, getVideoLabels(), {
        durationHint: 100,
        seek,
        toggle: vi.fn(),
        selectAudio: vi.fn(),
    });
    document.body.append(controls.player);
    try {
        const slider = controls.player.querySelector<HTMLInputElement>('input[type=range]');
        if (!slider) {
            throw new Error('Missing timeline');
        }
        const primary = { isPrimary: true, pointerId: 1 };
        for (const press of [
            { ...primary, button: 2 },
            { ...primary, button: 1 },
            { ...primary, isPrimary: false },
        ]) {
            slider.dispatchEvent(new PointerEvent('pointerdown', press));
            slider.value = '42';
            document.body.dispatchEvent(new PointerEvent('pointerup', { ...primary, bubbles: true }));
            expect(seek).not.toHaveBeenCalled();
        }
        for (const event of ['pointercancel', 'lostpointercapture', 'blur']) {
            slider.dispatchEvent(new PointerEvent('pointerdown', primary));
            slider.value = '65';
            if (event === 'blur') {
                window.dispatchEvent(new Event('blur'));
            } else {
                slider.dispatchEvent(new PointerEvent(event, primary));
            }
            expect(slider.valueAsNumber).toBe(0);
            document.body.dispatchEvent(new PointerEvent('pointerup', { ...primary, bubbles: true }));
            expect(seek).not.toHaveBeenCalled();
        }
    } finally {
        controls.dispose();
    }
});
