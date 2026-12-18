import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Bordered } from '@proton/atoms/Bordered/Bordered';

const meta: Meta<typeof Bordered> = {
    title: 'Atoms/Bordered',
    args: {
        children: 'Content inside a bordered container',
    },
    component: Bordered,
    parameters: {
        docs: {
            description: {
                component:
                    'A `div` with a border, padding and a bottom margin. It forwards its ref and accepts any `div` prop.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof Bordered>;

export const Default: Story = {};

export const Rounded: Story = {
    args: {
        className: 'rounded',
    },
};
