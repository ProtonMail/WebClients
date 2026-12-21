import { requestFork } from '../../lib/authentication/fork/consume';
import { getReturnUrlParameter } from '../../lib/authentication/returnUrl';
import { APPS } from '../../lib/constants';
import { replaceUrl } from '../../lib/helpers/browser';
import { assignUrl } from '../../lib/helpers/location';

vi.mock('../../lib/helpers/browser', async (importOriginal) => {
    return {
        ...(await importOriginal<object>()),
        replaceUrl: vi.fn(),
    };
});

vi.mock('../../lib/helpers/location', () => ({ assignUrl: vi.fn() }));

const getAuthorizeParams = () => {
    return new URL(`${vi.mocked(replaceUrl).mock.calls[0][0]}`, window.location.origin).searchParams;
};

describe('requestFork', () => {
    beforeEach(() => {
        vi.mocked(replaceUrl).mockReset();
        vi.mocked(assignUrl).mockReset();
        sessionStorage.clear();
    });

    it('asks account to bring the fork to the entry path, and keeps the url to return to in the fork state', () => {
        requestFork({
            fromApp: APPS.PROTONCALENDAR,
            extra: { returnUrl: '/bookings#booking-secret', forkEntryPath: '/bookings' },
        });

        expect(getReturnUrlParameter(getAuthorizeParams())).toBe('/bookings');
        expect(`${vi.mocked(replaceUrl).mock.calls[0][0]}`).not.toContain('booking-secret');
    });

    it('leaves the fork to come back to /login without an entry path', () => {
        requestFork({ fromApp: APPS.PROTONCALENDAR, extra: { returnUrl: '/bookings#booking-secret' } });

        expect(getAuthorizeParams().has('returnUrl')).toBe(false);
    });

    it('sends the secret inside the state, and does not save it with the fork state', () => {
        requestFork({ fromApp: APPS.PROTONCALENDAR, extra: { roundTripSecret: 'secret' } });

        const [state, secret] = getAuthorizeParams().get('state')!.split('.');
        expect(secret).toBe('secret');
        expect(sessionStorage.getItem(`f${state}`)).not.toContain('secret');
    });

    it('replaces the page by default, and pushes a new entry when asked', () => {
        requestFork({ fromApp: APPS.PROTONTRANSLATE });
        expect(replaceUrl).toHaveBeenCalledTimes(1);
        expect(assignUrl).not.toHaveBeenCalled();

        requestFork({ fromApp: APPS.PROTONTRANSLATE, navigation: 'push' });
        expect(replaceUrl).toHaveBeenCalledTimes(1);
        expect(assignUrl).toHaveBeenCalledWith(expect.stringContaining('/authorize?'));
    });
});
