import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Toolbar } from '@proton/atoms/Toolbar/Toolbar';
import { ToolbarButton } from '@proton/atoms/ToolbarButton/ToolbarButton';

const meta: Meta<typeof Toolbar> = {
    title: 'Atoms/Toolbar',
    component: Toolbar,
    tags: ['autodocs'],
    args: {
        children: (
            <>
                <ToolbarButton>Previous</ToolbarButton>
                <ToolbarButton>Next</ToolbarButton>
            </>
        ),
    },
    parameters: {
        docs: {
            description: {
                component: 'Groups actions in a navigation landmark named Toolbar by default.',
            },
        },
    },
};

export default meta;

type Story = StoryObj<typeof Toolbar>;

export const Default: Story = {};

export const CustomLabelAndClassName: Story = {
    args: {
        'aria-label': 'Page navigation',
        className: 'border',
    },
};
