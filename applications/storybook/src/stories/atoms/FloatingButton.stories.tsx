import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { FloatingButton } from '@proton/atoms/FloatingButton/FloatingButton';
import { IcPlus } from '@proton/icons/icons/IcPlus';

const meta: Meta<typeof FloatingButton> = {
    title: 'Atoms/FloatingButton',
    component: FloatingButton,
    args: { 'aria-label': 'Create', children: <IcPlus /> },
    decorators: [
        (Story) => (
            <div className="w-full" style={{ minHeight: '10rem', transform: 'translateZ(0)' }}>
                <Story />
            </div>
        ),
    ],
    parameters: {
        docs: {
            description: {
                component: 'A round button for a primary action that floats at the bottom of the viewport.',
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof FloatingButton>;

export const Default: Story = {};
export const Disabled: Story = { args: { disabled: true } };
export const Loading: Story = { args: { loading: true } };
