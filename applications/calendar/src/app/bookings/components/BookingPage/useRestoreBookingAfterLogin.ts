import { useEffect, useRef } from 'react';

import { fromTimestampToUTCDate } from '../../../containers/bookings/utils/timeHelpers';
import { type BookingTimeslot, useBookingStore } from '../../booking.store';
import { useBookingsProvider } from '../../entryPoints/BookingsExternalProvider';
import { clearBookingPendingDraft, consumeBookingPendingDraft } from '../../utils/bookingPendingDraft';
import { clearBookingSecretFromForkState } from '../../utils/clearBookingSecretFromForkState';

/**
 * A guest who booked with a Proton address is sent to the login, then comes back to the logged in booking page.
 * This reopens the booking modal on the slot they chose, with the name and email they had typed.
 */
export const useRestoreBookingAfterLogin = (
    openBookingModal: (slot: BookingTimeslot, values: { name: string; email: string }) => void
) => {
    const { isGuest, draftKey } = useBookingsProvider();
    const bookingUID = useBookingStore((state) => state.bookingDetails?.bookingUID);
    const setSelectedTimezone = useBookingStore((state) => state.setSelectedTimezone);
    const hasRestored = useRef(false);

    // The login leaves the booking secret in session storage, remove it now that the page is loaded
    useEffect(() => {
        clearBookingSecretFromForkState(window.location.hash.substring(1));
    }, []);

    useEffect(() => {
        // The login ends on the logged in page, so a guest page means they gave up. Forget the draft, or it
        // would reopen the modal the next time they come back logged in.
        if (isGuest) {
            clearBookingPendingDraft();
            return;
        }

        if (!bookingUID || hasRestored.current) {
            return;
        }
        hasRestored.current = true;

        void consumeBookingPendingDraft(bookingUID, draftKey).then((draft) => {
            if (!draft) {
                return;
            }

            setSelectedTimezone(draft.timezone);
            openBookingModal(
                { ...draft.slot, tzDate: fromTimestampToUTCDate(draft.slot.startTime, draft.timezone) },
                { name: draft.name, email: draft.email }
            );
        });
    }, [isGuest, bookingUID, draftKey, setSelectedTimezone, openBookingModal]);
};
