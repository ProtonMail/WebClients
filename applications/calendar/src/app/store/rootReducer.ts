import { combineReducers } from '@reduxjs/toolkit';

import { sessionVerificationReducer } from '@proton/account-security/sessionVerification/slice';
import { breachesCountReducer } from '@proton/account/breaches/breachNotificationsSlice';
import { oauthTokenReducer } from '@proton/activation/src/logic/oauthToken';
import { internalBookingReducer } from '@proton/calendar/bookings/store';
import { calendarsBootstrapReducer } from '@proton/calendar/calendarBootstrap';
import { calendarSubscriptionsReducer } from '@proton/calendar/calendarSubscriptions';
import { calendarSettingsReducer } from '@proton/calendar/calendarUserSettings';
import { calendarsReducer } from '@proton/calendar/calendars';
import { holidaysDirectoryReducer } from '@proton/calendar/holidaysDirectory';
import { offersDeliveryReducer } from '@proton/offers-delivery/store/slice';
import { sharedReducers } from '@proton/redux-shared-store/sharedReducers';

import { busySlotsReducer } from './busySlots/busySlotsSlice';
import { eventsReducer } from './events/eventsSlice';

export const rootReducer = combineReducers({
    ...sharedReducers,
    ...offersDeliveryReducer,
    ...calendarsReducer,
    ...calendarsBootstrapReducer,
    ...calendarSettingsReducer,
    ...calendarSubscriptionsReducer,
    ...holidaysDirectoryReducer,
    ...busySlotsReducer,
    ...breachesCountReducer,
    ...eventsReducer,
    ...oauthTokenReducer,
    ...internalBookingReducer,
    ...sessionVerificationReducer,
});

export type CalendarState = ReturnType<typeof rootReducer>;
