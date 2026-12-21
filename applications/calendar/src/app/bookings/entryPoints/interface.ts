import type { UnauthenticatedApi } from '@proton/shared/lib/unauthApi/unAuthenticatedApi';

import type { BookingsStore } from '../../store/bookingsStore';

export interface BookingBootstrapResult {
    store: BookingsStore;
    /** Opens the booking draft kept during the login, see `useRestoreBookingAfterLogin` */
    draftKey?: string;
}

export interface BookingGuestBootstrapResult extends BookingBootstrapResult {
    unauthenticatedApi: UnauthenticatedApi;
}
