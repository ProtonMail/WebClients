import { renderHook } from '@testing-library/react';
import { vi } from 'vitest';

import { ForkType } from '@proton/shared/lib/authentication/fork/constants';
import { requestFork } from '@proton/shared/lib/authentication/fork/consume';

import type { BookingDetails, BookingTimeslot } from './booking.store';
import { useBookingStore } from './booking.store';
import { useExternalBookingActions } from './useExternalBookingActions';
import { consumeBookingPendingDraft } from './utils/bookingPendingDraft';

const mockApi = vi.fn();
const mockCreateNotification = vi.fn();
const mockHistory = { location: { hash: '#secret' }, push: vi.fn() };
let mockIsGuest = true;

vi.mock('react-router-dom', () => ({ useHistory: () => mockHistory }));
vi.mock('@proton/account/addresses/hooks', () => ({ useGetAddresses: () => vi.fn() }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => mockApi }));
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));
vi.mock('@proton/calendar-settings/hooks/useGetVtimezonesMap', () => ({ useGetVtimezonesMap: () => vi.fn() }));
vi.mock('@proton/calendar/bookings/crypto/bookingEncryption', () => ({
    extractBookingUidFromSecret: vi.fn().mockResolvedValue('uid-base64'),
}));
vi.mock('@proton/calendar/calendarBootstrap/keys', () => ({ useGetCalendarKeys: () => vi.fn() }));
vi.mock('@proton/calendar/calendarUserSettings/hooks', () => ({ useGetCalendarUserSettings: () => vi.fn() }));
vi.mock('@proton/components/hooks/useGetCanonicalEmailsMap', () => ({ useGetCanonicalEmailsMap: () => vi.fn() }));
vi.mock('@proton/meet/hooks/useSaveMeeting', () => ({ useSaveMeeting: () => vi.fn() }));
vi.mock('@proton/shared/lib/authentication/fork/consume', () => ({ requestFork: vi.fn() }));
vi.mock('@proton/shared/lib/helpers/sentry', () => ({ traceError: vi.fn() }));
vi.mock('./entryPoints/BookingsExternalProvider', () => ({ useBookingsProvider: () => ({ isGuest: mockIsGuest }) }));
vi.mock('./utils/attendeeSharedKeyPacketHelper', () => ({
    getBookingSharedKeyPacket: vi.fn().mockResolvedValue({
        attendeeSharedKeyPacket: { type: 'success', keyPacket: 'packet' },
        sharedSessionKey: 'key',
        sharedKeyPacket: 'shared',
    }),
}));
vi.mock('./bookingSubmissionUtils', () => ({
    prepareBookingSubmission: vi.fn().mockResolvedValue({ emailData: {}, ics: '' }),
}));

const timeslot: BookingTimeslot = {
    id: 'slot-1',
    tzDate: new Date('2025-01-01T10:00:00Z'),
    startTime: 1735725600,
    endTime: 1735729200,
    timezone: 'UTC',
    detachedSignature: 'signature',
};

const notAllowedError = { status: 403, data: { Code: 2011, Error: 'Not allowed' } };

const consumeBookingPendingDraftPeek = () => {
    const raw = sessionStorage.getItem('booking-pending-draft');
    return raw ? JSON.parse(raw) : undefined;
};

describe('useExternalBookingActions, Proton booker login', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        sessionStorage.clear();
        mockIsGuest = true;
        useBookingStore.setState({
            // SAFETY: the hook only reads bookingUID, so the other booking details are not needed here
            bookingDetails: { bookingUID: 'booking-uid', inviterEmail: 'organizer@proton.me' } as BookingDetails,
            selectedTimezone: 'Europe/Zurich',
        });
    });

    it('keeps a draft and asks the modal for the login step on a not allowed error', async () => {
        mockApi.mockRejectedValue(notAllowedError);
        const { result } = renderHook(() => useExternalBookingActions());

        const outcome = await result.current.submitBooking(timeslot, { name: 'Jane', email: 'jane@proton.me' });

        expect(outcome).toBe('login-required');
        // Nothing redirects by itself, the modal explains first
        expect(requestFork).not.toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalled();
        // Only the booking UID is readable in the storage
        expect(Object.keys(consumeBookingPendingDraftPeek()).sort()).toEqual(['bookingUID', 'encryptedDraft']);
        expect(sessionStorage.getItem('booking-pending-draft')).not.toMatch(/jane|Europe\/Zurich/);
    });

    it('sends the booker to the logged in booking page, without the secret in the login URL', async () => {
        const { result } = renderHook(() => useExternalBookingActions());
        await result.current.submitBooking(timeslot, { name: 'Jane', email: 'jane@proton.me' });

        result.current.redirectToLogin();

        expect(requestFork).toHaveBeenCalledWith(
            expect.objectContaining({
                extra: expect.objectContaining({ returnUrl: '/bookings#secret', forkEntryPath: '/bookings' }),
            })
        );
        expect(vi.mocked(requestFork).mock.calls[0][0].extra).not.toHaveProperty('unauthenticatedReturnUrl');

        // The key that comes back with the login opens the draft
        const draftKey = vi.mocked(requestFork).mock.calls[0][0].extra!.roundTripSecret;
        expect(await consumeBookingPendingDraft('booking-uid', draftKey)).toMatchObject({
            name: 'Jane',
            email: 'jane@proton.me',
        });
    });

    it('keeps the form and opens the account switcher, to come back to the same booking', async () => {
        mockIsGuest = false;
        const { result } = renderHook(() => useExternalBookingActions());

        await result.current.switchAccount(timeslot, { name: 'Jane', email: 'jane@proton.me' });

        expect(requestFork).toHaveBeenCalledWith(
            expect.objectContaining({
                forkType: ForkType.SWITCH,
                extra: expect.objectContaining({ returnUrl: '/bookings#secret', roundTripSecret: expect.any(String) }),
            })
        );
        const draftKey = vi.mocked(requestFork).mock.calls[0][0].extra!.roundTripSecret;
        expect(await consumeBookingPendingDraft('booking-uid', draftKey)).toMatchObject({
            name: 'Jane',
            email: 'jane@proton.me',
        });
    });

    it('starts the login only once, whatever asks for it', async () => {
        mockApi.mockRejectedValue(notAllowedError);
        const { result } = renderHook(() => useExternalBookingActions());
        await result.current.submitBooking(timeslot, { name: 'Jane', email: 'jane@proton.me' });

        result.current.redirectToLogin();
        result.current.redirectToLogin();

        expect(requestFork).toHaveBeenCalledTimes(1);
    });

    it('reports a wrong account to a logged in user, without a notification or a redirect', async () => {
        mockIsGuest = false;
        mockApi.mockRejectedValue(notAllowedError);
        const { result } = renderHook(() => useExternalBookingActions());

        const outcome = await result.current.submitBooking(timeslot, { name: 'Jane', email: 'jane@proton.me' });

        expect(outcome).toBe('wrong-account');
        expect(mockApi).toHaveBeenCalledWith(expect.objectContaining({ silence: [2011] }));
        expect(requestFork).not.toHaveBeenCalled();
        expect(await consumeBookingPendingDraft('booking-uid', 'any')).toBeUndefined();
    });

    it('still throws other errors for a logged in user', async () => {
        mockIsGuest = false;
        const serverError = { status: 500, data: { Code: 1, Error: 'Server error' } };
        mockApi.mockRejectedValue(serverError);
        const { result } = renderHook(() => useExternalBookingActions());

        await expect(result.current.submitBooking(timeslot, { name: 'Jane', email: 'jane@proton.me' })).rejects.toBe(
            serverError
        );
    });
});
