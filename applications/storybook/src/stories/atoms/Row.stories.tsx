import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Row } from '@proton/atoms/Row/Row';

const meta: Meta<typeof Row> = {
    title: 'Atoms/Row',
    component: Row,
    tags: ['autodocs'],
    args: {
        children: (
            <>
                <span className="p-2 bg-weak">First item</span>
                <span className="p-2 bg-weak">Second item</span>
            </>
        ),
    },
    parameters: {
        docs: {
            description: {
                component: 'A flex row that stacks its children below the medium breakpoint by default.',
            },
        },
    },
};

export default meta;

type Story = StoryObj<typeof Row>;

export const Default: Story = {};

export const KeepHorizontalOnMobile: Story = {
    args: {
        collapseOnMobile: false,
    },
};

export const WithCustomSpacing: Story = {
    args: {
        className: 'gap-4',
    },
};
