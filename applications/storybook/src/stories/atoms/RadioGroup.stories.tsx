import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { RadioGroup } from '@proton/atoms/RadioGroup/RadioGroup';
import noop from '@proton/utils/noop';

const weather = ['Snow', 'Sunshine', 'Rain'];
const options = weather.map((option) => ({ value: option, label: option }));

const meta: Meta<typeof RadioGroup<string>> = {
    title: 'Atoms/RadioGroup',
    component: RadioGroup<string>,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'Renders radio options that share a name. The caller owns the selected value.',
            },
        },
    },
    args: {
        name: 'weather',
        options,
        onChange: noop,
    },
    render: (args) => {
        const [selected, setSelected] = useState(args.value);

        return (
            <>
                {args.ariaDescribedBy && <p id={args.ariaDescribedBy}>Choose one weather condition.</p>}
                <RadioGroup
                    name={args.name}
                    options={args.options}
                    onChange={(value) => {
                        setSelected(value);
                        args.onChange(value);
                    }}
                    value={selected}
                    className={args.className}
                    ariaDescribedBy={args.ariaDescribedBy}
                    disableChange={args.disableChange}
                />
            </>
        );
    },
};

export default meta;

type Story = StoryObj<typeof RadioGroup<string>>;

export const Default: Story = {};

export const Selected: Story = {
    args: { name: 'weather-selected', value: 'Snow' },
};

export const Disabled: Story = {
    args: {
        name: 'weather-disabled',
        value: 'Snow',
        options: options.map((option) => ({ ...option, disabled: true })),
    },
};

export const WithDisabledOption: Story = {
    args: {
        name: 'weather-partly-disabled',
        options: options.map((option) => ({ ...option, disabled: option.value === 'Rain' })),
    },
};

export const WithDescription: Story = {
    args: { name: 'weather-described', ariaDescribedBy: 'weather-description' },
};

export const WithCustomSpacing: Story = {
    args: { name: 'weather-custom-spacing', className: 'mr-4 mb-0' },
};

export const WithChangeDisabled: Story = {
    args: { name: 'weather-change-disabled', value: 'Snow', disableChange: true },
};
