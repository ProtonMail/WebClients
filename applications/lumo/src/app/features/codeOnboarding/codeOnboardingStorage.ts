import { readScopedLocalStorageJson, writeScopedLocalStorageJson } from '../../util/lumoScopedLocalStorage';

/**
 * Per-device record of the Lumo Code tour. Local storage on purpose, like the desktop introduction: the
 * web and the desktop app each show it once.
 */
const CODE_ONBOARDING_KEY = 'lumo-code-onboarding';

export type CodeOnboardingOutcome = 'shown' | 'closed' | 'got-it' | 'see-plans';

interface CodeOnboardingRecord {
    shownAt: number;
    outcome: CodeOnboardingOutcome;
    outcomeAt: number;
}

export const getCodeOnboardingRecord = (): CodeOnboardingRecord | null => {
    return readScopedLocalStorageJson<CodeOnboardingRecord | null>(CODE_ONBOARDING_KEY, null);
};

export const hasSeenCodeOnboarding = (): boolean => {
    return getCodeOnboardingRecord() !== null;
};

/** Written as soon as the tour opens, so a reload while it is open doesn't show it again. */
export const markCodeOnboardingShown = (): void => {
    const now = Date.now();
    writeScopedLocalStorageJson(CODE_ONBOARDING_KEY, { shownAt: now, outcome: 'shown', outcomeAt: now });
};

export const markCodeOnboardingOutcome = (outcome: CodeOnboardingOutcome): void => {
    const now = Date.now();
    const shownAt = getCodeOnboardingRecord()?.shownAt ?? now;
    writeScopedLocalStorageJson(CODE_ONBOARDING_KEY, { shownAt, outcome, outcomeAt: now });
};
