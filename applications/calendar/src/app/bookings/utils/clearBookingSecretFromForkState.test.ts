import { clearBookingSecretFromForkState } from './clearBookingSecretFromForkState';

describe('clearBookingSecretFromForkState', () => {
    beforeEach(() => {
        sessionStorage.clear();
    });

    it('removes the fork states that contain the booking secret and keeps the others', () => {
        sessionStorage.setItem('fstate1', JSON.stringify({ url: 'https://calendar.proton.me/bookings#secret' }));
        sessionStorage.setItem('fstate2', JSON.stringify({ url: '/guest', returnUrl: '/bookings#secret' }));
        sessionStorage.setItem('fstate3', JSON.stringify({ url: 'https://calendar.proton.me/bookings#other' }));
        sessionStorage.setItem('foo', 'not json');
        sessionStorage.setItem('unrelated', '#secret');

        clearBookingSecretFromForkState('secret');

        expect(Object.keys(sessionStorage).sort()).toEqual(['foo', 'fstate3', 'unrelated']);
    });
});
