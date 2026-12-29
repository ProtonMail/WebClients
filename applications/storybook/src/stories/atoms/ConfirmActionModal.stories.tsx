import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Button } from '@proton/atoms/Button/Button';
import { ConfirmActionModal } from '@proton/atoms/ConfirmActionModal/ConfirmActionModal';
import { useModalState } from '@proton/atoms/Modal/useModalState';
import noop from '@proton/utils/noop';

const meta = {
    title: 'Atoms/ConfirmActionModal',
    component: ConfirmActionModal,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component: 'Ask for confirmation before an action. The submit button stays busy while the action runs.',
            },
        },
    },
    argTypes: { open: { control: false } },
    args: {
        title: 'Remove item?',
        message: 'You cannot undo this action.',
        submitText: 'Remove',
        cancelText: 'Keep item',
        open: false,
        onClose: noop,
        onExit: noop,
    },
    render: (args) => {
        const [modalProps, setOpen, shouldRender] = useModalState({ onClose: args.onClose, onExit: args.onExit });
        return (
            <>
                <Button onClick={() => setOpen(true)}>Open confirmation</Button>
                {shouldRender && <ConfirmActionModal {...args} {...modalProps} />}
            </>
        );
    },
} satisfies Meta<typeof ConfirmActionModal>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Destructive: Story = {};

export const Undoable: Story = {
    args: {
        actionType: 'norm',
        canUndo: true,
        title: 'Archive item?',
        message: 'You can restore this item from the archive.',
        submitText: 'Archive',
    },
};

export const Busy: Story = { args: { loading: true } };
