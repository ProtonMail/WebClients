import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { TimeInput } from '@proton/atoms/TimeInput/TimeInput';
import noop from '@proton/utils/noop';

const time = (hours: number, minutes = 0) => new Date(2026, 0, 15, hours, minutes);

const meta = {
    title: 'Atoms/TimeInput',
    component: TimeInput,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'A time field that accepts typed times and offers a dropdown of suggested times.',
            },
        },
    },
    args: { 'aria-label': 'Time', value: time(9), onChange: noop },
    render: function Controlled({ value, onChange, ...args }) {
        const [selected, setSelected] = useState<Date>();
        return (
            <TimeInput
                {...args}
                value={selected ?? value}
                onChange={(next) => {
                    setSelected(next);
                    onChange(next);
                }}
            />
        );
    },
} satisfies Meta<typeof TimeInput>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithBounds: Story = {
    args: { min: time(9), max: time(17), interval: 15 },
};

export const WithDuration: Story = {
    args: { min: time(9), value: time(10, 30), displayDuration: true, preventNextDayOverflow: true },
};

export const Disabled: Story = {
    args: { disabled: true },
};
