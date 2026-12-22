import { getProduceForkParameters } from '../../lib/authentication/fork/produce';
import { APPS } from '../../lib/constants';

const getDestination = (value?: string, app = 'proton-mail') => {
    const searchParams = new URLSearchParams({ app });
    if (value !== undefined) {
        searchParams.set('redirectUrl', value);
    }
    return getProduceForkParameters(searchParams).destination;
};

// The tests run on http://localhost:<port>, where the fork goes to http://mail.localhost:<port>/login
const defaultDestination = getDestination()!;

const getForkChallenge = (value?: string) => {
    const searchParams = new URLSearchParams();
    if (value !== undefined) {
        searchParams.set('forkChallenge', value);
    }
    return getProduceForkParameters(searchParams).forkChallenge;
};

const getChildClientID = (value: string | undefined, app: string) => {
    const searchParams = new URLSearchParams({ app });
    if (value !== undefined) {
        searchParams.set('clientId', value);
    }
    return getProduceForkParameters(searchParams).childClientID;
};

describe('getProduceForkParameters', () => {
    describe('destination from the redirectUrl', () => {
        [
            {
                name: 'should go to the fork page on the app hostname',
                value: `https://mail.${window.location.host}/`,
                output: `https://mail.${window.location.host}/login`,
            },
            {
                name: 'should go to the fork page on the new- prefixed app hostname',
                value: `https://new-mail.${window.location.host}/`,
                output: `https://new-mail.${window.location.host}/login`,
            },
            { name: 'should go to a localhost url with its path', value: 'http://localhost:8080/callback' },
            {
                name: 'should go to the proton protocol of the app',
                value: 'proton-mail://',
                output: 'proton-mail://login',
            },
        ].forEach(({ name, value, output = value }) => {
            it(name, () => {
                expect(getDestination(value)?.url.href).toBe(output);
            });
        });

        it('should ask to confirm only a destination off the app hostname', () => {
            expect(getDestination(`https://mail.${window.location.host}/`)?.consent).toBe(undefined);
            expect(getDestination('http://localhost:8080/')?.consent).toBe('redirect');
            expect(getDestination('proton-mail://')?.consent).toBe('desktop');
        });

        [
            { name: 'should be the default when absent', value: undefined },
            { name: 'should be the default when empty', value: '' },
            { name: 'should be the default for a non-parseable value', value: 'not a url' },
            { name: 'should be the default for a path-relative value', value: '/\\\\evil.com' },
            { name: 'should be the default for a protocol-relative value', value: '//evil.com' },
            // The fork would not go there, so nothing should ask to confirm it
            {
                name: 'should be the default for an https url on another domain',
                value: 'https://calendar.example.com/',
            },
            { name: 'should be the default for a plain http url', value: 'http://example.com/' },
            { name: 'should be the default for a javascript url', value: 'javascript:alert(1)' },
            {
                name: 'should be the default for a page that does not consume forks',
                value: `https://mail.${window.location.host}/callback`,
            },
        ].forEach(({ name, value }) => {
            it(name, () => {
                expect(getDestination(value)).toEqual(defaultDestination);
            });
        });
    });

    it('should have no destination when the app is unknown', () => {
        expect(getDestination('http://localhost:8080/login', 'not-an-app')).toBe(undefined);
    });

    it('should not fork to a desktop-only app on the web', () => {
        expect(getProduceForkParameters(new URLSearchParams({ app: APPS.PROTONBRIDGE })).app).toBeUndefined();
    });

    describe('forkChallenge', () => {
        it('should parse the value', () => {
            expect(getForkChallenge('a-challenge-value')).toBe('a-challenge-value');
        });

        it('should keep the value as-is without any validation', () => {
            expect(getForkChallenge(' <not a challenge> ')).toBe(' <not a challenge> ');
        });

        it('should be decoded from its url-encoded form', () => {
            const searchParams = new URLSearchParams('?forkChallenge=a%2Bchallenge%3D%3D');
            expect(getProduceForkParameters(searchParams).forkChallenge).toBe('a+challenge==');
        });

        it('should take the first value when repeated', () => {
            const searchParams = new URLSearchParams('?forkChallenge=first&forkChallenge=second');
            expect(getProduceForkParameters(searchParams).forkChallenge).toBe('first');
        });

        it('should be undefined when absent', () => {
            expect(getForkChallenge()).toBe(undefined);
        });

        it('should be undefined when empty', () => {
            expect(getForkChallenge('')).toBe(undefined);
        });
    });

    describe('childClientID', () => {
        [
            { name: 'should parse the web client id of the app', app: 'proton-mail', value: 'web-mail' },
            { name: 'should parse a windows client id', app: 'proton-pass', value: 'windows-pass' },
            { name: 'should parse a macos client id', app: 'proton-mail', value: 'macos-mail' },
            { name: 'should parse a linux client id', app: 'proton-lumo', value: 'linux-lumo' },
            { name: 'should parse an ios client id', app: 'proton-calendar', value: 'ios-calendar' },
            { name: 'should parse an android client id', app: 'proton-calendar', value: 'android-calendar' },
            { name: 'should parse a cli client id', app: 'proton-pass', value: 'cli-pass' },
            {
                name: "should parse a browser extension's client id for it",
                app: 'proton-pass-extension',
                value: 'browser-pass',
            },
        ].forEach(({ name, app, value }) => {
            it(name, () => {
                expect(getChildClientID(value, app)).toBe(value);
            });
        });

        [
            { name: 'should be undefined when absent', value: undefined },
            { name: 'should be undefined when empty', value: '' },
            { name: 'should be undefined for an unknown platform', value: 'evil-client' },
            { name: 'should be undefined without a platform', value: 'mail' },
            { name: 'should be undefined without an app', value: 'ios-' },
            { name: 'should be undefined for a differently cased platform', value: 'iOS-mail' },
            { name: 'should be undefined for a platform prefixed value', value: 'not-ios-mail' },
            { name: 'should be undefined for another app', value: 'web-calendar' },
            { name: 'should be undefined for a longer product', value: 'web-mail-evil' },
            { name: "should be undefined for a browser extension's client id", value: 'browser-pass' },
            { name: 'should be undefined for a browser client id of the app', value: 'browser-mail' },
            { name: 'should be undefined without a valid app', value: 'web-mail', app: '' },
        ].forEach(({ name, value, app = 'proton-mail' }) => {
            it(name, () => {
                expect(getChildClientID(value, app)).toBe(undefined);
            });
        });

        it("should be undefined for a product that only starts with the app's", () => {
            expect(getChildClientID('web-docs-editor', 'proton-docs')).toBe(undefined);
        });

        it("should be undefined for the web app of a browser extension's product", () => {
            expect(getChildClientID('browser-pass', 'proton-pass')).toBe(undefined);
            expect(getChildClientID('web-pass', 'proton-pass-extension')).toBe(undefined);
        });
    });
});
