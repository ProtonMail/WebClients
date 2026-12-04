import type { SessionKey } from '@protontech/crypto';

import type { EVENT_VERIFICATION_STATUS } from '@proton/shared/lib/calendar/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { VcalAttendeeProperty, VcalVeventComponent } from '@proton/shared/lib/interfaces/calendar/VcalModel';

export interface SelfAddressData {
    isOrganizer: boolean;
    isAttendee: boolean;
    selfAttendee?: VcalAttendeeProperty;
    selfAddress?: Address;
    selfAttendeeIndex?: number;
}

export interface CalendarEventEncryptionData {
    encryptingAddressID?: string;
    sharedSessionKey?: SessionKey;
    calendarSessionKey?: SessionKey;
}

export type DecryptedVeventResult = {
    veventComponent: VcalVeventComponent;
    hasDefaultNotifications: boolean;
    verificationStatus: EVENT_VERIFICATION_STATUS;
    selfAddressData: SelfAddressData;
    encryptionData: CalendarEventEncryptionData;
};
