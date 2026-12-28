import { useEffect, useState } from 'react';

import {
    addWeeks,
    differenceInCalendarMonths,
    endOfWeek,
    fromUnixTime,
    isAfter,
    startOfDay,
    startOfMonth,
    startOfToday,
    startOfWeek,
} from 'date-fns';

import { Loader } from '@proton/atoms/Loader/Loader';
import LocalizedMiniCalendar from '@proton/components/components/miniCalendar/LocalizedMiniCalendar';
import { getFormattedWeekdays, getWeekStartsOn } from '@proton/shared/lib/date/date';
import { dateLocale } from '@proton/shared/lib/i18n';

import { useBookingStore } from '../../booking.store';
import { WEEKS_IN_MINI_CALENDAR } from '../../constants';
import { useExternalBookingLoader } from '../../useExternalBookingLoader';

interface BookingMiniCalendarProps {
    selectedDate: Date;
    onSelectDate: (date: Date) => void;
}

export const BookingMiniCalendar = ({ selectedDate, onSelectDate }: BookingMiniCalendarProps) => {
    const isLoading = useBookingStore((state) => state.isLoading);
    const bookingSlots = useBookingStore((state) => state.bookingSlots);
    const latestAvailableSlot = useBookingStore((state) => state.latestAvailableSlot);
    const [displayedMonth, setDisplayedMonth] = useState(selectedDate);

    const { loadPublicBooking } = useExternalBookingLoader();

    useEffect(() => {
        setDisplayedMonth(startOfMonth(selectedDate));
    }, [selectedDate]);

    const availableDays = new Map<number, Date>();
    for (const { tzDate } of bookingSlots) {
        const day = startOfDay(tzDate);
        availableDays.set(day.getTime(), day);
    }

    const getDayClassName = (date: Date) => {
        return availableDays.has(startOfDay(date).getTime()) ? 'booking-day-with-slots' : undefined;
    };

    const handleSelectDate = (date: Date) => {
        onSelectDate(date);
        void loadPublicBooking(date);
    };

    const handleMonthChange = async (date: Date) => {
        setDisplayedMonth(startOfMonth(date));
        const monthDiff = differenceInCalendarMonths(date, displayedMonth);
        const latestSlotDate = latestAvailableSlot?.startTime ? fromUnixTime(latestAvailableSlot.startTime) : null;

        // Compare the end of the 6-week view (not just the month start) to determine if data is already loaded
        const weekStartsOn = getWeekStartsOn(dateLocale);
        const endOfCalendarView = endOfWeek(
            addWeeks(startOfWeek(startOfMonth(date), { weekStartsOn }), WEEKS_IN_MINI_CALENDAR - 1),
            { weekStartsOn }
        );
        if (monthDiff <= 0 || (latestSlotDate !== null && !isAfter(endOfCalendarView, latestSlotDate))) {
            return;
        }

        const newRangeStart = startOfMonth(date);
        await loadPublicBooking(newRangeStart);
    };

    const today = new Date();
    const highlightedDates = [...availableDays.values()];

    const weekdaysShort = getFormattedWeekdays('ccc', { locale: dateLocale });

    return (
        <div className="relative">
            {isLoading && (
                <div className="absolute inset-center z-up flex items-center justify-center bg-norm opacity-50">
                    <Loader size="medium" />
                </div>
            )}
            <div className={isLoading ? 'opacity-50 pointer-events-none' : ''}>
                <LocalizedMiniCalendar
                    numberOfWeeks={WEEKS_IN_MINI_CALENDAR}
                    min={startOfToday()}
                    now={today}
                    date={selectedDate}
                    onSelectDate={handleSelectDate}
                    onMonthChange={handleMonthChange}
                    hasCursors
                    getDayClassName={getDayClassName}
                    miniCalendarNextPrevButtonsColor="norm"
                    highlightedDates={highlightedDates}
                    disableNonHighlightedDates
                    weekdaysShort={weekdaysShort}
                />
            </div>
        </div>
    );
};
