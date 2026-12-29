import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { useFormErrors } from '@proton/atoms/Form/useFormErrors';
import { InputField } from '@proton/atoms/InputField/InputField';

interface ExampleProps {
    dense?: boolean;
}

const FormExample = ({ dense }: ExampleProps) => {
    const [name, setName] = useState('');
    const { validator, onFormSubmit, reset } = useFormErrors();

    return (
        <Form
            aria-label="Profile"
            dense={dense}
            onSubmit={(event) => {
                if (onFormSubmit(event.currentTarget)) {
                    reset();
                }
            }}
        >
            <InputField
                label="Display name"
                value={name}
                onChange={(event) => setName(event.currentTarget.value)}
                error={validator([name.trim() ? '' : 'Enter a display name'])}
            />
            <Button type="submit">Save</Button>
        </Form>
    );
};

const meta: Meta<typeof Form> = {
    title: 'Atoms/Form',
    component: Form,
    tags: ['autodocs'],
    args: { dense: false },
    parameters: {
        docs: {
            description: {
                component:
                    'Groups input fields, provides a shared density setting, and prevents native form submission.',
            },
        },
    },
};

export default meta;

type Story = StoryObj<typeof Form>;

export const Default: Story = {
    render: ({ dense }) => <FormExample dense={dense} />,
    parameters: {
        docs: {
            description: {
                story: 'Submit an empty display name to see how useFormErrors displays and scrolls to a validation error.',
            },
        },
    },
};

export const Dense: Story = {
    ...Default,
    args: { dense: true },
};
