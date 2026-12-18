import type { Day } from 'date-fns';
import { addDays, addMonths, endOfWeek, isSameMonth, startOfDay, startOfMonth, startOfWeek } from 'date-fns';

import { ViewModel } from '../../../../../viewModel/ViewModel';
import type { CalendarGrid, CalendarRange } from './calendarGrid';
import { getCalendarGrid } from './calendarGrid';

/** Where the keyboard moves the focused day: the arrow keys, Page Up / Page Down with or without Shift, Home / End. */
export type CalendarStep =
    | 'previousDay'
    | 'nextDay'
    | 'previousWeek'
    | 'nextWeek'
    | 'previousMonth'
    | 'nextMonth'
    | 'previousYear'
    | 'nextYear'
    | 'weekStart'
    | 'weekEnd';

const DAYS_IN_WEEK = 7;
const MONTHS_IN_YEAR = 12;

/** What a calendar tells the view model that owns it, which decides what a day does. */
export interface CalendarParent {
    dayPicked: (day: Date) => void;
    /** Enter on the focused day. */
    dayConfirmed: (day: Date) => void;
    /** The day the mouse is over, or none once it leaves the days. */
    dayHovered: (day: Date | undefined) => void;
}

interface CalendarState {
    /** The first day of the month shown. */
    month: Date;
    /** The day the keyboard moves from, and the one day of the grid that can be tabbed to: always in the grid. */
    focusedDay: Date;
    /** The days highlighted, which the owner sets. */
    range: CalendarRange | undefined;
    /**
     * Counts the moves of the focused day the focus follows: the grid's own keys and a picked day. The month buttons
     * and the owner move the focused day too, but leave the focus where it is.
     */
    focusRequest: number;
}

interface Dependencies {
    now: Date;
    /** The first day of the week in the user's locale, where the rows and Home start. */
    weekStartsOn: Day;
    /** The day focused first, whose month shows. */
    focusedDay: Date;
    range: CalendarRange | undefined;
    parent: CalendarParent;
}

/** A month of days, picked with the mouse or the keyboard, which can highlight a range. */
export class CalendarViewModel extends ViewModel<CalendarState> {
    private readonly today: Date;

    private readonly weekStartsOn: Day;

    private readonly parent: CalendarParent;

    constructor({ now, weekStartsOn, focusedDay, range, parent }: Dependencies) {
        super({ month: startOfMonth(focusedDay), focusedDay: startOfDay(focusedDay), range, focusRequest: 0 });
        this.today = startOfDay(now);
        this.weekStartsOn = weekStartsOn;
        this.parent = parent;
    }

    get grid(): CalendarGrid {
        const { month, focusedDay, range } = this.state;
        return getCalendarGrid({ month, today: this.today, focusedDay, weekStartsOn: this.weekStartsOn, range });
    }

    get focusRequest(): number {
        return this.state.focusRequest;
    }

    showRange(range: CalendarRange | undefined) {
        this.update({ range });
    }

    /** Shows a day in its month, and focuses it. */
    focusDay(day: Date) {
        const focusedDay = startOfDay(day);
        this.update({ focusedDay, month: startOfMonth(focusedDay) });
    }

    pickDay(day: Date) {
        this.update({ focusedDay: startOfDay(day), focusRequest: this.state.focusRequest + 1 });
        this.parent.dayPicked(day);
    }

    confirmFocusedDay() {
        this.parent.dayConfirmed(this.state.focusedDay);
    }

    hoverDay(day: Date | undefined) {
        this.parent.dayHovered(day);
    }

    showPreviousMonth() {
        this.moveFocusByMonths(-1);
    }

    showNextMonth() {
        this.moveFocusByMonths(1);
    }

    /** The month shown follows the focused day, and the focus follows it. */
    moveFocus(step: CalendarStep) {
        const { focusedDay } = this.state;
        this.update({ focusRequest: this.state.focusRequest + 1 });
        switch (step) {
            case 'previousDay':
                this.moveFocusTo(addDays(focusedDay, -1));
                return;
            case 'nextDay':
                this.moveFocusTo(addDays(focusedDay, 1));
                return;
            case 'previousWeek':
                this.moveFocusTo(addDays(focusedDay, -DAYS_IN_WEEK));
                return;
            case 'nextWeek':
                this.moveFocusTo(addDays(focusedDay, DAYS_IN_WEEK));
                return;
            case 'previousMonth':
                this.moveFocusByMonths(-1);
                return;
            case 'nextMonth':
                this.moveFocusByMonths(1);
                return;
            case 'previousYear':
                this.moveFocusByMonths(-MONTHS_IN_YEAR);
                return;
            case 'nextYear':
                this.moveFocusByMonths(MONTHS_IN_YEAR);
                return;
            case 'weekStart':
                this.moveFocusTo(startOfWeek(focusedDay, { weekStartsOn: this.weekStartsOn }));
                return;
            case 'weekEnd':
                this.moveFocusTo(startOfDay(endOfWeek(focusedDay, { weekStartsOn: this.weekStartsOn })));
                return;
        }
    }

    private moveFocusTo(focusedDay: Date) {
        this.update({
            focusedDay,
            month: isSameMonth(focusedDay, this.state.month) ? this.state.month : startOfMonth(focusedDay),
        });
    }

    /** The same day in another month, which shows: the focused day may have been in the days around the month. */
    private moveFocusByMonths(months: number) {
        const focusedDay = addMonths(this.state.focusedDay, months);
        this.update({ focusedDay, month: startOfMonth(focusedDay) });
    }
}
