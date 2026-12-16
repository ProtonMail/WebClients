import { getAppHref, getClientID, resolveClientID } from '../../lib/apps/helper';
import { APPS } from '../../lib/constants';

describe('client ID', () => {
    it('uses the web Lumo client in a regular browser', () => {
        expect(getClientID(APPS.PROTONLUMO)).toBe('web-lumo');
    });

    it.each([
        [APPS.PROTONMAIL, 'web-mail'],
        [APPS.PROTONMEET, 'web-meet'],
        [APPS.PROTONPASS, 'web-pass'],
    ] as const)('uses the base client of %s for Account on an unknown platform', (host, expected) => {
        expect(resolveClientID(APPS.PROTONACCOUNT, host)).toBe(expected);
    });

    describe.each(['macos', 'windows', 'linux'] as const)('on %s', (platform) => {
        it.each([
            [APPS.PROTONMAIL, APPS.PROTONLUMO, 'web-lumo'],
            [APPS.PROTONMAIL, APPS.PROTONDRIVE, 'web-drive'],
            [APPS.PROTONMAIL, APPS.PROTONACCOUNTLITE, 'web-account-lite'],
            [APPS.PROTONMAIL, APPS.PROTONMAIL, `${platform}-mail`],
            [APPS.PROTONMAIL, APPS.PROTONACCOUNT, `${platform}-mail`],
            [APPS.PROTONMAIL, APPS.PROTONCALENDAR, `${platform}-mail`],
            [APPS.PROTONMEET, APPS.PROTONLUMO, 'web-lumo'],
            [APPS.PROTONMEET, APPS.PROTONCALENDAR, 'web-calendar'],
            [APPS.PROTONMEET, APPS.PROTONMEET, `${platform}-meet`],
            [APPS.PROTONMEET, APPS.PROTONACCOUNT, `${platform}-meet`],
            [APPS.PROTONPASS, APPS.PROTONPASS, `${platform}-pass`],
            [APPS.PROTONPASS, APPS.PROTONACCOUNT, `${platform}-pass`],
            [undefined, APPS.PROTONACCOUNT, 'web-account'],
            [undefined, APPS.PROTONLUMO, `${platform}-lumo`],
        ] as const)('host %s resolves %s to %s', (host, app, expected) => {
            expect(resolveClientID(app, host, platform)).toBe(expected);
        });
    });
});

const location = {
    hostname: 'calendar.protonmail.com',
    protocol: 'https:',
    port: '',
};
describe('sso app href', () => {
    it('should produce links relative to the current second level domain', () => {
        expect(getAppHref('/', APPS.PROTONACCOUNT, undefined, location)).toBe(`https://account.protonmail.com`);
    });

    it('should produce links relative to localhost', () => {
        const location = {
            hostname: 'localhost',
            protocol: 'http:',
            port: '',
        };
        expect(getAppHref('/', APPS.PROTONACCOUNT, undefined, location)).toBe(`http://account.localhost`);
    });

    it('should produce links relative to the current top domain', () => {
        const location = {
            hostname: 'protonmail.com',
            protocol: 'https:',
            port: '',
        };
        expect(getAppHref('/', APPS.PROTONACCOUNT, undefined, location)).toBe(`https://account.protonmail.com`);
    });

    it('should produce links relative to the current domain, with a local id', () => {
        expect(getAppHref('/', APPS.PROTONACCOUNT, 1, location)).toBe(`https://account.protonmail.com/u/1`);
    });

    it('should produce links to other apps', () => {
        expect(getAppHref('/', APPS.PROTONCALENDAR, 2, location)).toBe(`https://calendar.protonmail.com/u/2`);
    });

    it('should produce links to other apps with another location', () => {
        const location = {
            hostname: 'test.com',
            protocol: 'https:',
            port: '',
        };
        expect(getAppHref('/', APPS.PROTONCALENDAR, 2, location)).toBe(`https://calendar.test.com/u/2`);
    });

    it('should produce links respecting the port', () => {
        const location = {
            hostname: 'test.com',
            protocol: 'https:',
            port: '4443',
        };
        expect(getAppHref('/', APPS.PROTONCALENDAR, 2, location)).toBe(`https://calendar.test.com:4443/u/2`);
    });

    it('should produce links to other apps with another location', () => {
        const location = {
            hostname: 'test.com',
            protocol: 'https:',
            port: '',
        };
        expect(getAppHref('/', APPS.PROTONCALENDAR, 2, location)).toBe(`https://calendar.test.com/u/2`);
    });

    it('should override protonvpn hostname', () => {
        const location = {
            hostname: 'account.protonvpn.com',
            protocol: 'https:',
            port: '',
        };
        expect(getAppHref('/', APPS.PROTONCALENDAR, 2, location)).toBe(`https://calendar.proton.me/u/2`);
    });

    it('should produce links stripping previous local id basenames', () => {
        const location = {
            hostname: 'account.protonmail.com',
            protocol: 'https:',
            port: '',
        };
        expect(getAppHref('/u/0/mail', APPS.PROTONACCOUNT, 2, location)).toBe(
            `https://account.protonmail.com/u/2/mail`
        );
        expect(getAppHref('/u/0/mail', APPS.PROTONACCOUNT, 0, location)).toBe(
            `https://account.protonmail.com/u/0/mail`
        );
    });
});
