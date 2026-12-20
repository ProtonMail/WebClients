import { c } from 'ttag';

import { BRAND_NAME, LUMO_APP_NAME } from '@proton/shared/lib/constants';
import { getStaticURL } from '@proton/shared/lib/helpers/url';

/**
 * The header's and the footer's links, defined once. On a phone, the menu lists both, except Settings, which the
 * account menu has.
 */
export type NavItem = { key: 'api' | 'settings' | 'privacy' | 'lumo' | 'about'; label: string } & (
    | { href: string }
    /** A page of the account's settings, which opens in the account app */
    | { settingsPath: string }
    | { onClick: () => void }
);

/** In the order of the header. */
export const getHeaderItems = ({ isSignedIn }: { isSignedIn: boolean }): NavItem[] => [
    {
        key: 'api',
        // translator: names a link to the documentation of the API, for developers
        label: c('Link').t`API`,
        href: 'https://developer.proton.me/translate-api',
    },
    ...(isSignedIn ? [{ key: 'settings' as const, label: c('Action').t`Settings`, settingsPath: '/dashboard' }] : []),
];

/** In the order of the footer. */
export const getFooterItems = ({ onPrivacy }: { onPrivacy: () => void }): NavItem[] => [
    { key: 'privacy', label: c('Link').t`Private by default`, onClick: onPrivacy },
    {
        key: 'lumo',
        // translator: a link to the page of Lumo, the AI that translates, e.g. "Powered by Lumo"
        label: c('Link').t`Powered by ${LUMO_APP_NAME}`,
        href: getStaticURL('/lumo'),
    },
    {
        key: 'about',
        // translator: a link to the page about Proton, the company, e.g. "About Proton"
        label: c('Link').t`About ${BRAND_NAME}`,
        href: getStaticURL('/about'),
    },
];
