import type { Day } from 'date-fns';
import { isBefore, isSameDay, startOfDay } from 'date-fns';
import { c } from 'ttag';

import { ViewModel } from '../../../../../viewModel/ViewModel';
import { CalendarViewModel } from './CalendarViewModel';
import type { CalendarRange } from './calendarGrid';
import type { SearchDayRange } from './searchDates';
import { formatSearchDay } from './searchDates';

export type DateRangeField = 'from' | 'to';

/** The From or To toggle above the calendar. */
export interface DateRangeFieldButton {
    field: DateRangeField;
    /** The end's name until a day is picked for it, then the day. */
    text: string;
    isPlaceholder: boolean;
    /** Its accessible name, e.g. "From: 1 Sep 2026". */
    label: string;
    isActive: boolean;
}

const getFieldName = (field: DateRangeField) => {
    return field === 'from' ? c('Label').t`From` : c('Label').t`To`;
};

interface DateRangePickerState {
    from: Date | undefined;
    to: Date | undefined;
    /** Which date the next picked day sets. */
    activeField: DateRangeField;
    /** The day the mouse is over, which previews the range while only From is set. */
    hoveredDay: Date | undefined;
}

interface Dependencies {
    now: Date;
    /** The first day of the week in the user's locale, where the calendar rows start. */
    weekStartsOn: Day;
    /** The range of the Date pill already there, if it was picked here: the picker opens on it to change it. */
    initialRange: SearchDayRange | undefined;
    onApply: (range: SearchDayRange) => void;
    /** Closes the picker without changes. */
    onCancel: () => void;
}

/** The custom range step of the Date filter: From and To, picked on a calendar. */
export class DateRangePickerViewModel extends ViewModel<DateRangePickerState> {
    readonly calendar: CalendarViewModel;

    private readonly onApply: (range: SearchDayRange) => void;

    private readonly onCancel: () => void;

    constructor({ now, weekStartsOn, initialRange, onApply, onCancel }: Dependencies) {
        const from = initialRange && startOfDay(initialRange.from);
        const to = initialRange && startOfDay(initialRange.to);
        super({ from, to, activeField: initialRange ? 'to' : 'from', hoveredDay: undefined });
        this.onApply = onApply;
        this.onCancel = onCancel;
        this.calendar = new CalendarViewModel({
            now,
            weekStartsOn,
            // The calendar shows the active end, To when the picker opens on a range
            focusedDay: to ?? now,
            range: this.calendarRange,
            parent: {
                dayPicked: (day) => {
                    this.pickDay(day);
                },
                dayConfirmed: (day) => {
                    this.confirmDay(day);
                },
                dayHovered: (day) => {
                    this.hoverDay(day);
                },
            },
        });
    }

    cancel() {
        this.onCancel();
    }

    get canApply(): boolean {
        return this.state.from !== undefined && this.state.to !== undefined;
    }

    /** The days to show as the range: the picked range, or its preview while only From is set. */
    get displayedRange(): SearchDayRange | undefined {
        const { from, to, hoveredDay, activeField } = this.state;
        if (!from) {
            return undefined;
        }
        if (to) {
            return { from, to };
        }
        if (activeField === 'to' && hoveredDay && !isBefore(hoveredDay, from)) {
            return { from, to: hoveredDay };
        }
        return { from, to: from };
    }

    get fields(): DateRangeFieldButton[] {
        const { activeField } = this.state;
        return (['from', 'to'] as const).map((field) => {
            const name = getFieldName(field);
            const value = this.state[field];
            const day = value && formatSearchDay(value);
            return {
                field,
                text: day ?? name,
                isPlaceholder: !day,
                // translator: Label of an end of the custom date range, e.g. "From: 1 Sep 2026"
                label: day ? c('Search date').t`${name}: ${day}` : name,
                isActive: field === activeField,
            };
        });
    }

    /** The calendar shows the day of the end selected, if it has one. */
    selectField(activeField: DateRangeField) {
        this.change({ activeField });
        const day = this.state[activeField];
        if (day) {
            this.calendar.focusDay(day);
        }
    }

    /**
     * With From active, the day becomes From and To becomes active: To stays unless it is now before From. With To
     * active, a day on or after From becomes To, and a day before it starts a new range from it.
     */
    pickDay(day: Date) {
        const picked = startOfDay(day);
        const { from, to, activeField } = this.state;
        if (activeField === 'from' || !from) {
            const keptTo = to && !isBefore(to, picked) ? to : undefined;
            this.change({ from: picked, to: keptTo, activeField: 'to' });
            return;
        }
        if (isBefore(picked, from)) {
            this.change({ from: picked, to: undefined, activeField: 'to' });
            return;
        }
        this.change({ to: picked });
    }

    hoverDay(hoveredDay: Date | undefined) {
        this.change({ hoveredDay });
    }

    apply() {
        const { from, to } = this.state;
        if (from && to) {
            this.onApply({ from, to });
        }
    }

    /** Enter on the calendar applies on either end of a range that's set, and picks any other day. */
    private confirmDay(day: Date) {
        const { from, to } = this.state;
        if (from && to && (isSameDay(day, from) || isSameDay(day, to))) {
            this.apply();
            return;
        }
        this.pickDay(day);
    }

    private get calendarRange(): CalendarRange | undefined {
        const range = this.displayedRange;
        return range && { ...range, isComplete: this.canApply };
    }

    /** Updates the range, and the calendar that shows it. */
    private change(values: Partial<DateRangePickerState>) {
        this.update(values);
        this.calendar.showRange(this.calendarRange);
    }
}
