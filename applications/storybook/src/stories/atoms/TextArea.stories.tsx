import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { TextArea } from '@proton/atoms/TextArea/TextArea';

const meta: Meta<typeof TextArea> = {
    title: 'Atoms/TextArea',
    component: TextArea,
    args: {
        'aria-label': 'Message',
        placeholder: 'Enter your message',
    },
    argTypes: {
        error: { control: 'boolean' },
    },
    parameters: {
        docs: {
            description: {
                component: 'A multiline text input with optional automatic growth between row limits.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof TextArea>;

export const Default: Story = {};

export const FixedRows: Story = {
    args: { rows: 3 },
};

export const AutoGrow: Story = {
    args: { autoGrow: true, minRows: 2, rows: 5, defaultValue: 'Add more lines to grow.' },
};

export const Invalid: Story = {
    args: { error: true, defaultValue: 'Incomplete message' },
};

export const Disabled: Story = {
    args: { disabled: true, defaultValue: 'Disabled message' },
};

export const ReadOnly: Story = {
    args: { readOnly: true, value: 'Read-only message' },
};

export const ChangeCallbacksDisabled: Story = {
    args: { disableChange: true, value: 'This value does not change' },
};

export const Unstyled: Story = {
    args: { unstyled: true, defaultValue: 'Unstyled message' },
};
