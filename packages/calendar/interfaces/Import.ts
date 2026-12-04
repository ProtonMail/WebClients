import type { ICAL_METHOD } from '@proton/shared/lib/calendar/constants';
import type { CalendarCreateEventBlobData } from '@proton/shared/lib/interfaces/calendar/Api';
import type { VisualCalendar } from '@proton/shared/lib/interfaces/calendar/Calendar';
import type { SyncMultipleApiSuccessResponses } from '@proton/shared/lib/interfaces/calendar/Event';
import type { VcalVeventComponent } from '@proton/shared/lib/interfaces/calendar/VcalModel';

import type { ImportEventError } from '../icsSurgery/ImportEventError';
import type { ImportFatalError } from '../import/ImportFatalError';
import type { ImportFileError } from '../import/ImportFileError';

export enum IMPORT_STEPS {
    ATTACHING = 0,
    ATTACHED = 1,
    WARNING_IMPORT_INVITATION = 2,
    WARNING_PARTIAL_IMPORT = 3,
    IMPORTING = 4,
    FINISHED = 5,
}

export interface ImportCalendarModel {
    step: IMPORT_STEPS;
    fileAttached?: File;
    method?: ICAL_METHOD;
    hashedIcs?: string;
    eventsParsed: VcalVeventComponent[];
    totalEncrypted: number;
    totalImported: number;
    visibleErrors: ImportEventError[];
    hiddenErrors: ImportEventError[];
    failure?: ImportFatalError | ImportFileError | Error;
    calendar: VisualCalendar;
    loading: boolean;
}

export interface EncryptedEvent {
    component: VcalVeventComponent;
    data: CalendarCreateEventBlobData;
}

export interface ImportedEvent extends EncryptedEvent {
    response: SyncMultipleApiSuccessResponses;
}
