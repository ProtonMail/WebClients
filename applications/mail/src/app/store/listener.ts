import {
    sessionVerificationEventLoopV5Listener,
    sessionVerificationListener,
} from '@proton/account-security/sessionVerification/listener';
import { startAccountSecurityListener } from '@proton/account/accountSecurity/accountSecurityListener';
import { startAccountSessionsListener } from '@proton/account/accountSessions/listener';
import { bootstrapEvent } from '@proton/account/bootstrap/action';
import { ktSelfAuditListener } from '@proton/account/kt/selfAuditListener';
import { startPersistListener } from '@proton/account/persist/listener';
import { startListeningToPlanNameChange } from '@proton/account/subscription/startListeningToPlanNameChange';
import { startCalendarEventListener } from '@proton/calendar/calendars/listener';
import { startHolidaysDirectoryListener } from '@proton/calendar/holidaysDirectory/listener';
import { startOffersDeliveryListener } from '@proton/offers-delivery/store/listener';
import { mailSettingsHeartbeatListener } from '@proton/redux-shared-store/settingsHeartbeat/mailSettingsHeartbeatListener';
import { startSharedListening } from '@proton/redux-shared-store/sharedListeners';

import { startCategoriesUnseenListener } from './categories/categoriesUnseenListener';
import { startElementsListener } from './elements/elementsListener';
import { startIncomingDefaultListener } from './incomingDefaults/incomingDefaultListener';
import { getMailPersistedState } from './persistReducer';
import { startSearchChangeListener } from './search/searchChangeListener';
import type { AppStartListening } from './store';
import { startTrackerContextListener } from './trackerContextListener';

export const start = ({ startListening }: { startListening: AppStartListening }) => {
    startSharedListening(startListening);
    startCalendarEventListener(startListening);
    startHolidaysDirectoryListener(startListening);
    startAccountSecurityListener(startListening);
    startListeningToPlanNameChange(startListening);
    startTrackerContextListener(startListening);
    mailSettingsHeartbeatListener(startListening);
    startPersistListener(startListening, getMailPersistedState);
    startAccountSessionsListener(startListening);
    startIncomingDefaultListener(startListening);
    startElementsListener(startListening);
    startCategoriesUnseenListener(startListening);
    startSearchChangeListener(startListening);
    sessionVerificationListener(startListening);
    sessionVerificationEventLoopV5Listener(startListening);
    startOffersDeliveryListener(startListening, { appReady: bootstrapEvent });
    ktSelfAuditListener(startListening);
};
