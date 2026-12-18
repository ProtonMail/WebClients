import type { Day } from 'date-fns';
import { addDays, format, isSameDay, isSameMonth, isWithinInterval, startOfWeek } from 'date-fns';

import { getFormattedWeekdays } from '@proton/shared/lib/date/date';
import { dateLocale } from '@proton/shared/lib/i18n';

import { formatSearchDay } from './searchDates';

const DAYS_IN_WEEK = 7;
/** Six weeks always fit a whole month, with days of the months around it. */
const WEEKS_SHOWN = 6;

interface CalendarWeekday {
    /** The weekday, 0 for Sunday: unique within the header. */
    id: number;
    short: string;
    long: string;
    /** Today's weekday, while the calendar shows today's month. */
    isCurrent: boolean;
}

interface CalendarDay {
    /** Unique within the grid and the same for a day across months, so the focus can follow it. */
    id: string;
    day: Date;
    number: string;
    /** Its accessible name, e.g. "1 Sep 2026". */
    label: string;
    isOutOfMonth: boolean;
    isToday: boolean;
    /** The day the keyboard is on: the one cell of the grid that can be tabbed to. */
    isFocused: boolean;
    isInRange: boolean;
    /** Where the range's band starts and ends on this row: at its ends, or at the row's edges. */
    isRangeBoundStart: boolean;
    isRangeBoundEnd: boolean;
    /** A range of this one day. */
    isSelected: boolean;
}

/** The days a calendar highlights. */
export interface CalendarRange {
    from: Date;
    to: Date;
    /** Both ends are picked, rather than a preview while only the start is. */
    isComplete: boolean;
}

export interface CalendarGrid {
    /** E.g. "September 2026". */
    monthLabel: string;
    columns: number;
    rows: number;
    weekdays: CalendarWeekday[];
    /** Row by row, `columns` days each. */
    days: CalendarDay[];
}

interface CalendarInput {
    /** The first day of the month shown. */
    month: Date;
    today: Date;
    focusedDay: Date;
    weekStartsOn: Day;
    range: CalendarRange | undefined;
}

const getDayID = (day: Date) => {
    return `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`;
};

const isRangeEnd = (day: Date, end: Date | undefined) => {
    return !!end && isSameDay(day, end);
};

/** Everything a calendar shows, for its month and range. */
export const getCalendarGrid = ({ month, today, focusedDay, weekStartsOn, range }: CalendarInput): CalendarGrid => {
    const firstDay = startOfWeek(month, { weekStartsOn });
    const isOneDayPicked = !!range?.isComplete && isSameDay(range.from, range.to);
    const days = Array.from({ length: DAYS_IN_WEEK * WEEKS_SHOWN }, (_, index): CalendarDay => {
        const day = addDays(firstDay, index);
        const column = index % DAYS_IN_WEEK;
        const isInRange = !!range && isWithinInterval(day, { start: range.from, end: range.to });
        return {
            id: getDayID(day),
            day,
            number: String(day.getDate()),
            label: formatSearchDay(day),
            isOutOfMonth: !isSameMonth(day, month),
            isToday: isSameDay(day, today),
            isFocused: isSameDay(day, focusedDay),
            isInRange,
            isRangeBoundStart: isInRange && (column === 0 || isRangeEnd(day, range?.from)),
            isRangeBoundEnd: isInRange && (column === DAYS_IN_WEEK - 1 || isRangeEnd(day, range?.to)),
            isSelected: isOneDayPicked && isSameDay(day, range.from),
        };
    });

    const shortNames = getFormattedWeekdays('ccccc', { locale: dateLocale });
    const longNames = getFormattedWeekdays('cccc', { locale: dateLocale });
    const isTodayShown = isSameMonth(today, month);
    const weekdays = days.slice(0, DAYS_IN_WEEK).map(({ day }): CalendarWeekday => {
        const weekday = day.getDay();
        return {
            id: weekday,
            short: shortNames[weekday],
            long: longNames[weekday],
            isCurrent: isTodayShown && weekday === today.getDay(),
        };
    });

    return {
        monthLabel: format(month, 'LLLL yyyy', { locale: dateLocale }),
        columns: DAYS_IN_WEEK,
        rows: WEEKS_SHOWN,
        weekdays,
        days,
    };
};
