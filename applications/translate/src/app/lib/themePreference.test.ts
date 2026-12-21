import { isDarkTheme, loadThemePreference, parseThemePreference, saveThemePreference } from './themePreference';

describe('theme preference', () => {
    afterEach(() => {
        window.localStorage.clear();
    });

    it('keeps a known choice, and follows the system for anything else', () => {
        expect(parseThemePreference('light')).toBe('light');
        expect(parseThemePreference('dark')).toBe('dark');
        expect(parseThemePreference('system')).toBe('system');
        expect(parseThemePreference(null)).toBe('system');
        expect(parseThemePreference('sepia')).toBe('system');
    });

    it('is dark when chosen so, or when the system is and nothing is chosen', () => {
        expect(isDarkTheme('dark', false)).toBe(true);
        expect(isDarkTheme('light', true)).toBe(false);
        expect(isDarkTheme('system', true)).toBe(true);
        expect(isDarkTheme('system', false)).toBe(false);
    });

    it('remembers a choice, and nothing once the system is chosen again', () => {
        saveThemePreference('dark');
        expect(loadThemePreference()).toBe('dark');
        saveThemePreference('system');
        expect(window.localStorage.length).toBe(0);
        expect(loadThemePreference()).toBe('system');
    });
});
