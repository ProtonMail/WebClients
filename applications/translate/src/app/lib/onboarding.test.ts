import { afterEach, describe, expect, it, vi } from 'vitest';

import { hasSeenOnboarding, markOnboardingSeen } from './onboarding';

describe('onboarding', () => {
    afterEach(() => {
        window.localStorage.clear();
        vi.restoreAllMocks();
    });

    it('shows the first time, and not once it was closed', () => {
        expect(hasSeenOnboarding()).toBe(false);
        markOnboardingSeen();
        expect(hasSeenOnboarding()).toBe(true);
    });

    it('shows again when storage is blocked, without throwing', () => {
        vi.spyOn(window.localStorage, 'getItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        expect(() => markOnboardingSeen()).not.toThrow();
        expect(hasSeenOnboarding()).toBe(false);
    });
});
