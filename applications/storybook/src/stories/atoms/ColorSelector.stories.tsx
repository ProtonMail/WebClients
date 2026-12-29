import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { ColorSelector } from '@proton/atoms/ColorSelector/ColorSelector';
import noop from '@proton/utils/noop';

const colors = [
    { value: '#5252CC', label: 'Indigo' },
    { value: '#179FD9', label: 'Blue' },
    { value: '#1DA583', label: 'Green' },
    { value: '#F78400', label: 'Orange' },
    { value: '#EC3E7C', label: 'Pink' },
];

const meta: Meta<typeof ColorSelector> = {
    title: 'Atoms/ColorSelector',
    component: ColorSelector,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'A radio group of swatches for picking one color from a supplied palette.',
            },
        },
    },
    args: { colors, selected: colors[0].value, onChange: noop },
    render: function Controlled({ selected, onChange, autoFocus, ...args }, { viewMode }) {
        const [color, setColor] = useState<string>();
        return (
            <ColorSelector
                {...args}
                selected={color ?? selected}
                autoFocus={viewMode === 'story' && autoFocus}
                onChange={(next) => {
                    setColor(next);
                    onChange(next);
                }}
            />
        );
    },
};

export default meta;
type Story = StoryObj<typeof ColorSelector>;

export const Default: Story = {};

export const Inline: Story = {
    args: { inline: true },
};

export const FocusSelectedSwatch: Story = {
    args: { autoFocus: true, selected: colors[2].value },
};
