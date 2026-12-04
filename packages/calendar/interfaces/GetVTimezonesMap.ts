import type { VcalVtimezoneComponent } from '@proton/shared/lib/interfaces/calendar/VcalModel';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';

export interface VTimezoneObject {
    vtimezone: VcalVtimezoneComponent;
    vtimezoneString: string;
}

export type GetVTimezonesMap = (tzids: string[]) => Promise<SimpleMap<VTimezoneObject>>;
