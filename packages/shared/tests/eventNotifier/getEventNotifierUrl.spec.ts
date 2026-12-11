import { getEventNotifierConnectionUrl, getEventNotifierUrl } from '../../lib/eventNotifier/getEventNotifierUrl';

describe('getEventNotifierUrl', () => {
    it('should use the event notifier domain of a relative api url', () => {
        expect(
            getEventNotifierUrl({ apiUrl: '/api', origin: 'https://mail.proton.me', useDedicatedDomain: true })
        ).toBe('https://event-notifier.proton.me/v1/events');
    });

    it('should use the event notifier domain of an absolute api url', () => {
        expect(
            getEventNotifierUrl({
                apiUrl: 'https://mail.proton.black/api',
                origin: 'https://account.proton.me',
                useDedicatedDomain: true,
            })
        ).toBe('https://event-notifier.proton.black/v1/events');
    });

    it('should keep the subdomains of the environment', () => {
        expect(
            getEventNotifierUrl({
                apiUrl: '/api/',
                origin: 'https://mail.scientist.proton.black',
                useDedicatedDomain: true,
            })
        ).toBe('https://event-notifier.scientist.proton.black/v1/events');
    });

    it('should fall back to the api url on localhost, keeping the protocol and the port', () => {
        expect(getEventNotifierUrl({ apiUrl: '/api', origin: 'http://localhost:8080', useDedicatedDomain: true })).toBe(
            'http://localhost:8080/api/event-notifier/v1/events'
        );
    });

    it('should fall back to the api url on an IP address', () => {
        expect(
            getEventNotifierUrl({ apiUrl: '/api/', origin: 'http://192.168.1.10:8080', useDedicatedDomain: true })
        ).toBe('http://192.168.1.10:8080/api/event-notifier/v1/events');
    });

    it('should use the api url when the dedicated domain is disabled', () => {
        expect(
            getEventNotifierUrl({ apiUrl: '/api', origin: 'https://mail.proton.me', useDedicatedDomain: false })
        ).toBe('https://mail.proton.me/api/event-notifier/v1/events');
    });
});

describe('getEventNotifierConnectionUrl', () => {
    it('should pass the connection token as a query parameter, since EventSource cannot send headers', () => {
        const url = new URL(getEventNotifierConnectionUrl('https://event-notifier.proton.me/v1/events', 'a.b+c/d'));

        expect(url.origin).toBe('https://event-notifier.proton.me');
        expect(url.pathname).toBe('/v1/events');
        expect(url.searchParams.get('ConnectionToken')).toBe('a.b+c/d');
        expect([...url.searchParams.keys()]).toEqual(['ConnectionToken']);
    });
});
