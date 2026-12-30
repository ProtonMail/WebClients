import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { ContextMenuButton } from '@proton/atoms/ContextMenu/ContextMenuButton';
import { IcPencil } from '@proton/icons/icons/IcPencil';
import noop from '@proton/utils/noop';

const meta = {
    title: 'Atoms/ContextMenuButton',
    component: ContextMenuButton,
    args: {
        name: 'Rename',
        icon: <IcPencil />,
        action: noop,
        testId: 'rename-action',
    },
    parameters: {
        docs: {
            description: {
                component: 'An icon and label for a context menu action. Pass an ID when the label is not a string.',
            },
        },
    },
    tags: ['autodocs'],
} satisfies Meta<typeof ContextMenuButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Disabled: Story = { args: { disabled: true } };
export const RichLabel: Story = { args: { id: 'rename', name: <strong>Rename</strong> } };
