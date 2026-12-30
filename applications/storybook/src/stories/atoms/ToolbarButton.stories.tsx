import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Toolbar } from '@proton/atoms/Toolbar/Toolbar';
import { ToolbarButton } from '@proton/atoms/ToolbarButton/ToolbarButton';
import { IcArrowRight } from '@proton/icons/icons/IcArrowRight';

const meta: Meta<typeof ToolbarButton> = {
    title: 'Atoms/ToolbarButton',
    component: ToolbarButton,
    tags: ['autodocs'],
    args: {
        children: 'Next',
    },
    decorators: [
        (Story) => {
            return (
                <Toolbar>
                    <Story />
                </Toolbar>
            );
        },
    ],
    parameters: {
        docs: {
            description: {
                component: 'An action inside a toolbar that supports a tooltip and can show a loading indicator.',
            },
        },
    },
};

export default meta;

type Story = StoryObj<typeof ToolbarButton>;

export const Default: Story = {};

export const WithIconAndTooltip: Story = {
    args: {
        children: undefined,
        icon: <IcArrowRight />,
        'aria-label': 'Next',
        title: 'Go to the next item',
    },
};

export const Disabled: Story = {
    args: {
        disabled: true,
    },
};

export const Loading: Story = {
    args: {
        loading: true,
        icon: <IcArrowRight />,
        children: undefined,
        'aria-label': 'Next',
    },
};
