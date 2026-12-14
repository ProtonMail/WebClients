import { serverTime } from '@protontech/crypto';
import type { Locale } from 'date-fns';
import { format as formatDate, fromUnixTime, getUnixTime, isSameDay, isValid, parseISO } from 'date-fns';

type DateFnsOptions = Parameters<typeof formatDate>[2];

export type Options = DateFnsOptions & {
    /**
     * Date format if `unixTime` argument is today. If false then force `format`. 'p' by default.
     */
    sameDayFormat?: string | false;
    /**
     * Date format in general case. 'PP' by default.
     */
    format?: string;
};

/** date-fns v3+ `parseISO` throws on non-strings, so API values are checked before parsing. */
export const parseISOSafely = (value: unknown): Date | undefined => {
    if (typeof value !== 'string') {
        return undefined;
    }
    const date = parseISO(value);
    return isValid(date) ? date : undefined;
};

/**
 * Convert UNIX timestamp into a readable time. The format of the readable time is:
 * ** Hours and minutes if the UNIX timestamp is from the same day,
 * ** Day, month and year otherwise
 */
export const readableTime = (unixTime: number, options: Options = {}) => {
    const { sameDayFormat: maybeSameDayFormat, format: maybeFormat, ...dateFnsOptions } = options;
    const sameDayFormat = maybeSameDayFormat ?? 'p';
    const format = maybeFormat ?? 'PP';

    const date = fromUnixTime(unixTime);

    if (sameDayFormat && isSameDay(date, Date.now())) {
        return formatDate(date, sameDayFormat, dateFnsOptions);
    }

    return formatDate(date, format, dateFnsOptions);
};

/**
 * date-fns has no localised date format without a year, so the day and month are ordered after the locale's own
 * format: "MMM d" ("Aug 10") for en-US, "d MMM" ("10 Aug") for en-GB. Month first if the locale has no format to
 * read the order from.
 */
export const getDateFormatWithoutYear = (locale: Locale) => {
    const localisedFormat = locale.formatLong?.date({ width: 'medium' }) ?? '';
    const dayIndex = localisedFormat.indexOf('d');
    const monthIndex = localisedFormat.indexOf('M');
    const isDayFirst = dayIndex !== -1 && (monthIndex === -1 || dayIndex < monthIndex);
    return isDayFirst ? 'd MMM' : 'MMM d';
};

export type OptionsWithIntl = {
    /**
     * Locale code string, or an array of such strings like 'en' or 'en-US'.
     */
    localeCode?: string | string[];
    /**
     * If true time will be shown in 12h format with AM/PM
     */
    hour12?: boolean;
    /**
     * Intl format options.
     */
    intlOptions?: Intl.DateTimeFormatOptions;
    /**
     * Intl options if readableTimeIntl `unixTime` argument is today.
     */
    sameDayIntlOptions?: Intl.DateTimeFormatOptions | false;
};

/**
 * Convert UNIX timestamp into a readable time with Intl.DateTimeFormat API. The format of the readable time is:
 * ** Hours and minutes if the UNIX timestamp is from the same day,
 * ** Day, month and year otherwise
 * @param unixTime {number}
 * @param {Object} options
 * @param {Object} [options.intlOptions={month: 'short', day: 'numeric', year: 'numeric'}]
 * @param {Object} [options.sameDayIntlOptions={month: 'short', day: 'numeric', year: 'numeric'}]
 */
export const readableTimeIntl = (unixTime: number, options: OptionsWithIntl = {}) => {
    let { sameDayIntlOptions, localeCode = 'en-US', hour12, intlOptions } = options;
    // h12: 12:59 AM | h23: 00:59 (h24 would have produced: 24:59)
    // We still want to let default Intl behavior if no hour12 params is pass, so we want to have undefined
    const hourCycle = (hour12 === true && 'h12') || (hour12 === false && 'h23') || undefined;

    const defaultIntlOptions: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' };
    intlOptions = intlOptions ?? defaultIntlOptions;

    const defaultSameDayOptions: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: 'numeric' };
    sameDayIntlOptions = sameDayIntlOptions ?? defaultSameDayOptions;

    const date = new Date(unixTime * 1000);

    if (sameDayIntlOptions && isSameDay(date, Date.now())) {
        return Intl.DateTimeFormat(localeCode, { hourCycle, ...sameDayIntlOptions }).format(date);
    }
    return Intl.DateTimeFormat(localeCode, { hourCycle, ...intlOptions }).format(date);
};

export const getCurrentUnixTimestamp = () => {
    return getUnixTime(serverTime());
};

// Convert provided time (in seconds) to minutes with remaining seconds
// e.g. 817 -> [13, 37]
export function toMinutesAndSeconds(seconds: number) {
    return [Math.floor(seconds / 60), seconds % 60];
}
