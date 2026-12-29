import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { InputField } from '@proton/atoms/InputField/InputField';

const meta: Meta<typeof InputField> = {
    title: 'Atoms/InputField',
    argTypes: {
        label: {
            control: 'text',
        },
        hint: {
            control: 'text',
        },
        assistiveText: {
            control: 'text',
        },
    },
    component: InputField,
    parameters: {
        docs: {
            description: {
                component: 'Wraps an input or another control with a label, hint, and accessible feedback.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof InputField>;

export const Default: Story = {
    args: {
        assistiveText: 'Assistive text',
        hint: 'Hint',
        label: 'Label',
        placeholder: 'Placeholder',
    },
};

export const Email: Story = {
    args: { type: 'email', label: 'Email address', placeholder: 'name@example.test' },
};

export const Disabled: Story = {
    args: {
        disabled: true,
        placeholder: 'Placeholder',
    },
};

export const DisabledOnlyField: Story = {
    args: {
        disabled: true,
        disabledOnlyField: true,
        label: 'Name',
        assistiveText: 'Contact support to change your name',
    },
};

export const Bigger: Story = {
    args: {
        bigger: true,
        placeholder: 'Placeholder',
    },
};

export const Dense: Story = {
    args: {
        dense: true,
        placeholder: 'Placeholder',
    },
};

export const Error: Story = {
    args: {
        label: 'Name',
        error: 'Enter your name',
        placeholder: 'Placeholder',
    },
};

export const Warning: Story = {
    args: {
        label: 'Name',
        placeholder: 'Placeholder',
        warning: 'Check the spelling of your name',
    },
};

export const ReadOnly: Story = {
    args: {
        label: 'Account name',
        readOnly: true,
        value: 'Example account',
    },
};

export const ReadOnlyWithoutFieldStyling: Story = {
    args: {
        label: 'Account name',
        readOnly: true,
        disableReadOnlyField: true,
        value: 'Example account',
    },
};

export const DenseWithError: Story = {
    args: {
        dense: true,
        label: 'Name',
        error: 'Enter your name',
        placeholder: 'Placeholder',
    },
};
