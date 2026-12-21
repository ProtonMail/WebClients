import { isOneOf } from './guards';

/** Kept in `localStorage` for everyone, across accounts: it says nothing about who used Translate. */
export const THEME_STORAGE_KEY = 'translate:theme:v1';

const PREFERENCES = ['system', 'light', 'dark'] as const;

/** Light or dark as the reader chose, or as the system is. */
export type ThemePreference = (typeof PREFERENCES)[number];

export const parseThemePreference = (value: unknown): ThemePreference =>
    isOneOf(value, PREFERENCES) ? value : 'system';

export const isDarkTheme = (preference: ThemePreference, isSystemDark: boolean) =>
    preference === 'dark' || (preference === 'system' && isSystemDark);

export const loadThemePreference = (): ThemePreference => {
    try {
        return parseThemePreference(window.localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
        return 'system';
    }
};

export const saveThemePreference = (preference: ThemePreference) => {
    try {
        if (preference === 'system') {
            window.localStorage.removeItem(THEME_STORAGE_KEY);
        } else {
            window.localStorage.setItem(THEME_STORAGE_KEY, preference);
        }
    } catch {
        // Storage can be full or blocked (private browsing): the choice then lasts until the tab closes.
    }
};
