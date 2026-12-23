import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Time } from '@proton/atoms/Time/Time';

const timestamp = 1705320000;
const todayAtNoon = Math.floor(new Date().setHours(12, 0, 0, 0) / 1000);

const meta: Meta<typeof Time> = {
    title: 'Atoms/Time',
    component: Time,
    tags: ['autodocs'],
    args: { children: timestamp },
    parameters: {
        docs: {
            description: {
                component: 'Formats a Unix timestamp in seconds using date-fns and the current app locale.',
            },
        },
    },
};

export default meta;

type Story = StoryObj<typeof Time>;

export const Default: Story = {};

export const UnixTimestampString: Story = {
    args: { children: String(timestamp) },
};

export const MissingTimestamp: Story = {
    args: { children: null },
};

export const CustomFormat: Story = {
    args: { format: 'PPPP' },
};

export const SameDayFormat: Story = {
    args: { children: todayAtNoon, sameDayFormat: 'HH:mm' },
};

export const SameDayFormatDisabled: Story = {
    args: { children: todayAtNoon, format: 'HH:mm:ss', sameDayFormat: false },
};

export const WithDateFnsOptions: Story = {
    args: { options: { format: 'yyyy-MM-dd' } },
};
