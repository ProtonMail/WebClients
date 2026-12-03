import { afterEach, describe, expect, it, vi } from 'vitest';

import { isShareUrl, toSendableShareUrl } from './attachmentLink';

const PRODUCTION_URL = 'https://drive.proton.me/urls/ABC123_-x#Gen3ratedPw';
const TEST_HOST_URL = 'https://drive.lawrence.proton.black/urls/ABC123_-x#Gen3ratedPw';

describe('isShareUrl', () => {
    it.each([
        ['a production share link', PRODUCTION_URL],
        ['a share link built on a test environment host', TEST_HOST_URL],
    ])('accepts %s', (_, url) => {
        expect(isShareUrl(url)).toBe(true);
    });

    it.each([
        ['plain http', 'http://drive.proton.me/urls/ABC123#pw'],
        ['no token', 'https://drive.proton.me/urls/#pw'],
        ['a path other than /urls/', 'https://drive.proton.me/ABC123#pw'],
        ['/urls/ not at the root', 'https://drive.proton.me/u/0/urls/ABC123#pw'],
        ['a nested path under /urls/', 'https://drive.proton.me/urls/ABC123/extra#pw'],
        ['no password fragment', 'https://drive.proton.me/urls/ABC123'],
        ['an empty password fragment', 'https://drive.proton.me/urls/ABC123#'],
        ['not a URL', 'drive.proton.me/urls/ABC123#pw'],
    ])('rejects %s', (_, url) => {
        expect(isShareUrl(url)).toBe(false);
    });
});

describe('toSendableShareUrl', () => {
    const onHost = (host: string) => vi.stubGlobal('window', { location: { host } });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('sends the link as Drive built it in production', () => {
        onHost('meet.proton.me');

        expect(toSendableShareUrl(TEST_HOST_URL)).toBe(TEST_HOST_URL);
        expect(toSendableShareUrl(PRODUCTION_URL)).toBe(PRODUCTION_URL);
    });

    it.each(['meet.lawrence.proton.black', 'meet.proton.dev', 'meet.proton.dev:4431', 'localhost:8090'])(
        'moves the link to drive.proton.me on %s',
        (host) => {
            onHost(host);

            expect(toSendableShareUrl(TEST_HOST_URL)).toBe(PRODUCTION_URL);
            expect(toSendableShareUrl(PRODUCTION_URL)).toBe(PRODUCTION_URL);
        }
    );

    it.each(['meet.proton.me', 'meet.lawrence.proton.black'])(
        'returns nothing for a link that is not a share link on %s',
        (host) => {
            onHost(host);

            expect(toSendableShareUrl('https://drive.proton.me/ABC123#pw')).toBeUndefined();
        }
    );
});
