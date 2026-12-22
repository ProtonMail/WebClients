import {
    getIsLocalhostRedirectUrl,
    getValidatedRedirectUrl,
} from '../../lib/authentication/fork/getValidatedRedirectUrl';
import { APPS } from '../../lib/constants';

const makeUrl = (href: string) => new URL(href);

const call = (redirectUrl: string, url = 'https://mail.proton.me/login', app = APPS.PROTONMAIL) =>
    getValidatedRedirectUrl({ redirectUrl: makeUrl(redirectUrl), url: makeUrl(url), app });

describe('getValidatedRedirectUrl', () => {
    [
        { name: 'the app hostname', redirectUrl: 'https://mail.proton.me/', consent: undefined },
        {
            name: 'the new- prefixed app hostname',
            redirectUrl: 'https://new-mail.proton.me/callback',
            consent: undefined,
        },
        { name: 'the proton:// protocol', redirectUrl: 'proton://', consent: 'desktop' },
        { name: 'the protonmail:// protocol', redirectUrl: 'protonmail://', consent: 'desktop' },
        { name: 'the app protocol', redirectUrl: 'proton-mail://login', consent: 'desktop' },
        { name: 'localhost', redirectUrl: 'http://localhost/', consent: 'redirect' },
        {
            name: 'localhost with a port and a path',
            redirectUrl: 'http://localhost:3000/callback',
            consent: 'redirect',
        },
        {
            name: 'localhost from an onion production domain',
            redirectUrl: 'http://localhost:3000/',
            url: 'https://mail.protonmailrmez3lotccipshtkleegetolb73fuirgj7r4o4vfu7ozyd.onion/login',
            consent: 'redirect',
        },
    ].forEach(({ name, redirectUrl, url, consent }) => {
        it(`should accept ${name}`, () => {
            const result = call(redirectUrl, url);
            expect(result?.url.href).toBe(makeUrl(redirectUrl).href);
            expect(result?.consent).toBe(consent);
        });
    });

    [
        { name: 'another Proton domain', redirectUrl: 'https://mail.proton.com/' },
        { name: 'another app hostname', redirectUrl: 'https://calendar.proton.me/' },
        { name: 'the API hostname of the app', redirectUrl: 'https://mail-api.proton.me/' },
        { name: 'the account hostname', redirectUrl: 'https://account.proton.me/' },
        { name: 'another domain', redirectUrl: 'https://evil.com/' },
        { name: 'a domain that only shares a suffix', redirectUrl: 'https://notproton.me/' },
        { name: 'a double new- prefix', redirectUrl: 'https://new-new-mail.proton.me/' },
        { name: 'the new- prefixed app hostname on another domain', redirectUrl: 'https://new-mail.evil.me/' },
        { name: 'another port on the app hostname', redirectUrl: 'https://mail.proton.me:8443/' },
        { name: 'http on the app hostname', redirectUrl: 'http://mail.proton.me/' },
        { name: 'http on another hostname', redirectUrl: 'http://evil.com/' },
        { name: 'a protocol that only looks like a proton one', redirectUrl: 'proton-mail-evil://' },
        { name: 'ftp', redirectUrl: 'ftp://mail.proton.me/' },
        { name: 'a javascript url', redirectUrl: 'javascript:alert(1)' },
    ].forEach(({ name, redirectUrl }) => {
        it(`should reject ${name}`, () => {
            expect(call(redirectUrl)).toBe(undefined);
        });
    });

    describe('getIsLocalhostRedirectUrl', () => {
        [
            { name: 'should detect http://localhost', redirectUrl: 'http://localhost/', output: true },
            { name: 'should detect http://localhost with a port', redirectUrl: 'http://localhost:8080/', output: true },
            {
                name: 'should detect http://localhost with a path',
                redirectUrl: 'http://localhost:8080/callback',
                output: true,
            },
            { name: 'should not detect https localhost', redirectUrl: 'https://localhost/', output: false },
            { name: 'should not detect the loopback ip', redirectUrl: 'http://127.0.0.1/', output: false },
            {
                name: 'should not detect a hostname merely prefixed with localhost',
                redirectUrl: 'http://localhost.evil.com/',
                output: false,
            },
            {
                name: 'should not detect userinfo pointing at an external host',
                redirectUrl: 'http://localhost@evil.com/',
                output: false,
            },
            { name: 'should not detect an external domain', redirectUrl: 'https://evil.com/', output: false },
            { name: 'should not detect a proton protocol redirect', redirectUrl: 'proton-mail://', output: false },
        ].forEach(({ name, redirectUrl, output }) => {
            it(name, () => {
                expect(getIsLocalhostRedirectUrl(makeUrl(redirectUrl))).toBe(output);
            });
        });
    });
});
