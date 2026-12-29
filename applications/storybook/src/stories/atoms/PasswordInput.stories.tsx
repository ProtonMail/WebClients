import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { PasswordInputTwo } from '@proton/atoms/PasswordInput/PasswordInput';

const meta: Meta<typeof PasswordInputTwo> = {
    title: 'Atoms/PasswordInput',
    component: PasswordInputTwo,
    tags: ['autodocs'],
    args: {
        'aria-label': 'Password',
        placeholder: 'Enter a password',
        defaultType: 'password',
    },
    parameters: {
        docs: {
            description: {
                component: 'An input that masks text by default and has a control to show or hide it.',
            },
        },
    },
};

export default meta;

type Story = StoryObj<typeof PasswordInputTwo>;

export const Default: Story = {};

export const InitiallyVisible: Story = {
    args: { defaultType: 'text' },
};

export const Disabled: Story = {
    args: { disabled: true },
};

export const WithSuffix: Story = {
    args: { suffix: <span className="color-weak">Optional</span> },
};
