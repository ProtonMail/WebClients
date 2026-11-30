import { combineReducers } from '@reduxjs/toolkit';

import { membersWithoutRecoveryReducer } from '@proton/account-recovery/organization/membersWithoutRecovery';
import { sessionVerificationReducer } from '@proton/account-security/sessionVerification/slice';
import { authDevicesReducer } from '@proton/account-security/sso/authDevices';
import { memberAuthDevicesReducer } from '@proton/account-security/sso/memberAuthDevices';
import { allowAddressDeletionReducer } from '@proton/account/allowAddressDeletion';
import { appNameReducer } from '@proton/account/appName';
import { domainsAddressesReducer } from '@proton/account/domainsAddresses';
import { membersPageReducer } from '@proton/account/members/membersPage';
import { mspSubsidiariesReducer } from '@proton/account/mspSubsidiaries';
import { passwordPoliciesReducer } from '@proton/account/passwordPolicies';
import { retentionPoliciesReducer } from '@proton/account/retentionPolicies';
import { safetyReviewTelemetryReducer } from '@proton/account/safetyReview/telemetry/safetyReviewTelemetrySlice';
import { samlReducer } from '@proton/account/samlSSO';
import { userOrganizationsReducer } from '@proton/account/userOrganizations';
import { oauthTokenReducer } from '@proton/activation/src/logic/oauthToken';
import { calendarsBootstrapReducer } from '@proton/calendar/calendarBootstrap';
import { calendarSubscriptionsReducer } from '@proton/calendar/calendarSubscriptions';
import { calendarSettingsReducer } from '@proton/calendar/calendarUserSettings';
import { calendarsReducer } from '@proton/calendar/calendars';
import { holidaysDirectoryReducer } from '@proton/calendar/holidaysDirectory';
import { filtersReducer } from '@proton/mail/store/filters';
import { incomingAddressForwardingsReducer } from '@proton/mail/store/forwarding/incoming';
import { outgoingAddressForwardingsReducer } from '@proton/mail/store/forwarding/outgoing';
import { offersDeliveryReducer } from '@proton/offers-delivery/store/slice';
import { sharedReducers } from '@proton/redux-shared-store/sharedReducers';
import { serviceAccountsReducer } from '@proton/service-accounts/slice';

export const rootReducer = combineReducers({
    ...sharedReducers,
    ...offersDeliveryReducer,
    ...passwordPoliciesReducer,
    ...membersWithoutRecoveryReducer,
    ...membersPageReducer,
    ...filtersReducer,
    ...incomingAddressForwardingsReducer,
    ...outgoingAddressForwardingsReducer,
    ...domainsAddressesReducer,
    ...calendarSettingsReducer,
    ...calendarSubscriptionsReducer,
    ...calendarsReducer,
    ...calendarsBootstrapReducer,
    ...holidaysDirectoryReducer,
    ...samlReducer,
    ...allowAddressDeletionReducer,
    ...authDevicesReducer,
    ...memberAuthDevicesReducer,
    ...oauthTokenReducer,
    ...retentionPoliciesReducer,
    ...serviceAccountsReducer,
    ...mspSubsidiariesReducer,
    ...userOrganizationsReducer,
    ...appNameReducer,
    ...safetyReviewTelemetryReducer,
    ...sessionVerificationReducer,
});

export type AccountState = ReturnType<typeof rootReducer>;
