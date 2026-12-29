import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { ColorPicker } from '@proton/atoms/ColorPicker/ColorPicker';
import noop from '@proton/utils/noop';

const meta: Meta<typeof ColorPicker> = {
    title: 'Atoms/ColorPicker',
    component: ColorPicker,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'Choose a color from the accent palette, inline or in a dropdown.',
            },
        },
    },
    args: { color: '#5252CC', onChange: noop },
    render: function Controlled({ color, onChange, ...args }) {
        const [selected, setSelected] = useState<string>();
        return (
            <ColorPicker
                {...args}
                color={selected ?? color}
                onChange={(next) => {
                    setSelected(next);
                    onChange(next);
                }}
            />
        );
    },
};

export default meta;
type Story = StoryObj<typeof ColorPicker>;

export const Dropdown: Story = {};

export const IconOnly: Story = {
    args: { displayColorName: false },
};

export const Inline: Story = {
    args: { layout: 'inline' },
};

export const Disabled: Story = {
    args: { layout: 'dropdown', disabled: true },
};
