import { ICAL_CALSCALE } from '@proton/shared/lib/calendar/constants';
import { normalize } from '@proton/shared/lib/helpers/string';
import type { VcalStringProperty } from '@proton/shared/lib/interfaces/calendar/VcalModel';

export const getSupportedStringValue = (property?: VcalStringProperty) => {
    const trimmedValue = property?.value?.trim();
    if (!trimmedValue) {
        // return undefined for empty strings
        return;
    }
    return trimmedValue;
};

export const getSupportedCalscale = (calscale?: VcalStringProperty) => {
    if (!calscale) {
        return ICAL_CALSCALE.GREGORIAN;
    }

    return normalize(calscale.value) === normalize(ICAL_CALSCALE.GREGORIAN) ? ICAL_CALSCALE.GREGORIAN : undefined;
};
