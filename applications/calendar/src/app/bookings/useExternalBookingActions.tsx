import { useRef } from 'react';
import { useHistory } from 'react-router-dom';

import { c } from 'ttag';

import { useGetAddresses } from '@proton/account/addresses/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { useGetVtimezonesMap } from '@proton/calendar-settings/hooks/useGetVtimezonesMap';
import { confirmBookingSlot } from '@proton/calendar/api/calendarBookings';
import { extractBookingUidFromSecret } from '@proton/calendar/bookings/crypto/bookingEncryption';
import { useGetCalendarKeys } from '@proton/calendar/calendarBootstrap/keys';
import { useGetCalendarUserSettings } from '@proton/calendar/calendarUserSettings/hooks';
import { useGetCanonicalEmailsMap } from '@proton/components/hooks/useGetCanonicalEmailsMap';
import { useSaveMeeting } from '@proton/meet/hooks/useSaveMeeting';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { ForkType } from '@proton/shared/lib/authentication/fork/constants';
import { requestFork } from '@proton/shared/lib/authentication/fork/consume';
import { APPS, HTTP_STATUS_CODE } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { traceError } from '@proton/shared/lib/helpers/sentry';

import { useBookingStore } from './booking.store';
import type { BookingTimeslot } from './booking.store';
import { prepareBookingSubmission } from './bookingSubmissionUtils';
import { BOOKING_FORK_ENTRY_PATH } from './constants';
import { useBookingsProvider } from './entryPoints/BookingsExternalProvider';
import { getBookingSharedKeyPacket } from './utils/attendeeSharedKeyPacketHelper';
import { saveBookingPendingDraft } from './utils/bookingPendingDraft';

interface AttendeeInfo {
    name: string;
    email: string;
}

export const useExternalBookingActions = () => {
    const api = useApi();
    const bookingDetails = useBookingStore((state) => state.bookingDetails);
    const setSelectedBookingSlot = useBookingStore((state) => state.setSelectedBookingSlot);
    const selectedTimezone = useBookingStore((state) => state.selectedTimezone);
    const saveMeeting = useSaveMeeting();
    const getVTimezonesMap = useGetVtimezonesMap();
    const getCanonicalEmailsMap = useGetCanonicalEmailsMap();
    const { createNotification } = useNotifications();

    const history = useHistory();
    const { isGuest } = useBookingsProvider();

    const getCalendarKeys = useGetCalendarKeys();
    const getAddresses = useGetAddresses();
    const getCalendarUserSettings = useGetCalendarUserSettings();

    const bookingSecretBase64Url = history.location.hash.substring(1);
    const hasRequestedLogin = useRef(false);
    // Only in memory, it travels through the login with the redirect
    const draftKey = useRef<string | undefined>(undefined);

    const submitBooking = async (timeslot: BookingTimeslot, attendeeInfo: AttendeeInfo) => {
        hasRequestedLogin.current = false;
        if (!bookingDetails) {
            throw new Error('Booking details not available');
        }

        try {
            const bookingUidBase64Url = await extractBookingUidFromSecret(bookingSecretBase64Url);

            const attendeeSharedKey = await getBookingSharedKeyPacket({
                isGuest,
                bookingDetails,
                getAddresses,
                getCalendarUserSettings,
                getCalendarKeys,
                attendeeEmail: attendeeInfo.email,
            });

            if (!attendeeSharedKey) {
                throw new Error('Failed to generate attendee shared key');
            }

            if (attendeeSharedKey.attendeeSharedKeyPacket.type === 'disabled_address') {
                createNotification({
                    type: 'error',
                    text: c('Error').t`Cannot create a booking with a disabled address`,
                });
                return;
            }

            const attendeeSharedKeyPacket =
                attendeeSharedKey.attendeeSharedKeyPacket.type === 'success'
                    ? attendeeSharedKey.attendeeSharedKeyPacket.keyPacket
                    : undefined;

            const submissionData = await prepareBookingSubmission({
                timeslot,
                bookingDetails,
                attendeeName: attendeeInfo.name,
                attendeeEmail: attendeeInfo.email,
                organizerName: bookingDetails.inviterDisplayName || '',
                organizerEmail: bookingDetails.inviterEmail,
                saveMeeting,
                getCanonicalEmailsMap,
                getVTimezonesMap,
                sharedSessionKey: attendeeSharedKey.sharedSessionKey,
            });

            await api({
                ...confirmBookingSlot(bookingUidBase64Url, timeslot.id, {
                    ContentPart: submissionData.contentPart,
                    TimePart: submissionData.timePart,
                    AttendeeData: submissionData.attendeeData,
                    AttendeeToken: submissionData.attendeeToken,
                    AttendeeSharedKeyPacket: attendeeSharedKeyPacket,
                    SharedKeyPacket: attendeeSharedKey.sharedKeyPacket,
                    EmailData: {
                        Name: submissionData.emailData.name,
                        Email: submissionData.emailData.email,
                        Subject: submissionData.emailData.subject,
                        Body: submissionData.emailData.body,
                        Title: submissionData.emailData.title,
                        Location: submissionData.emailData.location,
                        Description: submissionData.emailData.description,
                        Ics: submissionData.ics,
                        Timezone: selectedTimezone,
                        Type: 'external',
                    },
                    MeetingLinkName: submissionData.meetingLinkName,
                }),
                // Both cases are explained inside the modal, so the API layer must not show a notification:
                // a guest is offered the login, a logged in user is told the address is not theirs.
                silence: [API_CUSTOM_ERROR_CODES.NOT_ALLOWED],
            });

            setSelectedBookingSlot(timeslot);
            history.push(`/bookings/success#${bookingSecretBase64Url}`);
            return 'success';
        } catch (error: unknown) {
            const { status, code } = getApiError(error);
            if (status === HTTP_STATUS_CODE.FORBIDDEN && code === API_CUSTOM_ERROR_CODES.NOT_ALLOWED) {
                if (!isGuest) {
                    // Logged in with an account that does not own the address, the modal offers to switch account
                    return 'wrong-account';
                }

                // The booker used a Proton address, so they have to prove they own it by logging in
                // Keep what the booker entered, the modal then offers the login (see redirectToLogin)
                draftKey.current = await saveBookingPendingDraft({
                    bookingUID: bookingDetails.bookingUID,
                    slot: timeslot,
                    timezone: selectedTimezone,
                    name: attendeeInfo.name,
                    email: attendeeInfo.email,
                });
                return 'login-required';
            }

            traceError(error);
            throw error;
        }
    };

    const requestBookingFork = (forkType?: ForkType) =>
        requestFork({
            fromApp: APPS.PROTONCALENDAR,
            forkType,
            // Back from account returns to the booking page, which offers the form again (see BookSlotModal)
            navigation: 'push',
            extra: {
                // Come back to the logged in booking page, not to the guest one
                returnUrl: `/bookings#${bookingSecretBase64Url}`,
                // No unauthenticatedReturnUrl: it is sent to the account as a query parameter and would
                // leak the booking secret, and without a session it would skip the login screen.
                // The booking page is another document than /login: the fork comes straight back to it, so the
                // draft key stays in memory.
                forkEntryPath: BOOKING_FORK_ENTRY_PATH,
                // Decrypts the saved name and email once the booker is back
                roundTripSecret: draftKey.current,
            },
        });

    const redirectToLogin = () => {
        // The countdown, the button and Enter can all ask for it, the login must start only once
        if (hasRequestedLogin.current) {
            return;
        }
        hasRequestedLogin.current = true;

        requestBookingFork();
    };

    // A logged in user whose account does not own the address can pick another account, and come back to the form
    const switchAccount = async (timeslot: BookingTimeslot, attendeeInfo: AttendeeInfo) => {
        draftKey.current = await saveBookingPendingDraft({
            bookingUID: bookingDetails?.bookingUID ?? '',
            slot: timeslot,
            timezone: selectedTimezone,
            name: attendeeInfo.name,
            email: attendeeInfo.email,
        });
        requestBookingFork(ForkType.SWITCH);
    };

    return {
        bookingSecretBase64Url,
        redirectToLogin,
        switchAccount,
        bookingDetails,
        submitBooking,
    };
};
