import { SessionSource } from '../../lib/authentication/SessionInterface';
import {
    type ProduceForkParametersFull,
    type ProduceForkPayload,
    getProduceForkParameters,
    getProduceForkUrl,
} from '../../lib/authentication/fork/produce';

const payload: ProduceForkPayload = {
    selector: 'selector',
    state: 'state',
    key: 'key',
    persistent: false,
    trusted: false,
    forkType: undefined,
    forkVersion: 1,
    source: SessionSource.Proton,
    app: 'proton-mail',
    encryptedPayload: { payloadVersion: 2, payloadType: 'default' },
};

/** Where the fork goes for the given `/authorize` search parameters, without its hash */
const getForkUrl = (search: string) => {
    const parameters = getProduceForkParameters(new URLSearchParams(search));
    const url = getProduceForkUrl({ ...payload, app: parameters.app! }, {
        ...parameters,
        app: parameters.app!,
        localID: undefined,
    } as ProduceForkParametersFull);
    expect(url.hash).toContain('selector=selector');
    return `${url.protocol}//${url.host}${url.pathname}${url.search}`;
};

// The tests run on http://localhost:<port>, where the fork goes to http://mail.localhost:<port>
const mailOrigin = new URL(getForkUrl('app=proton-mail')).origin;
const calendarOrigin = mailOrigin.replace('mail.', 'calendar.');
// Redirect urls must be https on the fork's hostname and port
const redirectOrigin = `https://mail.${window.location.host}`;

const getLandingForkUrl = (redirectUrl: string) =>
    getForkUrl(`app=proton-mail&redirectUrl=${encodeURIComponent(redirectUrl)}`);
const getReturnForkUrl = (path: string, app = 'proton-mail') =>
    getForkUrl(`app=${app}&returnUrl=${encodeURIComponent(path)}`);

describe('getProduceForkUrl', () => {
    it('should go to the fork path by default', () => {
        expect(getForkUrl('app=proton-mail')).toBe(`${mailOrigin}/login`);
    });

    it('should go to the fork path on the host of the redirect url', () => {
        expect(getLandingForkUrl(`${redirectOrigin}/`)).toBe(`${redirectOrigin}/login`);
        expect(getLandingForkUrl(`https://new-mail.${window.location.host}/`)).toBe(
            `https://new-mail.${window.location.host}/login`
        );
    });

    it('should go to the booking page of calendar with its search', () => {
        expect(getReturnForkUrl('/bookings?a=1', 'proton-calendar')).toBe(`${calendarOrigin}/bookings?a=1`);
    });

    it('should keep the path of a localhost redirect url, which the user confirms', () => {
        expect(getLandingForkUrl('http://localhost:8080/callback')).toBe('http://localhost:8080/callback');
    });

    ['/callback', '/login/x', '/bookings', '/api/x', '//api/x', '/%61pi/x', '/x/../api/x'].forEach((path) => {
        it(`should go to the fork path instead of the redirect url path ${path}`, () => {
            expect(getLandingForkUrl(`${redirectOrigin}${path}`)).toBe(`${mailOrigin}/login`);
        });
    });

    ['/other-login?test=1', '/bookings', '/api/x', '/u/0/api/x', '/%61pi/x', '/x/../api/x'].forEach((path) => {
        it(`should go to the fork path instead of the return url ${path}`, () => {
            expect(getReturnForkUrl(path)).toBe(`${mailOrigin}/login`);
        });
    });

    it("should go to the fork path instead of a return url that is not calendar's booking page", () => {
        expect(getReturnForkUrl('/bookings/x', 'proton-calendar')).toBe(`${calendarOrigin}/login`);
    });
});
