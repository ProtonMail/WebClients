import { isExtension } from '../../lib/apps/helper';
import { getValidatedClientID } from '../../lib/authentication/fork/clientID';
import { DesktopOnlyForkableApps, ForkableApps } from '../../lib/authentication/fork/constants';
import { getDeepLinkHref, getForkDestination } from '../../lib/authentication/fork/forkDestination';
import { getProduceForkParameters } from '../../lib/authentication/fork/produce';
import { getValidatedApp, getValidatedDesktopApp } from '../../lib/authentication/fork/validation';
import { APPS, APPS_CONFIGURATION, type APP_NAMES } from '../../lib/constants';

/** Forkable apps with a fork page; an extension gets its fork by message instead */
const pageApps = [...ForkableApps].filter((app) => !isExtension(app));

/** An app's own client, as a client of the app on another device would ask for it */
const getRequestedClientID = (app: APP_NAMES) => {
    const { clientID } = APPS_CONFIGURATION[app];
    return clientID.includes('-') ? clientID : `macos-${clientID}`;
};

/** The two entries of the Pass extension share its client */
const sameClient = new Set<APP_NAMES>([APPS.PROTONEXTENSION, APPS.PROTONPASSBROWSEREXTENSION]);

describe('forkable apps', () => {
    it.each(pageApps)('%s has a fork page on its own subdomain', (app) => {
        const { subdomain } = APPS_CONFIGURATION[app];
        expect(subdomain).not.toBe('');
        expect(subdomain).not.toBe(APPS_CONFIGURATION[APPS.PROTONACCOUNT].subdomain);
        expect(pageApps.filter((other) => APPS_CONFIGURATION[other].subdomain === subdomain)).toEqual([app]);
    });

    it('signs in a desktop-only app only through a desktop fork', () => {
        for (const app of DesktopOnlyForkableApps) {
            expect(ForkableApps.has(app), app).toBe(false);
            expect(getValidatedApp(app), app).toBeUndefined();
            expect(getProduceForkParameters(new URLSearchParams({ app })).app, app).toBeUndefined();
            expect(getValidatedDesktopApp(app), app).toBe(app);
        }
    });

    it("gives no app's client a fork for another app", () => {
        const apps = [...ForkableApps, ...DesktopOnlyForkableApps];
        for (const app of apps) {
            const clientID = getRequestedClientID(app);
            expect(getValidatedClientID(clientID, app), app).toBe(clientID);
            for (const other of apps) {
                if (other !== app && !(sameClient.has(app) && sameClient.has(other))) {
                    expect(getValidatedClientID(clientID, other), `${clientID} for ${other}`).toBeUndefined();
                }
            }
        }
    });
});

describe('desktop callbacks', () => {
    it('preserves the query while normalising the destination and dropping the fragment', () => {
        const query = '?state=a%2Bb%26c&tag=one&tag=two';
        const href = getDeepLinkHref(APPS.PROTONLUMO, `proton-lumo://other/path${query}#ignored`);
        expect(href).toBe(`proton-lumo://login${query}`);
        expect(getDeepLinkHref(APPS.PROTONLUMO, href)).toBe(href);
    });

    it('drops the query from the destination of a web fork, which brings its own', () => {
        const redirectUrl = 'proton-lumo://login?state=abc#ignored';
        const { url, consent } = getForkDestination({ app: APPS.PROTONLUMO, redirectUrl, returnUrl: undefined });
        expect(url.href).toBe('proton-lumo://login');
        expect(consent).toBe('desktop');
    });
});

describe('an app without a subdomain', () => {
    const app = APPS.PROTONBRIDGE;

    it('can have a deep link', () => {
        expect(getDeepLinkHref(app, 'protonmail://login')).toBe('protonmail://login');
        expect(getDeepLinkHref(app, 'https://mail.proton.me/login')).toBeUndefined();
        expect(getDeepLinkHref(app, null)).toBeUndefined();
    });
});
