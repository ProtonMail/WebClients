import { useId } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Input } from '@proton/atoms/Input/Input';
import { Label } from '@proton/atoms/Label/Label';

const meta = {
    title: 'Atoms/Label',
    component: Label,
    args: { children: 'Display name' },
    parameters: {
        docs: {
            description: {
                component: 'Label renders a native form label and can associate it with a control via htmlFor.',
            },
        },
    },
    tags: ['autodocs'],
} satisfies Meta<typeof Label>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithClassName: Story = {
    args: { className: 'label--small' },
};

export const WithInput: Story = {
    render: function WithInput(args) {
        const id = useId();

        return (
            <div className="flex items-center">
                <Label {...args} htmlFor={id} />
                <Input id={id} />
            </div>
        );
    },
};
