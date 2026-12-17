import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { VerifiedBadge } from '@proton/atoms/VerifiedBadge/VerifiedBadge';

const meta: Meta<typeof VerifiedBadge> = {
    title: 'Atoms/VerifiedBadge',
    component: VerifiedBadge,
    parameters: {
        docs: {
            description: {
                component: 'Identifies an official Proton email and supports selected Mail rows.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof VerifiedBadge>;

export const Default: Story = {};

export const Selected: Story = {
    args: {
        selected: true,
    },
};
