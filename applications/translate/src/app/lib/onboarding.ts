const STORAGE_KEY = 'translate:onboarding-seen:v1';

export const hasSeenOnboarding = (): boolean => {
    try {
        return window.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        // Storage can be blocked: the welcome screen then shows on each visit rather than never.
        return false;
    }
};

export const markOnboardingSeen = () => {
    try {
        window.localStorage.setItem(STORAGE_KEY, '1');
    } catch {
        // Nothing to do: see above.
    }
};
