import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { LocalizedMiniCalendar } from '@proton/atoms/MiniCalendar/LocalizedMiniCalendar';

const date = new Date(2026, 5, 12);
const now = new Date(2026, 5, 16);

const meta = {
    title: 'Atoms/LocalizedMiniCalendar',
    component: LocalizedMiniCalendar,
    tags: ['autodocs'],
    args: { date, now },
    parameters: {
        actions: { disable: true, argTypesRegex: '' },
        docs: {
            description: {
                component: 'A compact, localized calendar for selecting dates or ranges, with optional date limits.',
            },
        },
    },
} satisfies Meta<typeof LocalizedMiniCalendar>;

export default meta;

type Story = StoryObj<typeof meta>;

export const SingleDate: Story = {
    args: { hasToday: true },
    render: function SingleDateStory(args) {
        const [selectedDate, setSelectedDate] = useState(args.date);

        return <LocalizedMiniCalendar {...args} date={selectedDate} onSelectDate={setSelectedDate} />;
    },
};

export const DateRange: Story = {
    args: {
        displayWeekNumbers: true,
        dateRange: [new Date(2026, 5, 8), new Date(2026, 5, 14)],
    },
    render: function DateRangeStory(args) {
        const [dateRange, setDateRange] = useState(args.dateRange);

        return <LocalizedMiniCalendar {...args} dateRange={dateRange} onSelectDateRange={setDateRange} />;
    },
};

export const LimitedAvailability: Story = {
    ...SingleDate,
    args: {
        ...SingleDate.args,
        min: new Date(2026, 5, 8),
        max: new Date(2026, 5, 30),
        highlightedDates: [date, new Date(2026, 5, 18), new Date(2026, 5, 24)],
        disableNonHighlightedDates: true,
    },
};

export const FixedWeek: Story = {
    args: {
        hasCursors: false,
        fixedSize: true,
        numberOfWeeks: 1,
        weekStartsOn: 1,
    },
};

export const Navigation: Story = {
    ...SingleDate,
    args: {
        hasToday: true,
        miniCalendarNextPrevButtonsColor: 'norm',
        preventLeaveFocus: true,
        todayTitle: 'Jump to June 16',
    },
};
