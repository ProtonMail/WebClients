import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { DropdownActions } from '@proton/atoms/Dropdown/DropdownActions';
import { IcThreeDotsVertical } from '@proton/icons/icons/IcThreeDotsVertical';

const meta: Meta<typeof DropdownActions> = {
    title: 'Atoms/DropdownActions',
    component: DropdownActions,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'Renders a single action, a primary button with an overflow menu, or an icon-only menu.',
            },
        },
    },
    args: {
        list: [
            { key: 'edit', text: 'Edit' },
            { key: 'duplicate', text: 'Duplicate' },
        ],
    },
};

export default meta;
type Story = StoryObj<typeof DropdownActions>;

export const SplitButton: Story = {};
export const SingleAction: Story = {
    args: {
        list: [{ key: 'edit', text: 'Edit', label: 'Edit item', tooltip: 'Change the item details' }],
    },
};
export const IconOnly: Story = {
    args: { iconElement: <IcThreeDotsVertical /> },
};
export const Disabled: Story = { args: { disabled: true } };
export const Loading: Story = { args: { loading: true } };
export const Small: Story = { args: { size: 'small' } };
export const AutoFocus: Story = {
    tags: ['!autodocs'],
    args: { autoFocus: true },
};
export const DisabledOverflowAction: Story = {
    args: {
        list: [
            { key: 'edit', text: 'Edit' },
            { key: 'duplicate', text: 'Duplicate', disabled: true, tooltip: 'Only owners can duplicate this item' },
        ],
    },
};
export const NoActions: Story = { args: { list: [] } };
