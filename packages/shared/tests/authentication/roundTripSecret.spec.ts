import { getForkStateData } from '../../lib/authentication/fork/forkState';
import { getConsumeForkParameters } from '../../lib/authentication/fork/getConsumeForkParameters';

const key = crypto.getRandomValues(new Uint8Array(32)).toBase64({ alphabet: 'base64url', omitPadding: true });

describe('round trip secret', () => {
    beforeEach(() => sessionStorage.clear());

    it('splits the secret from the state', () => {
        const params = new URLSearchParams({ selector: 'selector', sk: key, state: 'abc.def' });
        expect(getConsumeForkParameters(params)).toMatchObject({ state: 'abc', roundTripSecret: 'def' });
    });

    it('has no secret for a plain state', () => {
        const params = new URLSearchParams({ selector: 'selector', sk: key, state: 'abc' });
        expect(getConsumeForkParameters(params)).toMatchObject({ state: 'abc', roundTripSecret: undefined });
    });

    it('passes the secret along, outside of the url to come back to', () => {
        sessionStorage.setItem('fabc', JSON.stringify({ url: '/', returnUrl: '/bookings#hash' }));
        expect(getForkStateData('abc', { roundTripSecret: 'def' } as any)).toMatchObject({
            url: '/bookings#hash',
            roundTripSecret: 'def',
        });
    });
});
