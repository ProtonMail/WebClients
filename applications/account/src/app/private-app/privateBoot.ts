import { getHasSidebarBackButton } from '@proton/settings/sidebarBackButton';
import { getCookie } from '@proton/shared/lib/helpers/cookies';
import { ColorScheme } from '@proton/theme/constants';
import type { NgcApp } from '@proton/theme/ngcApps';
import { getIsStoredNgcApp } from '@proton/theme/ngcCookieStorage';
import { getDarkThemes, getParsedBrowserThemeSetting, getThemeType } from '@proton/theme/themeSetting';

// Runs in private.html's <head> before the first paint: the static loader skeleton (privateAppBootScreen.snap) takes
// dark colours when the user's theme is dark, the NGC uplift when the settings' app last had it, and shows the back
// button's skeleton on the settings that have one
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? ColorScheme.Dark : ColorScheme.Light;
const themeType = getThemeType(getParsedBrowserThemeSetting(getCookie('Theme')), colorScheme);
if (getDarkThemes().includes(themeType)) {
    document.documentElement.setAttribute('data-boot-theme', 'dark');
}

// The NGC uplift's styles, as NgcThemeProvider sets them later from the same cookie, for the settings of Mail, Calendar
// and Drive. Their settings slugs are the app names without 'proton-', so this script doesn't import the app constants
const ngcSlug = /^(?:\/u\/\d+)?\/(mail|calendar|drive)(?:\/|$)/.exec(window.location.pathname)?.[1];
if (ngcSlug && getIsStoredNgcApp(`proton-${ngcSlug}` as NgcApp)) {
    document.documentElement.setAttribute('data-ngc', '');
}

if (getHasSidebarBackButton(window.location.pathname)) {
    document.documentElement.setAttribute('data-boot-back-button', '');
}
