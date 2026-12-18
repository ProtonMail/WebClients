import { getCookie } from '@proton/shared/lib/helpers/cookies';
import { getItem } from '@proton/shared/lib/helpers/storage';
import { ColorScheme } from '@proton/theme/constants';
import { getIsStoredNgcApp } from '@proton/theme/ngcCookieStorage';
import { getDarkThemes, getParsedBrowserThemeSetting, getThemeType } from '@proton/theme/themeSetting';

import { MESSAGE_LIST_RATIO_KEY, getBootLayout } from './appBootLayout';
import { syncSkeletonPulse } from './helpers/skeletonPulse';

// Runs in index.html's <head> before the first paint: the static loader skeleton (appBootScreen.snap) takes dark
// colours when the user's theme is dark, the NGC uplift when Mail last had it, and the column layout and category tabs
// when the mailbox last showed them
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? ColorScheme.Dark : ColorScheme.Light;
const themeType = getThemeType(getParsedBrowserThemeSetting(getCookie('Theme')), colorScheme);
if (getDarkThemes().includes(themeType)) {
    document.documentElement.setAttribute('data-boot-theme', 'dark');
}

// The NGC uplift's styles, as NgcThemeProvider sets them later from the same cookie. 'proton-mail' is
// APPS.PROTONMAIL, without importing the app constants into this script
if (getIsStoredNgcApp('proton-mail')) {
    document.documentElement.setAttribute('data-ngc', '');
}

// Once the loader is parsed, before the deferred app scripts run, so the skeletons that replace it continue its pulse
document.addEventListener(
    'readystatechange',
    () => {
        syncSkeletonPulse(document.querySelector('.app-root-loader'));
    },
    { once: true }
);

const bootLayout = getBootLayout();

// The mailbox only shows the category tabs in the inbox, which is also where `/` and `/u/0` lead. Links from the
// other apps (getAppHref) open `/u/0` without a trailing slash
if (bootLayout.tabs && /^(\/u\/\d+)?(\/inbox(\/|$)|\/?$)/.test(window.location.pathname)) {
    document.documentElement.setAttribute('data-boot-tabs', '');
}

if (bootLayout.layout === 'column') {
    document.documentElement.setAttribute('data-boot-layout', 'column');
    const ratio = Number(getItem(MESSAGE_LIST_RATIO_KEY));
    if (ratio > 0) {
        document.documentElement.style.setProperty('--boot-message-list-ratio', `${ratio}`);
    }
}
