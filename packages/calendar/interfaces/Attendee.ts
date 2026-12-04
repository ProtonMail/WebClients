import type { ATTENDEE_STATUS_API } from '@proton/shared/lib/calendar/constants';
import type {
    VcalAttendeeProperty,
    VcalAttendeePropertyParameters,
} from '@proton/shared/lib/interfaces/calendar/VcalModel';

export interface AttendeeClearPartResult {
    status: ATTENDEE_STATUS_API;
    token: string;
}

interface AttendeeParameters extends VcalAttendeePropertyParameters {
    'x-pm-token': string;
}
export interface AttendeePart extends VcalAttendeeProperty {
    parameters: AttendeeParameters;
}
