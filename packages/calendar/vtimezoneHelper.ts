import type { VcalVeventComponent } from '@proton/shared/lib/interfaces/calendar/VcalModel';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';
import isTruthy from '@proton/utils/isTruthy';

import type { GetVTimezonesMap } from './interfaces/GetVTimezonesMap';
import { getPropertyTzid } from './vcalHelper';

interface Params {
    vevents?: VcalVeventComponent[];
    tzids?: string[];
    getVTimezonesMap: GetVTimezonesMap;
}
export const getUniqueVtimezones = async ({ vevents = [], tzids = [], getVTimezonesMap }: Params) => {
    const uniqueTzidsMap = [...tzids, ...vevents].reduce<SimpleMap<boolean>>((acc, item) => {
        if (typeof item === 'string') {
            acc[item] = true;
            return acc;
        }
        const { dtstart, dtend } = item;
        const startTzid = getPropertyTzid(dtstart);
        if (startTzid) {
            acc[startTzid] = true;
        }
        const endTzid = dtend ? getPropertyTzid(dtend) : undefined;
        if (endTzid) {
            acc[endTzid] = true;
        }
        return acc;
    }, {});
    const vtimezoneObjects = Object.values(await getVTimezonesMap(Object.keys(uniqueTzidsMap))).filter(isTruthy);

    return vtimezoneObjects.map(({ vtimezone }) => vtimezone);
};
