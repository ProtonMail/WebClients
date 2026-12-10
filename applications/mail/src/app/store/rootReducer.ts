import { combineReducers } from '@reduxjs/toolkit';

import { sessionVerificationReducer } from '@proton/account-security/sessionVerification/slice';
import { securityCenterReducer } from '@proton/account/accountSecurity/accountSecuritySlice';
import { breachesCountReducer } from '@proton/account/breaches/breachNotificationsSlice';
import { domainsAddressesReducer } from '@proton/account/domainsAddresses';
import { protonDomainsReducer } from '@proton/account/protonDomains';
import { retentionPoliciesReducer } from '@proton/account/retentionPolicies';
import { internalBookingReducer } from '@proton/calendar/bookings/store';
import { calendarsBootstrapReducer } from '@proton/calendar/calendarBootstrap';
import { calendarSettingsReducer } from '@proton/calendar/calendarUserSettings';
import { calendarsReducer } from '@proton/calendar/calendars';
import { holidaysDirectoryReducer } from '@proton/calendar/holidaysDirectory';
import { composersReducer } from '@proton/mail-composer/store/composers/composersSlice';
import { conversationCountsReducer } from '@proton/mail/store/counts/conversationCountsSlice';
import { messageCountsReducer } from '@proton/mail/store/counts/messageCountsSlice';
import { filtersReducer } from '@proton/mail/store/filters';
import { offersDeliveryReducer } from '@proton/offers-delivery/store/slice';
import { sharedReducers } from '@proton/redux-shared-store/sharedReducers';

import { attachmentDriveSavesReducer } from './attachmentDriveSaves/attachmentDriveSavesSlice';
import { attachmentsReducer } from './attachments/attachmentsSlice';
import { contactsReducer } from './contacts/contactsSlice';
import { conversationsReducer } from './conversations/conversationsSlice';
import { elementsReducer } from './elements/elementsSlice';
import { incomingDefaultsReducer } from './incomingDefaults/incomingDefaultsSlice';
import { layoutReducer } from './layout/layoutSlice';
import { messagesReducer } from './messages/messagesSlice';
import { newsletterSubscriptionsReducer } from './newsletterSubscriptions/newsletterSubscriptionsSlice';
import { oneTimeCodesReducer } from './oneTimeCodes/oneTimeCodesSlice';
import { snoozeReducer } from './snooze/snoozeSlice';

export const rootReducer = combineReducers({
    ...sharedReducers,
    ...offersDeliveryReducer,
    ...filtersReducer,
    ...messageCountsReducer,
    ...conversationCountsReducer,
    ...calendarsReducer,
    ...calendarsBootstrapReducer,
    ...internalBookingReducer,
    ...calendarSettingsReducer,
    ...holidaysDirectoryReducer,
    ...attachmentsReducer,
    ...attachmentDriveSavesReducer,
    ...composersReducer,
    ...contactsReducer,
    ...conversationsReducer,
    ...elementsReducer,
    ...incomingDefaultsReducer,
    ...layoutReducer,
    ...messagesReducer,
    ...snoozeReducer,
    ...securityCenterReducer,
    ...breachesCountReducer,
    ...protonDomainsReducer,
    ...domainsAddressesReducer,
    ...retentionPoliciesReducer,
    ...newsletterSubscriptionsReducer,
    ...sessionVerificationReducer,
    ...oneTimeCodesReducer,
});

export type MailState = ReturnType<typeof rootReducer>;
