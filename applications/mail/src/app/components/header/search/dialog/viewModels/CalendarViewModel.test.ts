import type { CalendarParent } from './CalendarViewModel';
import { CalendarViewModel } from './CalendarViewModel';
import type { CalendarRange } from './calendarGrid';

// Tuesday 15 September 2026, in the afternoon
const NOW = new Date(2026, 8, 15, 14, 30);

const day = (month: number, date: number, year = 2026) => {
    return new Date(year, month, date);
};

const createCalendar = ({ focusedDay = NOW, range }: { focusedDay?: Date; range?: CalendarRange } = {}) => {
    const parent: CalendarParent = { dayPicked: vi.fn(), dayConfirmed: vi.fn(), dayHovered: vi.fn() };
    const calendar = new CalendarViewModel({ now: NOW, weekStartsOn: 1, focusedDay, range, parent });
    return { calendar, parent };
};

const findDay = (calendar: CalendarViewModel, date: Date) => {
    return calendar.grid.days.find((cell) => {
        return cell.day.getTime() === date.getTime();
    });
};

describe('CalendarViewModel', () => {
    describe('grid', () => {
        it("lays out six weeks from the locale's first day of the week, with the weekdays in that order", () => {
            const { grid } = createCalendar().calendar;

            expect(grid).toMatchObject({ monthLabel: 'September 2026', columns: 7, rows: 6 });
            expect(grid.days).toHaveLength(42);
            expect(grid.days[0]).toMatchObject({ day: day(7, 31), number: '31', isOutOfMonth: true });
            expect(grid.days[1]).toMatchObject({ day: day(8, 1), label: '1 Sep 2026', isOutOfMonth: false });
            expect(
                grid.weekdays.map((weekday) => {
                    return weekday.long;
                })
            ).toEqual(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']);
        });

        it('marks today, its weekday and the focused day', () => {
            const { calendar } = createCalendar();

            expect(findDay(calendar, day(8, 15))).toMatchObject({ isToday: true, isFocused: true });
            expect(
                calendar.grid.weekdays.filter((weekday) => {
                    return weekday.isCurrent;
                })
            ).toEqual([expect.objectContaining({ long: 'Tuesday' })]);

            calendar.moveFocus('nextMonth');

            expect(
                calendar.grid.weekdays.some((weekday) => {
                    return weekday.isCurrent;
                })
            ).toBe(false);
        });

        it('bounds the range band at its ends and at the edges of each row', () => {
            const { calendar } = createCalendar({ range: { from: day(8, 3), to: day(8, 8), isComplete: true } });

            expect(findDay(calendar, day(8, 2))).toMatchObject({ isInRange: false });
            expect(findDay(calendar, day(8, 3))).toMatchObject({ isInRange: true, isRangeBoundStart: true });
            expect(findDay(calendar, day(8, 6))).toMatchObject({ isRangeBoundStart: false, isRangeBoundEnd: true });
            expect(findDay(calendar, day(8, 7))).toMatchObject({ isRangeBoundStart: true, isRangeBoundEnd: false });
            expect(findDay(calendar, day(8, 8))).toMatchObject({ isRangeBoundEnd: true, isSelected: false });
        });

        it('marks a complete range of one day as selected, but not a preview of one', () => {
            const { calendar } = createCalendar({ range: { from: day(8, 3), to: day(8, 3), isComplete: false } });
            expect(findDay(calendar, day(8, 3))).toMatchObject({ isInRange: true, isSelected: false });

            calendar.showRange({ from: day(8, 3), to: day(8, 3), isComplete: true });
            expect(findDay(calendar, day(8, 3))).toMatchObject({ isSelected: true });
        });
    });

    describe('keyboard', () => {
        it('moves the focused day by days and weeks, following into the next month', () => {
            const { calendar } = createCalendar();

            calendar.moveFocus('nextWeek');
            calendar.moveFocus('nextWeek');
            calendar.moveFocus('nextDay');

            expect(calendar.getSnapshot()).toMatchObject({ focusedDay: day(8, 30), month: day(8, 1) });

            calendar.moveFocus('nextDay');
            expect(calendar.getSnapshot()).toMatchObject({ focusedDay: day(9, 1), month: day(9, 1) });
        });

        it('changes the month with Page Up and Page Down, and with ‹ ›', () => {
            const { calendar } = createCalendar();

            calendar.moveFocus('previousMonth');
            expect(calendar.getSnapshot()).toMatchObject({ focusedDay: day(7, 15), month: day(7, 1) });

            calendar.showNextMonth();
            expect(calendar.getSnapshot()).toMatchObject({ focusedDay: day(8, 15), month: day(8, 1) });
        });

        it('brings a focused day from the days around the month into the month shown', () => {
            const { calendar } = createCalendar();
            calendar.pickDay(day(9, 2));

            calendar.moveFocus('nextMonth');

            expect(calendar.getSnapshot()).toMatchObject({ focusedDay: day(10, 2), month: day(10, 1) });
            expect(findDay(calendar, day(10, 2))).toMatchObject({ isFocused: true, isOutOfMonth: false });
        });

        it('shows a day it is told to focus in its own month', () => {
            const { calendar } = createCalendar();

            calendar.focusDay(day(2, 4, 2027));

            expect(calendar.getSnapshot()).toMatchObject({ focusedDay: day(2, 4, 2027), month: day(2, 1, 2027) });
        });

        it('moves a year, keeping the day', () => {
            const { calendar } = createCalendar();

            calendar.moveFocus('previousYear');

            expect(calendar.getSnapshot()).toMatchObject({ focusedDay: day(8, 15, 2025), month: day(8, 1, 2025) });
        });

        it("moves to the start and end of the focused day's week, in the locale's week", () => {
            const { calendar } = createCalendar();

            calendar.moveFocus('weekStart');
            expect(calendar.getSnapshot().focusedDay).toEqual(day(8, 14));

            calendar.moveFocus('weekEnd');
            expect(calendar.getSnapshot().focusedDay).toEqual(day(8, 20));
        });

        it('follows Home and End into the month around', () => {
            const { calendar } = createCalendar({ focusedDay: day(9, 1) });

            calendar.moveFocus('weekStart');

            expect(calendar.getSnapshot()).toMatchObject({ focusedDay: day(8, 28), month: day(8, 1) });
        });
    });

    describe('focus', () => {
        it('asks for the focus when the keys or a click move the focused day', () => {
            const { calendar } = createCalendar();

            calendar.moveFocus('nextDay');
            expect(calendar.focusRequest).toBe(1);

            calendar.pickDay(day(8, 20));
            expect(calendar.focusRequest).toBe(2);
        });

        it('leaves the focus where it is when the month buttons or the owner move the focused day', () => {
            const { calendar } = createCalendar();

            calendar.showNextMonth();
            calendar.showPreviousMonth();
            calendar.focusDay(day(10, 3));

            expect(calendar.focusRequest).toBe(0);
        });
    });

    describe('daylight saving time', () => {
        beforeEach(() => {
            vi.stubEnv('TZ', 'Europe/Zurich');
        });

        afterEach(() => {
            vi.unstubAllEnvs();
        });

        it('moves day by day and week by week across the clock changes, staying at midnight', () => {
            const { calendar } = createCalendar({ focusedDay: day(9, 24) });

            calendar.moveFocus('nextDay');
            calendar.moveFocus('nextDay');
            expect(calendar.getSnapshot().focusedDay).toEqual(day(9, 26));
            expect(calendar.getSnapshot().focusedDay.getHours()).toBe(0);

            calendar.moveFocus('previousWeek');
            expect(calendar.getSnapshot().focusedDay).toEqual(day(9, 19));

            calendar.focusDay(day(2, 27, 2027));
            calendar.moveFocus('nextDay');
            calendar.moveFocus('nextDay');
            expect(calendar.getSnapshot().focusedDay).toEqual(day(2, 29, 2027));
            expect(calendar.getSnapshot().focusedDay.getHours()).toBe(0);
        });

        it('moves to the end of a week that has a clock change at midnight', () => {
            const { calendar } = createCalendar({ focusedDay: day(9, 21) });

            calendar.moveFocus('weekEnd');

            expect(calendar.getSnapshot().focusedDay).toEqual(day(9, 25));
            expect(calendar.getSnapshot().focusedDay.getHours()).toBe(0);
        });
    });

    describe('telling its owner', () => {
        it('passes picked and hovered days on, and focuses the picked one', () => {
            const { calendar, parent } = createCalendar();

            calendar.hoverDay(day(8, 3));
            calendar.pickDay(day(8, 3));
            calendar.hoverDay(undefined);

            expect(parent.dayHovered).toHaveBeenNthCalledWith(1, day(8, 3));
            expect(parent.dayHovered).toHaveBeenNthCalledWith(2, undefined);
            expect(parent.dayPicked).toHaveBeenCalledWith(day(8, 3));
            expect(calendar.getSnapshot().focusedDay).toEqual(day(8, 3));
        });

        it('confirms the focused day on Enter', () => {
            const { calendar, parent } = createCalendar();
            calendar.moveFocus('previousDay');

            calendar.confirmFocusedDay();

            expect(parent.dayConfirmed).toHaveBeenCalledWith(day(8, 14));
        });
    });
});
