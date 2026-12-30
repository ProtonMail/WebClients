import { useRef, useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Button } from '@proton/atoms/Button/Button';
import { ContextMenu } from '@proton/atoms/ContextMenu/ContextMenu';
import { ContextMenuButton } from '@proton/atoms/ContextMenu/ContextMenuButton';
import { ContextSeparator } from '@proton/atoms/ContextMenu/ContextSeparator';
import { DropdownBorderRadius } from '@proton/atoms/Dropdown/Dropdown';
import { DropdownSizeUnit } from '@proton/atoms/Dropdown/utils';
import type { PopperPosition } from '@proton/atoms/Popper/interface';
import { IcPencil } from '@proton/icons/icons/IcPencil';
import { IcTrash } from '@proton/icons/icons/IcTrash';

const meta = {
    title: 'Atoms/ContextMenu',
    component: ContextMenu,
    parameters: {
        docs: {
            description: {
                component:
                    'A floating menu that opens at pointer coordinates or next to an anchor for keyboard access.',
            },
        },
    },
    tags: ['autodocs'],
} satisfies Meta<typeof ContextMenu>;

export default meta;

type Options = Pick<React.ComponentProps<typeof ContextMenu>, 'autoClose' | 'className' | 'size' | 'borderRadius'>;
type Story = StoryObj<Options>;

const Example = ({ autoClose, borderRadius, className, size }: Options) => {
    const anchorRef = useRef<HTMLButtonElement>(null);
    const [isOpen, setIsOpen] = useState(false);
    const [position, setPosition] = useState<PopperPosition>();
    const close = () => setIsOpen(false);

    return (
        <div style={{ minHeight: '8rem' }}>
            <Button
                ref={anchorRef}
                aria-expanded={isOpen}
                onClick={(event) => {
                    const { bottom, left } = event.currentTarget.getBoundingClientRect();
                    setPosition({ top: bottom, left });
                    setIsOpen(true);
                }}
                onContextMenu={(event) => {
                    event.preventDefault();
                    setPosition({ top: event.clientY, left: event.clientX });
                    setIsOpen(true);
                }}
            >
                Show actions
            </Button>
            <ContextMenu
                anchorRef={anchorRef}
                isOpen={isOpen}
                position={position}
                close={close}
                autoClose={autoClose}
                borderRadius={borderRadius}
                className={className}
                size={size}
            >
                <ContextMenuButton name="Rename" icon={<IcPencil />} action={close} />
                <ContextSeparator />
                <ContextMenuButton name="Delete" icon={<IcTrash />} action={close} />
            </ContextMenu>
        </div>
    );
};

const renderExample = ({ autoClose, borderRadius, className, size }: Options) => {
    return <Example autoClose={autoClose} borderRadius={borderRadius} className={className} size={size} />;
};

export const Pointer: Story = {
    render: renderExample,
    play: async ({ canvas, userEvent }) => {
        const trigger = canvas.getByRole('button', { name: 'Show actions' });
        const { x, y, width, height } = trigger.getBoundingClientRect();
        await userEvent.pointer({
            keys: '[MouseRight]',
            target: trigger,
            coords: { clientX: x + width / 2, clientY: y + height / 2 },
        });
    },
};

export const Keyboard: Story = {
    render: renderExample,
    play: async ({ canvas, userEvent }) => {
        canvas.getByRole('button', { name: 'Show actions' }).focus();
        await userEvent.keyboard('{Enter}');
    },
};

export const CustomAppearance: Story = {
    ...Keyboard,
    args: {
        borderRadius: DropdownBorderRadius.LG,
        className: 'p-2',
        size: { width: DropdownSizeUnit.Anchor },
    },
};

export const KeepOpenOnRightClick: Story = {
    ...Keyboard,
    args: { autoClose: false },
    play: async (context) => {
        const { canvas, canvasElement, userEvent } = context;
        await Keyboard.play?.(context);

        const trigger = canvas.getByRole('button', { name: 'Show actions', expanded: true });
        await userEvent.pointer({ keys: '[MouseRight]', target: canvasElement });

        if (trigger.getAttribute('aria-expanded') !== 'true') {
            throw new Error('The context menu closed after right-clicking outside the trigger.');
        }
    },
};
