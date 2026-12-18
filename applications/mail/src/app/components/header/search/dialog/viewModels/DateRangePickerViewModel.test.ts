import { DateRangePickerViewModel } from './DateRangePickerViewModel';
import type { SearchDayRange } from './searchDates';

// Tuesday 15 September 2026, in the afternoon
const NOW = new Date(2026, 8, 15, 14, 30);

const day = (month: number, date: number, year = 2026) => {
    return new Date(year, month, date);
};

const createPicker = (initialRange?: SearchDayRange) => {
    const onApply = vi.fn();
    const onCancel = vi.fn();
    const picker = new DateRangePickerViewModel({ now: NOW, weekStartsOn: 1, initialRange, onApply, onCancel });
    return { picker, onApply, onCancel };
};

describe('DateRangePickerViewModel', () => {
    describe('opening', () => {
        it("opens on today's month with From active, and today focused", () => {
            const { picker } = createPicker();

            expect(picker.getSnapshot()).toMatchObject({ from: undefined, to: undefined, activeField: 'from' });
            expect(picker.calendar.getSnapshot()).toMatchObject({
                month: day(8, 1),
                focusedDay: day(8, 15),
                range: undefined,
            });
        });

        it("opens on the Date pill's range with To active, showing and focusing To", () => {
            const { picker } = createPicker({ from: day(5, 3), to: day(6, 20) });

            expect(picker.getSnapshot()).toMatchObject({ from: day(5, 3), to: day(6, 20), activeField: 'to' });
            expect(picker.canApply).toBe(true);
            expect(picker.calendar.getSnapshot()).toMatchObject({
                month: day(6, 1),
                focusedDay: day(6, 20),
                range: { from: day(5, 3), to: day(6, 20), isComplete: true },
            });
        });

        it('keeps a day to tab to in the calendar, for a range over several months and through month changes', () => {
            const { picker } = createPicker({ from: day(9, 22), to: day(11, 3) });
            const hasFocusedDay = () => {
                return picker.calendar.grid.days.some((cell) => {
                    return cell.isFocused;
                });
            };

            expect(hasFocusedDay()).toBe(true);
            picker.calendar.showNextMonth();
            expect(hasFocusedDay()).toBe(true);
            picker.calendar.moveFocus('nextYear');
            expect(hasFocusedDay()).toBe(true);
        });
    });

    describe('picking days', () => {
        it('sets From after To, clears To and makes To active', () => {
            const { picker } = createPicker({ from: day(5, 3), to: day(6, 20) });
            picker.selectField('from');

            picker.pickDay(day(8, 8));

            expect(picker.getSnapshot()).toMatchObject({ from: day(8, 8), to: undefined, activeField: 'to' });
            expect(picker.canApply).toBe(false);
        });

        it('sets To on or after From', () => {
            const { picker } = createPicker();
            picker.pickDay(day(8, 8));

            picker.pickDay(day(8, 21));

            expect(picker.getSnapshot()).toMatchObject({ from: day(8, 8), to: day(8, 21) });
            expect(picker.canApply).toBe(true);
        });

        it('takes the same day twice as a single day', () => {
            const { picker } = createPicker();
            picker.pickDay(day(8, 12));

            picker.pickDay(day(8, 12));

            expect(picker.displayedRange).toEqual({ from: day(8, 12), to: day(8, 12) });
        });

        it('makes a day before From the new From, leaving To empty', () => {
            const { picker } = createPicker();
            picker.pickDay(day(8, 8));

            picker.pickDay(day(8, 2));

            expect(picker.getSnapshot()).toMatchObject({ from: day(8, 2), to: undefined, activeField: 'to' });
        });

        it('sets the date of the field picked before the click, keeping To on or after the new From', () => {
            const { picker } = createPicker({ from: day(8, 1), to: day(8, 30) });

            picker.selectField('from');
            picker.pickDay(day(8, 10));
            expect(picker.getSnapshot()).toMatchObject({ from: day(8, 10), to: day(8, 30), activeField: 'to' });
            expect(picker.canApply).toBe(true);

            picker.selectField('from');
            picker.pickDay(day(8, 30));
            expect(picker.getSnapshot()).toMatchObject({ from: day(8, 30), to: day(8, 30) });
        });

        it('spans months when To is picked in another one', () => {
            const { picker } = createPicker();
            picker.pickDay(day(8, 28));

            picker.calendar.showNextMonth();
            picker.pickDay(day(9, 3));

            expect(picker.displayedRange).toEqual({ from: day(8, 28), to: day(9, 3) });
        });
    });

    describe('hover preview', () => {
        it('previews the range to a later day while only From is set', () => {
            const { picker } = createPicker();
            picker.pickDay(day(8, 8));

            picker.hoverDay(day(8, 21));

            expect(picker.displayedRange).toEqual({ from: day(8, 8), to: day(8, 21) });
        });

        it('previews nothing before From, nor once To is set', () => {
            const { picker } = createPicker();
            picker.pickDay(day(8, 8));

            picker.hoverDay(day(8, 2));
            expect(picker.displayedRange).toEqual({ from: day(8, 8), to: day(8, 8) });

            picker.pickDay(day(8, 10));
            picker.hoverDay(day(8, 25));
            expect(picker.displayedRange).toEqual({ from: day(8, 8), to: day(8, 10) });
        });
    });

    describe('calendar', () => {
        it('shows the range, and its preview while only From is set', () => {
            const { picker } = createPicker();
            picker.calendar.pickDay(day(8, 8));
            expect(picker.calendar.getSnapshot().range).toEqual({ from: day(8, 8), to: day(8, 8), isComplete: false });

            picker.calendar.hoverDay(day(8, 12));
            expect(picker.calendar.getSnapshot().range).toEqual({
                from: day(8, 8),
                to: day(8, 12),
                isComplete: false,
            });

            picker.calendar.pickDay(day(8, 10));
            expect(picker.calendar.getSnapshot().range).toEqual({ from: day(8, 8), to: day(8, 10), isComplete: true });
        });

        it("shows the selected end's day in the calendar", () => {
            const { picker } = createPicker({ from: day(5, 3), to: day(6, 20) });

            picker.selectField('from');
            expect(picker.calendar.getSnapshot()).toMatchObject({ month: day(5, 1), focusedDay: day(5, 3) });

            picker.selectField('to');
            expect(picker.calendar.getSnapshot()).toMatchObject({ month: day(6, 1), focusedDay: day(6, 20) });
        });

        it("leaves the calendar where it is when the selected end isn't set", () => {
            const { picker } = createPicker();
            picker.pickDay(day(8, 8));
            picker.calendar.moveFocus('nextMonth');

            picker.selectField('to');

            expect(picker.calendar.getSnapshot().month).toEqual(day(9, 1));
        });

        it('changes From with Enter, keeping To, then applies with Enter on the new From', () => {
            const { picker, onApply } = createPicker({ from: day(8, 1), to: day(8, 20) });
            picker.selectField('from');
            picker.calendar.moveFocus('nextWeek');

            picker.calendar.confirmFocusedDay();
            expect(picker.getSnapshot()).toMatchObject({ from: day(8, 8), to: day(8, 20) });
            expect(onApply).not.toHaveBeenCalled();

            picker.calendar.confirmFocusedDay();
            expect(onApply).toHaveBeenCalledWith({ from: day(8, 8), to: day(8, 20) });
        });

        it("changes To with Enter on another day of a range that's already set, then applies on it", () => {
            const { picker, onApply } = createPicker({ from: day(8, 1), to: day(8, 5) });
            picker.calendar.moveFocus('nextWeek');

            picker.calendar.confirmFocusedDay();
            expect(picker.getSnapshot()).toMatchObject({ from: day(8, 1), to: day(8, 12) });
            expect(onApply).not.toHaveBeenCalled();

            picker.calendar.confirmFocusedDay();
            expect(onApply).toHaveBeenCalledWith({ from: day(8, 1), to: day(8, 12) });
        });

        it('picks the focused day on Enter, then applies once both days are set', () => {
            const { picker, onApply } = createPicker();
            picker.calendar.moveFocus('previousDay');

            picker.calendar.confirmFocusedDay();
            expect(picker.getSnapshot().from).toEqual(day(8, 14));

            picker.calendar.moveFocus('nextDay');
            picker.calendar.confirmFocusedDay();
            expect(picker.getSnapshot().to).toEqual(day(8, 15));
            expect(onApply).not.toHaveBeenCalled();

            picker.calendar.confirmFocusedDay();
            expect(onApply).toHaveBeenCalledWith({ from: day(8, 14), to: day(8, 15) });
        });
    });

    describe('From and To', () => {
        it('show the name of each end until it is picked, then the day', () => {
            const { picker } = createPicker();
            picker.pickDay(day(8, 1));

            expect(picker.fields).toEqual([
                { field: 'from', text: '1 Sep 2026', isPlaceholder: false, label: 'From: 1 Sep 2026', isActive: false },
                { field: 'to', text: 'To', isPlaceholder: true, label: 'To', isActive: true },
            ]);
        });
    });

    describe('apply', () => {
        it('applies both days', () => {
            const { picker, onApply } = createPicker();
            picker.pickDay(day(8, 1));
            picker.pickDay(day(8, 30));

            picker.apply();

            expect(onApply).toHaveBeenCalledWith({ from: day(8, 1), to: day(8, 30) });
        });

        it('does nothing until both days are set', () => {
            const { picker, onApply } = createPicker();
            picker.pickDay(day(8, 1));

            picker.apply();

            expect(onApply).not.toHaveBeenCalled();
        });
    });
});
