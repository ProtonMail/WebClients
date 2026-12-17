import { ColorScheme } from '@proton/theme/constants';
import { getDarkThemes, getThemeType } from '@proton/theme/themeSetting';

import { getPublicThemeSetting } from './utils/publicThemeSetting';

// Runs in urls.html's <head> before the first paint, so a dark theme doesn't start on the browser's white canvas
// while the app's bundle loads (appBootScreen.html styles data-boot-theme until ThemeProvider sets data-theme-mode)
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? ColorScheme.Dark : ColorScheme.Light;
const themeType = getThemeType(getPublicThemeSetting(), colorScheme);
if (getDarkThemes().includes(themeType)) {
    document.documentElement.setAttribute('data-boot-theme', 'dark');
}
