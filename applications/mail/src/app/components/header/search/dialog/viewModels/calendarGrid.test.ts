import type { Day } from 'date-fns';
import { addDays, differenceInCalendarDays } from 'date-fns';

import type { CalendarRange } from './calendarGrid';
import { getCalendarGrid } from './calendarGrid';

const day = (month: number, date: number, year = 2026) => {
    return new Date(year, month, date);
};

interface GridOptions {
    month: Date;
    weekStartsOn?: Day;
    range?: CalendarRange;
    today?: Date;
}

const getGrid = ({ month, weekStartsOn = 1, range, today = day(8, 15) }: GridOptions) => {
    return getCalendarGrid({ month, today, focusedDay: month, weekStartsOn, range });
};

const findDay = (grid: ReturnType<typeof getGrid>, date: Date) => {
    return grid.days.find((cell) => {
        return cell.day.getTime() === date.getTime();
    });
};

const getWeekdayNames = (grid: ReturnType<typeof getGrid>) => {
    return grid.weekdays.map((weekday) => {
        return weekday.long;
    });
};

/** Every cell is midnight of the day after the one before it, with ids that never repeat. */
const expectConsecutiveDays = (grid: ReturnType<typeof getGrid>) => {
    grid.days.forEach((cell, index) => {
        expect(cell.day.getHours()).toBe(0);
        if (index > 0) {
            expect(differenceInCalendarDays(cell.day, grid.days[index - 1].day)).toBe(1);
        }
    });
    expect(
        new Set(
            grid.days.map((cell) => {
                return cell.id;
            })
        ).size
    ).toBe(grid.days.length);
};

describe('getCalendarGrid', () => {
    describe('the start of the week', () => {
        it('starts rows and weekdays on Sunday', () => {
            const grid = getGrid({ month: day(8, 1), weekStartsOn: 0 });

            expect(grid.days[0].day).toEqual(day(7, 30));
            expect(getWeekdayNames(grid)).toEqual([
                'Sunday',
                'Monday',
                'Tuesday',
                'Wednesday',
                'Thursday',
                'Friday',
                'Saturday',
            ]);
            expect(
                grid.weekdays.findIndex((weekday) => {
                    return weekday.isCurrent;
                })
            ).toBe(2);
        });

        it('starts rows and weekdays on Saturday', () => {
            const grid = getGrid({ month: day(8, 1), weekStartsOn: 6 });

            expect(grid.days[0].day).toEqual(day(7, 29));
            expect(getWeekdayNames(grid)).toEqual([
                'Saturday',
                'Sunday',
                'Monday',
                'Tuesday',
                'Wednesday',
                'Thursday',
                'Friday',
            ]);
        });

        it('shows the short name of each weekday under its long one', () => {
            const grid = getGrid({ month: day(8, 1) });

            expect(
                grid.weekdays.map((weekday) => {
                    return weekday.short;
                })
            ).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
        });
    });

    describe('the edges of the month', () => {
        it('starts on the 1st when the month starts on the first day of the week', () => {
            const grid = getGrid({ month: day(5, 1) });

            expect(grid.days[0]).toMatchObject({ day: day(5, 1), isOutOfMonth: false });
            expect(grid.days[41]).toMatchObject({ day: day(6, 12), isOutOfMonth: true });
        });

        it('uses the sixth row for a month that needs it', () => {
            const grid = getGrid({ month: day(7, 1) });

            expect(grid.days[0].day).toEqual(day(6, 27));
            expect(grid.days[35]).toMatchObject({ day: day(7, 31), isOutOfMonth: false });
            expect(grid.days[36]).toMatchObject({ day: day(8, 1), isOutOfMonth: true });
        });

        it('has the 29th of February in a leap year', () => {
            const grid = getGrid({ month: day(1, 1, 2028) });

            expect(findDay(grid, day(1, 29, 2028))).toMatchObject({ isOutOfMonth: false, number: '29' });
            expect(findDay(grid, day(2, 1, 2028))).toMatchObject({ isOutOfMonth: true });
            expect(grid.monthLabel).toBe('February 2028');
        });

        it('runs from December into January', () => {
            const grid = getGrid({ month: day(11, 1) });

            expect(findDay(grid, day(11, 31))).toMatchObject({ isOutOfMonth: false, label: '31 Dec 2026' });
            expect(findDay(grid, day(0, 1, 2027))).toMatchObject({ isOutOfMonth: true, label: '1 Jan 2027' });
            expectConsecutiveDays(grid);
        });

        it('marks today in the days around the month, without its weekday', () => {
            const grid = getGrid({ month: day(8, 1), today: day(9, 2) });

            expect(findDay(grid, day(9, 2))).toMatchObject({ isToday: true, isOutOfMonth: true });
            expect(
                grid.weekdays.some((weekday) => {
                    return weekday.isCurrent;
                })
            ).toBe(false);
        });
    });

    describe('the range band', () => {
        const complete = (from: Date, to: Date): CalendarRange => {
            return { from, to, isComplete: true };
        };

        it('starts at the first cell for a range that starts before the grid', () => {
            const grid = getGrid({ month: day(8, 1), range: complete(day(7, 20), day(8, 3)) });

            expect(grid.days[0]).toMatchObject({ day: day(7, 31), isInRange: true, isRangeBoundStart: true });
            expect(findDay(grid, day(8, 3))).toMatchObject({ isRangeBoundEnd: true });
            expect(findDay(grid, day(8, 4))).toMatchObject({ isInRange: false });
        });

        it('ends at the last cell for a range that ends after the grid', () => {
            const grid = getGrid({ month: day(8, 1), range: complete(day(8, 28), day(9, 20)) });

            expect(grid.days[41]).toMatchObject({ day: day(9, 11), isInRange: true, isRangeBoundEnd: true });
            expect(findDay(grid, day(8, 28))).toMatchObject({ isRangeBoundStart: true, isRangeBoundEnd: false });
        });

        it('bounds a range of exactly one row at both of its ends only', () => {
            const grid = getGrid({ month: day(8, 1), range: complete(day(8, 7), day(8, 13)) });

            expect(findDay(grid, day(8, 7))).toMatchObject({ isRangeBoundStart: true, isRangeBoundEnd: false });
            expect(findDay(grid, day(8, 10))).toMatchObject({ isRangeBoundStart: false, isRangeBoundEnd: false });
            expect(findDay(grid, day(8, 13))).toMatchObject({ isRangeBoundStart: false, isRangeBoundEnd: true });
        });

        it('bounds a range ending on the first day of a row at both sides of that day', () => {
            const grid = getGrid({ month: day(8, 1), range: complete(day(8, 10), day(8, 14)) });

            expect(findDay(grid, day(8, 13))).toMatchObject({ isRangeBoundEnd: true });
            expect(findDay(grid, day(8, 14))).toMatchObject({ isRangeBoundStart: true, isRangeBoundEnd: true });
        });

        it('shows nothing in range without a range, or for a range outside the grid', () => {
            const empty = getGrid({ month: day(8, 1) });
            const elsewhere = getGrid({ month: day(8, 1), range: complete(day(0, 1), day(0, 31)) });

            expect(
                [...empty.days, ...elsewhere.days].some((cell) => {
                    return cell.isInRange || cell.isSelected;
                })
            ).toBe(false);
        });
    });

    describe('daylight saving time', () => {
        beforeEach(() => {
            vi.stubEnv('TZ', 'Europe/Zurich');
        });

        afterEach(() => {
            vi.unstubAllEnvs();
        });

        it('runs in a zone that changes its clocks', () => {
            expect(new Date(2026, 9, 26, 12).getTimezoneOffset()).not.toBe(
                new Date(2026, 9, 24, 12).getTimezoneOffset()
            );
        });

        it('has every day once, at midnight, in the months the clocks change', () => {
            expectConsecutiveDays(getGrid({ month: day(9, 1) }));
            expectConsecutiveDays(getGrid({ month: day(2, 1, 2027) }));
            expectConsecutiveDays(getGrid({ month: day(2, 1, 2027), weekStartsOn: 0 }));
        });

        it('keeps the range band on the day the clocks change', () => {
            const grid = getGrid({
                month: day(9, 1),
                range: { from: day(9, 25), to: day(9, 25), isComplete: true },
            });

            expect(findDay(grid, day(9, 25))).toMatchObject({ isInRange: true, isSelected: true });
            expect(findDay(grid, addDays(day(9, 25), 1))).toMatchObject({ isInRange: false });
        });
    });
});
