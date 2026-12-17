import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { ProtonBadge } from '@proton/atoms/ProtonBadge/ProtonBadge';

const meta: Meta<typeof ProtonBadge> = {
    title: 'Atoms/ProtonBadge',
    component: ProtonBadge,
    args: {
        text: 'Beta',
        tooltipText: 'Feature in early access',
    },
    parameters: {
        docs: {
            description: {
                component: 'Displays a short label with a tooltip and an optional selected style.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof ProtonBadge>;

export const Default: Story = {};

export const WithClassName: Story = {
    args: {
        className: 'text-bold',
    },
};

export const Selected: Story = {
    args: {
        selected: true,
    },
};
