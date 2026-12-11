import { getCookie } from '@proton/shared/lib/helpers/cookies';
import { ColorScheme } from '@proton/theme/constants';
import { getDarkThemes, getParsedBrowserThemeSetting, getThemeType } from '@proton/theme/themeSetting';

// Runs in private.html's <head> before the first paint: the static loader skeleton (privateAppBootScreen.snap) takes
// dark colours when the user's theme is dark
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? ColorScheme.Dark : ColorScheme.Light;
const themeType = getThemeType(getParsedBrowserThemeSetting(getCookie('Theme')), colorScheme);
if (getDarkThemes().includes(themeType)) {
    document.documentElement.setAttribute('data-boot-theme', 'dark');
}
