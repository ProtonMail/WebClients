import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { ContextSeparator } from '@proton/atoms/ContextMenu/ContextSeparator';

const meta = {
    title: 'Atoms/ContextSeparator',
    component: ContextSeparator,
    decorators: [
        (Story) => (
            <div>
                <div>File actions</div>
                <Story />
                <div>Sharing actions</div>
            </div>
        ),
    ],
    parameters: {
        docs: {
            description: {
                component: 'A horizontal rule that separates groups of context menu actions.',
            },
        },
    },
    tags: ['autodocs'],
} satisfies Meta<typeof ContextSeparator>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Spaced: Story = { args: { className: 'my-2' } };
