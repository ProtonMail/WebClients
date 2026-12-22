import { ColorScheme } from '@proton/theme/constants';
import { getDarkThemes, getThemeType } from '@proton/theme/themeSetting';

import { getPublicAppThemeSetting } from './theme/getPublicAppThemeSetting';
import { getHasDarkSignupLayout } from './theme/getThemeFromLocation';

// Runs in the public pages' <head> before the first paint: the static loader (publicAppBootScreen.snap) takes dark
// colours when the page's theme is dark. Not in the desktop app, whose theme helpers are too heavy for this script
// (isElectronApp, without ua-parser-js)
if (!/electron/i.test(navigator.userAgent)) {
    const colorScheme = window.matchMedia('(prefers-color-scheme: dark)').matches
        ? ColorScheme.Dark
        : ColorScheme.Light;
    if (
        getHasDarkSignupLayout(window.location) ||
        getDarkThemes().includes(getThemeType(getPublicAppThemeSetting(), colorScheme))
    ) {
        document.documentElement.setAttribute('data-boot-theme', 'dark');
    }
}
