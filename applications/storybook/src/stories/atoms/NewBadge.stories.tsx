import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { NewBadge } from '@proton/atoms/NewBadge/NewBadge';

const meta: Meta<typeof NewBadge> = {
    title: 'Atoms/NewBadge',
    component: NewBadge,
    parameters: {
        docs: {
            description: {
                component: 'Labels a newly available feature with a localized New badge.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof NewBadge>;

export const Default: Story = {};

export const WithClassName: Story = {
    args: {
        className: 'px-2',
    },
};
