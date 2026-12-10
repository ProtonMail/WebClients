import { isDevOrBlackHost } from '@proton/shared/lib/env';
import { getItem } from '@proton/shared/lib/helpers/storage';

/** Set to the string `'true'` in the app's `localStorage` (then reload) to show the toolbar in a development build
 * on localhost or a dev or black host: `localStorage.setItem('enable-unleash-toolbar', 'true')`.
 * While it is shown, startup modals, spotlights and nudges stay hidden (see below). */
export const ENABLE_UNLEASH_TOOLBAR_KEY = 'enable-unleash-toolbar';

const isWebDriverControlled = () => navigator.webdriver === true;

const isDevHost = () => window.location.hostname === 'localhost' || isDevOrBlackHost(window.location.host);

const isOptedInOnDevHost = () => isDevHost() && getItem(ENABLE_UNLEASH_TOOLBAR_KEY) === 'true';

/** Opt-in only, and only in development builds: the toolbar's pre-filled context inputs make `domIsBusy()`
 * permanently true, which silently suppresses startup modals, spotlights and nudges. */
export const isUnleashToolbarEnabled = () =>
    typeof window !== 'undefined' &&
    !isWebDriverControlled() &&
    process.env.NODE_ENV === 'development' &&
    isOptedInOnDevHost();
