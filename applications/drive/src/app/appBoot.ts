import { getCookie } from '@proton/shared/lib/helpers/cookies';
import { ColorScheme } from '@proton/theme/constants';
import { getDarkThemes, getParsedBrowserThemeSetting, getThemeType } from '@proton/theme/themeSetting';

// Runs in index.html's <head> before the first paint, so a dark theme doesn't start on the browser's white canvas
// while the app's bundle loads (appBootScreen.html styles data-boot-theme until ThemeProvider sets data-theme-mode). As Mail's
// and Account's boot scripts
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? ColorScheme.Dark : ColorScheme.Light;
const themeType = getThemeType(getParsedBrowserThemeSetting(getCookie('Theme')), colorScheme);
if (getDarkThemes().includes(themeType)) {
    document.documentElement.setAttribute('data-boot-theme', 'dark');
}
