import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { IconRow } from '@proton/atoms/IconRow/IconRow';
import { Input } from '@proton/atoms/Input/Input';
import { IcCalendarDay } from '@proton/icons/icons/IcCalendarDay';

const meta: Meta<typeof IconRow> = {
    title: 'Atoms/IconRow',
    component: IconRow,
    args: { icon: <IcCalendarDay /> },
    parameters: {
        docs: {
            description: {
                component: 'An icon label next to content, with an optional tooltip and field association.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof IconRow>;

export const Default: Story = { args: { children: <span>Monday, January 4</span> } };
export const LabelledField: Story = {
    args: {
        id: 'event-title',
        title: 'Event title',
        children: <Input id="event-title" placeholder="Add a title" />,
    },
};
export const CustomSpacing: Story = {
    args: {
        children: <span>Monday, January 4</span>,
        className: 'flex-1 text-semibold',
        containerClassName: 'gap-2',
        labelClassName: 'pb-0',
    },
};
