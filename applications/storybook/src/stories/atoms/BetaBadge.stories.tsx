import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { BetaBadge } from '@proton/atoms/BetaBadge/BetaBadge';

const meta: Meta<typeof BetaBadge> = {
    title: 'Atoms/BetaBadge',
    component: BetaBadge,
    parameters: {
        docs: {
            description: {
                component: 'Marks a feature as available on Beta and explains it in a tooltip.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof BetaBadge>;

export const Default: Story = {};

export const WithClassName: Story = {
    args: {
        className: 'text-bold',
    },
};

export const WithUrl: Story = {
    args: {
        url: 'https://proton.me',
    },
};

export const WithTooltipDelay: Story = {
    args: {
        tooltipOpenDelay: 500,
    },
};

export const WithTestId: Story = {
    args: {
        'data-testid': 'example-beta-badge',
    },
};
