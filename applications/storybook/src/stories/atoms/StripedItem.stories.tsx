import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { StripedItem } from '@proton/atoms/StripedList/StripedItem';
import { StripedList } from '@proton/atoms/StripedList/StripedList';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';

const meta: Meta<typeof StripedItem> = {
    title: 'Atoms/StripedItem',
    component: StripedItem,
    parameters: {
        docs: {
            description: {
                component:
                    'A list item with a leading slot and an optional tooltip beside the label or at the far edge.',
            },
        },
    },
    args: { left: <IcCheckmark />, children: 'Custom domains' },
    render: (args) => (
        <StripedList alternate="odd">
            <StripedItem {...args} />
        </StripedList>
    ),
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof StripedItem>;

export const Default: Story = {};

export const InlineTooltip: Story = { args: { tooltip: 'Use your own domain for email.' } };

export const RightAlignedTooltip: Story = { args: { ...InlineTooltip.args, rightAlignedTooltip: true } };

export const WithClassName: Story = { args: { className: 'color-primary' } };
