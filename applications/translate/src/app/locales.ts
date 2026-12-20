import { createLocaleMap } from '@proton/shared/lib/i18n/locales';

/**
 * The languages whose translations are in `locales`, as webpack finds them when it builds; the files themselves load
 * when a language is used. A language without its file isn't offered: a browser or account in it gets the closest
 * language there is, English, instead of one that fails to load and stops the app.
 */
const available = new Set(
    require
        .context('../../locales', false, /^\.\/\w+\.json$/, 'weak')
        .keys()
        .map((key) => key.slice('./'.length, -'.json'.length))
);

export default Object.fromEntries(
    Object.entries(
        createLocaleMap((locale) => import(/* webpackChunkName: "locales/[request]" */ `../../locales/${locale}.json`))
    ).filter(([locale]) => available.has(locale))
);
