import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { TextAreaWithCounter } from '@proton/atoms/TextAreaWithCounter/TextAreaWithCounter';

const meta: Meta<typeof TextAreaWithCounter> = {
    title: 'Atoms/TextAreaWithCounter',
    component: TextAreaWithCounter,
    args: { 'aria-label': 'Notes', value: 'Meeting notes' },
    parameters: {
        docs: {
            description: {
                component: 'A text area that can display the current character count and enforce a character limit.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof TextAreaWithCounter>;

export const Default: Story = {};
export const WithCount: Story = { args: { showCharacterCount: true } };
export const WithLimit: Story = { args: { showCharacterCount: true, maxCharacterCount: 30 } };
export const CountOnLeft: Story = {
    args: {
        showCharacterCount: true,
        maxCharacterCount: 30,
        counterPosition: 'bottom-left',
        characterCountClassName: 'text-semibold',
    },
};
export const OverLimit: Story = {
    args: { showCharacterCount: true, maxCharacterCount: 10 },
};
