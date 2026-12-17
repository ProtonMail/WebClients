import { ThemeModeSetting, ThemeTypes } from '@proton/theme/constants';
import { getStoredThemeString } from '@proton/theme/themeCookieStorage';
import { type ThemeSetting, getParsedBrowserThemeSetting } from '@proton/theme/themeSetting';

/**
 * The public link page's theme: the visitor's dark theme, Snow as the light theme, and the OS's colour scheme when
 * the visitor has no Proton theme yet. Read by urlsBoot.ts before the first paint and by UrlsApp, so both agree.
 */
export const getPublicThemeSetting = (): ThemeSetting => {
    const storedThemeString = getStoredThemeString();
    const themeSetting = getParsedBrowserThemeSetting(storedThemeString);
    return {
        ...themeSetting,
        Mode: storedThemeString ? themeSetting.Mode : ThemeModeSetting.Auto,
        LightTheme: ThemeTypes.Snow,
    };
};
