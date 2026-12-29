import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { IntegerInput } from '@proton/atoms/IntegerInput/IntegerInput';

const meta: Meta<typeof IntegerInput> = {
    title: 'Atoms/IntegerInput',
    component: IntegerInput,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'Accepts whole numbers, supports optional bounds, and reports an empty field as undefined.',
            },
        },
    },
    args: {
        'aria-label': 'Count',
        value: 3,
    },
};

export default meta;

type Story = StoryObj<typeof IntegerInput>;

export const Default: Story = {
    render: ({ 'aria-label': label, value, min, max, step, error, isSubmitted, disabled }) => {
        const [count, setCount] = useState(value);

        return (
            <IntegerInput
                aria-label={label}
                value={count}
                onChange={setCount}
                min={min}
                max={max}
                step={step}
                error={error}
                isSubmitted={isSubmitted}
                disabled={disabled}
            />
        );
    },
};

export const Bounded: Story = {
    ...Default,
    args: { min: 1, max: 9, step: 2 },
};

export const Empty: Story = {
    ...Default,
    args: { value: undefined },
};

export const SubmittedWithError: Story = {
    ...Default,
    args: { value: undefined, error: 'Enter a count', isSubmitted: true },
};

export const Disabled: Story = {
    ...Default,
    args: { disabled: true },
};
