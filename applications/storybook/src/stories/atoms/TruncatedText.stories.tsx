import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { TruncatedText } from '@proton/atoms/TruncatedText/TruncatedText';

const meta: Meta<typeof TruncatedText> = {
    title: 'Atoms/TruncatedText',
    component: TruncatedText,
    tags: ['autodocs'],
    args: {
        children: 'This text can be expanded to show the full string.',
        maxChars: 25,
    },
    parameters: {
        docs: {
            description: {
                component: 'Shows a character-limited preview with a button to show or hide the rest of the text.',
            },
        },
    },
};

export default meta;

type Story = StoryObj<typeof TruncatedText>;

export const WithToggle: Story = {};

export const WithoutToggle: Story = {
    args: { maxChars: 60 },
};
