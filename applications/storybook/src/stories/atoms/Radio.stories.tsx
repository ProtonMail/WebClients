import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Radio } from '@proton/atoms/Radio/Radio';

const meta: Meta<typeof Radio> = {
    title: 'Atoms/Radio',
    component: Radio,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'A native radio input with a label. Use the same name for inputs that share a selection.',
            },
        },
    },
    args: {
        id: 'weather-radio',
        name: 'weather',
        children: 'Sunshine',
    },
};

export default meta;

type Story = StoryObj<typeof Radio>;

export const Default: Story = {};

export const Selected: Story = {
    args: { id: 'weather-selected', name: 'weather-selected', defaultChecked: true },
};

export const Disabled: Story = {
    args: { id: 'weather-disabled', name: 'weather-disabled', disabled: true },
};

export const Invalid: Story = {
    args: { id: 'weather-invalid', name: 'weather-invalid', 'aria-invalid': true },
};

export const WithCustomClass: Story = {
    args: { id: 'weather-styled', name: 'weather-styled', className: 'inline-flex text-bold' },
};
