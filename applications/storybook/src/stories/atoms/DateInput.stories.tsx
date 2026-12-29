import { useMemo, useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { DateInput, DateInputField } from '@proton/atoms/DateInput/DateInput';
import { addDays } from '@proton/shared/lib/date-fns-utc';

const exampleDate = new Date(2026, 0, 15);

const meta: Meta<typeof DateInputField> = {
    title: 'Atoms/DateInput',
    component: DateInputField,
    parameters: {
        docs: {
            description: {
                component:
                    'A date input with an integrated mini calendar dropdown. Supports min/max date constraints, value reset prevention, week number display, and custom placeholder formatting.',
            },
        },
    },
    args: { defaultDate: exampleDate },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof DateInputField>;

export const Default: Story = {
    render: () => {
        const [value, setValue] = useState<Date | undefined>(exampleDate);

        return <DateInputField aria-label="Date" defaultDate={exampleDate} value={value} onChange={setValue} />;
    },
};

export const WithMinAndMax: Story = {
    render: () => {
        const currentDate = exampleDate;
        const [value, setValue] = useState<Date | undefined>(currentDate);
        const min = addDays(currentDate, -3);
        const max = addDays(currentDate, 3);

        return (
            <DateInputField
                aria-label="Date"
                defaultDate={exampleDate}
                value={value}
                onChange={setValue}
                min={min}
                max={max}
            />
        );
    },
};

export const WithPreventValueReset: Story = {
    render: () => {
        const currentDate = exampleDate;
        const [value, setValue] = useState<Date | undefined>(currentDate);
        const min = addDays(currentDate, -3);
        const max = addDays(currentDate, 3);

        const error = useMemo(() => {
            if (value && value < min) {
                return 'Choose a date in the future';
            }
            if (value && value > max) {
                return 'Choose a date in the past';
            }
            return undefined;
        }, [value]);

        return (
            <DateInputField
                aria-label="Date"
                defaultDate={exampleDate}
                value={value}
                onChange={setValue}
                min={min}
                max={max}
                preventValueReset
                error={error}
            />
        );
    },
};

export const WithWeekNumbers: Story = {
    render: () => {
        const [value, setValue] = useState<Date | undefined>(exampleDate);

        return (
            <DateInputField
                aria-label="Date"
                defaultDate={exampleDate}
                value={value}
                onChange={setValue}
                displayWeekNumbers
            />
        );
    },
};

export const CustomWeekStart: Story = {
    render: () => {
        const [value, setValue] = useState<Date | undefined>(exampleDate);

        return (
            <DateInputField
                aria-label="Date"
                defaultDate={exampleDate}
                value={value}
                onChange={setValue}
                weekStartsOn={1}
            />
        );
    },
};

export const WithoutPrefixPlaceholder: Story = {
    render: () => {
        const [value, setValue] = useState<Date | undefined>(undefined);

        return (
            <DateInputField
                aria-label="Date"
                defaultDate={exampleDate}
                value={value}
                onChange={setValue}
                prefixPlaceholder={false}
            />
        );
    },
};

export const CustomPlaceholder: Story = {
    render: () => {
        const [value, setValue] = useState<Date | undefined>(undefined);

        return (
            <DateInputField
                aria-label="Date"
                defaultDate={exampleDate}
                value={value}
                onChange={setValue}
                placeholder="Pick a date..."
            />
        );
    },
};

export const PlainInput: Story = {
    render: () => {
        const [value, setValue] = useState<Date | undefined>(exampleDate);

        return <DateInput aria-label="Date" value={value} onChange={setValue} />;
    },
};
