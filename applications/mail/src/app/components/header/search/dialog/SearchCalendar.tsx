import type { KeyboardEvent } from 'react';
import { useEffect, useRef } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcChevronLeft } from '@proton/icons/icons/IcChevronLeft';
import { IcChevronRight } from '@proton/icons/icons/IcChevronRight';
import clsx from '@proton/utils/clsx';

import type { PublicOf } from '../../../../viewModel/PublicOf';
import { useViewModel } from '../../../../viewModel/useViewModel';
import { DAY_KEY_STEPS, getPageStep } from './searchCalendarKeys';
import type { CalendarViewModel } from './viewModels/CalendarViewModel';

interface Props {
    /** Prefixes the ids of the days. */
    id: string;
    calendar: PublicOf<CalendarViewModel>;
}

/** A month of days in the mini calendar's style, driven from the mouse and the keyboard. */
export const SearchCalendar = ({ id, calendar }: Props) => {
    useViewModel(calendar);
    const { monthLabel, columns, rows, weekdays, days } = calendar.grid;
    const daysRef = useRef<HTMLUListElement>(null);
    const getDayElementID = (dayID: string) => {
        return `${id}-${dayID}`;
    };
    const focusedDayElementID = getDayElementID(
        days.find((day) => {
            return day.isFocused;
        })?.id ?? ''
    );

    // The focus goes to the focused day when the calendar shows and when asked, not when the month buttons move it
    useEffect(() => {
        daysRef.current?.querySelector<HTMLButtonElement>(`#${CSS.escape(focusedDayElementID)}`)?.focus();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- the focus request decides when, not the focused day
    }, [calendar.focusRequest]);

    const handleKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
        const step = DAY_KEY_STEPS[event.key] ?? getPageStep(event);
        if (step) {
            event.preventDefault();
            event.stopPropagation();
            calendar.moveFocus(step);
            return;
        }
        if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            calendar.confirmFocusedDay();
        }
    };

    return (
        <div className="minicalendar search-dialog-calendar">
            <div className="flex items-center flex-nowrap pb-2 pl-1.5">
                <span className="flex-1 text-bold text-ellipsis" aria-live="polite">
                    {monthLabel}
                </span>
                <Button
                    icon
                    shape="ghost"
                    color="weak"
                    size="small"
                    className="rtl:mirror"
                    onClick={() => {
                        calendar.showPreviousMonth();
                    }}
                >
                    <IcChevronLeft alt={c('Action').t`Previous month`} />
                </Button>
                <Button
                    icon
                    shape="ghost"
                    color="weak"
                    size="small"
                    className="rtl:mirror"
                    onClick={() => {
                        calendar.showNextMonth();
                    }}
                >
                    <IcChevronRight alt={c('Action').t`Next month`} />
                </Button>
            </div>
            <div className="minicalendar-grid">
                <div className="text-center minicalendar-weekdays" aria-hidden="true">
                    {weekdays.map((weekday) => {
                        return (
                            <span
                                key={weekday.id}
                                className={clsx('text-strong', weekday.isCurrent && 'current-weekday')}
                                title={weekday.long}
                            >
                                {weekday.short}
                            </span>
                        );
                    })}
                </div>
                {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- moves through its days */}
                <ul
                    ref={daysRef}
                    className="minicalendar-monthdays unstyled m-0 text-center"
                    style={{ '--cols': columns, '--rows': rows }}
                    onKeyDown={handleKeyDown}
                    onMouseLeave={() => {
                        calendar.hoverDay(undefined);
                    }}
                >
                    {days.map((day) => {
                        return (
                            <li key={day.id}>
                                <button
                                    id={getDayElementID(day.id)}
                                    type="button"
                                    tabIndex={day.isFocused ? 0 : -1}
                                    aria-label={day.label}
                                    aria-current={day.isToday ? 'date' : undefined}
                                    aria-pressed={day.isInRange}
                                    className={clsx(
                                        'minicalendar-day',
                                        day.isOutOfMonth && 'minicalendar-day--out-of-month',
                                        day.isInRange && 'minicalendar-day--range',
                                        day.isRangeBoundStart && 'minicalendar-day--range-bound-start',
                                        day.isRangeBoundEnd && 'minicalendar-day--range-bound-end',
                                        day.isSelected && 'minicalendar-day--selected'
                                    )}
                                    onMouseEnter={() => {
                                        calendar.hoverDay(day.day);
                                    }}
                                    onClick={() => {
                                        calendar.pickDay(day.day);
                                    }}
                                >
                                    <span className="minicalendar-day-number">{day.number}</span>
                                </button>
                            </li>
                        );
                    })}
                </ul>
            </div>
        </div>
    );
};
