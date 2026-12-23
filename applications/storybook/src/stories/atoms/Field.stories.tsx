import { useId } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Field } from '@proton/atoms/Field/Field';
import { Input } from '@proton/atoms/Input/Input';

const ExampleControl = () => {
    const id = useId();

    return (
        <>
            <label htmlFor={id}>Display name</label>
            <Input id={id} />
        </>
    );
};

const meta = {
    title: 'Atoms/Field',
    component: Field,
    args: { children: <ExampleControl /> },
    parameters: {
        docs: {
            description: {
                component: 'Field wraps form content in a full-width container and accepts a custom class name.',
            },
        },
    },
    tags: ['autodocs'],
} satisfies Meta<typeof Field>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithClassName: Story = {
    args: { className: 'w-auto p-2 border rounded' },
};
