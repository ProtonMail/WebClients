import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { TimeIntl } from '@proton/atoms/TimeIntl/TimeIntl';

const timestamp = 1705320000;
const todayAtNoon = Math.floor(new Date().setHours(12, 0, 0, 0) / 1000);

const meta: Meta<typeof TimeIntl> = {
    title: 'Atoms/TimeIntl',
    component: TimeIntl,
    tags: ['autodocs'],
    args: { children: timestamp },
    parameters: {
        docs: {
            description: {
                component:
                    'Formats a Unix timestamp in seconds or a Date with Intl and renders an ISO datetime attribute.',
            },
        },
    },
};

export default meta;

type Story = StoryObj<typeof TimeIntl>;

export const Default: Story = {};

export const UnixTimestampString: Story = {
    args: { children: String(timestamp) },
};

export const DateValue: Story = {
    render: (args) => <TimeIntl {...args}>{new Date(timestamp * 1000)}</TimeIntl>,
    parameters: {
        docs: {
            source: {
                type: 'code',
                code: '<TimeIntl>{new Date("2024-01-15T12:00:00Z")}</TimeIntl>',
            },
        },
    },
};

export const MissingTimestamp: Story = {
    args: { children: null },
};

export const WithIntlOptions: Story = {
    args: { options: { dateStyle: 'full' } },
};

export const WithSameDayOptions: Story = {
    args: { children: todayAtNoon, sameDayOptions: { timeStyle: 'medium' } },
};

export const SameDayOptionsDisabled: Story = {
    args: {
        children: todayAtNoon,
        options: { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
        sameDayOptions: false,
    },
};
