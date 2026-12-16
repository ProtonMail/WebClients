import { getHasSidebarBackButton } from '@proton/settings/sidebarBackButton';
import { getCookie } from '@proton/shared/lib/helpers/cookies';
import { ColorScheme } from '@proton/theme/constants';
import { getDarkThemes, getParsedBrowserThemeSetting, getThemeType } from '@proton/theme/themeSetting';

// Runs in private.html's <head> before the first paint: the static loader skeleton (privateAppBootScreen.snap) takes
// dark colours when the user's theme is dark, and shows the back button's skeleton on the settings that have one
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? ColorScheme.Dark : ColorScheme.Light;
const themeType = getThemeType(getParsedBrowserThemeSetting(getCookie('Theme')), colorScheme);
if (getDarkThemes().includes(themeType)) {
    document.documentElement.setAttribute('data-boot-theme', 'dark');
}

if (getHasSidebarBackButton(window.location.pathname)) {
    document.documentElement.setAttribute('data-boot-back-button', '');
}
