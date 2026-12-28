import { act, cleanup, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { useBookingStore } from '../../booking.store';
import { BookingMiniCalendar } from './BookingMiniCalendar';

vi.mock('../../useExternalBookingLoader', () => {
    return {
        useExternalBookingLoader: () => {
            return { loadPublicBooking: vi.fn() };
        },
    };
});

const addSlot = (start: string) => {
    const startTime = Date.parse(start) / 1000;
    useBookingStore.getState().setBookingSlots([
        {
            id: 'slot',
            startTime,
            endTime: startTime + 1800,
            timezone: 'UTC',
            detachedSignature: '',
        },
    ]);
};

const renderCalendar = () => {
    render(<BookingMiniCalendar selectedDate={new Date(2026, 11, 28)} onSelectDate={vi.fn()} />);
};

const getMonday = () => {
    return screen.getByRole('button', { name: 'Monday, December 28th, 2026' });
};

const getTuesday = () => {
    return screen.getByRole('button', { name: 'Tuesday, December 29th, 2026' });
};

describe('BookingMiniCalendar', () => {
    beforeEach(() => {
        useBookingStore.setState(useBookingStore.getInitialState(), true);
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 11, 27, 12));
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        useBookingStore.setState(useBookingStore.getInitialState(), true);
    });

    it('enables the slot day rather than the day before in a timezone behind UTC', () => {
        useBookingStore.getState().setSelectedTimezone('America/New_York');
        addSlot('2026-12-29T15:00:00Z');
        renderCalendar();

        expect(getMonday()).toBeDisabled();
        expect(getTuesday()).toBeEnabled();
        expect(getTuesday()).toHaveClass('minicalendar-day--highlighted', 'booking-day-with-slots');
    });

    it('updates availability when the selected timezone moves a slot across midnight', () => {
        useBookingStore.getState().setSelectedTimezone('UTC');
        addSlot('2026-12-29T04:30:00Z');
        renderCalendar();

        expect(getMonday()).toBeDisabled();
        expect(getTuesday()).toBeEnabled();

        act(() => {
            useBookingStore.getState().setSelectedTimezone('America/New_York');
        });

        expect(getMonday()).toBeEnabled();
        expect(getMonday()).toHaveClass('minicalendar-day--highlighted', 'booking-day-with-slots');
        expect(getTuesday()).toBeDisabled();
    });
});
