import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { DropdownActionsIcon } from '@proton/atoms/Dropdown/DropdownActionsIcon';
import { IcThreeDotsVertical } from '@proton/icons/icons/IcThreeDotsVertical';

const meta: Meta<typeof DropdownActionsIcon> = {
    title: 'Atoms/DropdownActionsIcon',
    component: DropdownActionsIcon,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'Opens an action menu from an icon button, without a primary action or caret.',
            },
        },
    },
    args: {
        'aria-label': 'Item actions',
        iconElement: <IcThreeDotsVertical />,
        list: [
            { key: 'edit', text: 'Edit', label: 'Edit item', tooltip: 'Change the item details' },
            { key: 'duplicate', text: 'Duplicate', disabled: true },
        ],
    },
};

export default meta;
type Story = StoryObj<typeof DropdownActionsIcon>;

export const Default: Story = {};
export const Disabled: Story = { args: { disabled: true } };
export const Loading: Story = { args: { loading: true } };
export const Small: Story = { args: { size: 'small' } };
export const AutoFocus: Story = {
    tags: ['!autodocs'],
    args: { autoFocus: true },
};
