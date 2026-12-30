import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { StripedItem } from '@proton/atoms/StripedList/StripedItem';
import { StripedList } from '@proton/atoms/StripedList/StripedList';
import { IcCheckmark } from '@proton/icons/icons/IcCheckmark';

const meta: Meta<typeof StripedList> = {
    title: 'Atoms/StripedList',
    component: StripedList,
    parameters: {
        docs: {
            description: {
                component:
                    'A list with alternating row backgrounds, often used with StripedItem for an icon and label.',
            },
        },
    },
    args: {
        alternate: 'even',
        children: (
            <>
                <StripedItem left={<IcCheckmark />}>Unlimited folders</StripedItem>
                <StripedItem left={<IcCheckmark />}>Custom domains</StripedItem>
                <StripedItem left={<IcCheckmark />}>Additional addresses</StripedItem>
            </>
        ),
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof StripedList>;

export const EvenRows: Story = {};

export const OddRows: Story = { args: { alternate: 'odd' } };

export const WithClassName: Story = { args: { className: 'border rounded p-2' } };
