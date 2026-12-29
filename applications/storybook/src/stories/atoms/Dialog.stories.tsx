import { useId, useRef, useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Button } from '@proton/atoms/Button/Button';
import { Dialog } from '@proton/atoms/Dialog/Dialog';
import { useFocusTrap } from '@proton/atoms/FocusTrap/useFocusTrap';

const meta: Meta<typeof Dialog> = {
    title: 'Atoms/Dialog',
    component: Dialog,
    tags: ['autodocs'],
    parameters: {
        docs: {
            description: {
                component:
                    'Dialog forwards its ref and attributes to the native dialog element. Use useFocusTrap when the caller needs to contain Tab focus and restore it on keyboard dismissal.',
            },
        },
    },
};

export default meta;

type Story = StoryObj<typeof Dialog>;

export const Open: Story = {
    args: { open: true },
    render: (args) => {
        return (
            <Dialog {...args} className="relative border rounded p-4" aria-label="Open dialog example">
                This non-modal dialog opens without moving focus.
            </Dialog>
        );
    },
};

const FocusTrapExample = () => {
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const trapProps = useFocusTrap({ rootRef, active: open });

    return (
        <div>
            <Button onClick={() => setOpen(true)}>Open dialog</Button>
            {open && (
                <Dialog
                    {...trapProps}
                    ref={rootRef}
                    open
                    className="relative border rounded p-4"
                    aria-labelledby={titleId}
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                            setOpen(false);
                        }
                    }}
                >
                    <h2 id={titleId}>Keyboard focus example</h2>
                    <p>Tab and Shift+Tab wrap between the buttons. Press Escape to close and restore focus.</p>
                    <div className="flex gap-2">
                        <Button data-focus-trap-fallback="0" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                        <Button onClick={() => setOpen(false)}>Done</Button>
                    </div>
                </Dialog>
            )}
        </div>
    );
};

export const WithFocusTrap: Story = {
    render: () => {
        return <FocusTrapExample />;
    },
};
