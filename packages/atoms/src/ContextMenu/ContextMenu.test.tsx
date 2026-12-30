// @vitest-environment jsdom

import { useRef } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ContextMenuProps } from './ContextMenu';
import { ContextMenu } from './ContextMenu';
import { ContextMenuButton } from './ContextMenuButton';
import { ContextSeparator } from './ContextSeparator';

const renderMenu = ({
    autoClose,
    close = vi.fn(),
    action = vi.fn(),
}: Pick<ContextMenuProps, 'autoClose'> & { close?: () => void; action?: () => void } = {}) => {
    const Example = () => {
        const anchorRef = useRef<HTMLButtonElement>(null);
        return (
            <>
                <button ref={anchorRef} type="button">
                    Anchor
                </button>
                <ContextMenu anchorRef={anchorRef} isOpen close={close} autoClose={autoClose}>
                    <ContextMenuButton name="Rename" icon={<svg />} action={action} />
                    <ContextSeparator />
                    <ContextMenuButton name="Delete" icon={<svg />} action={action} disabled />
                </ContextMenu>
            </>
        );
    };

    render(<Example />);
    return { close, action };
};

describe('ContextMenu', () => {
    it('closes on a subsequent context menu event by default', () => {
        const { close } = renderMenu();

        fireEvent.contextMenu(screen.getByRole('button', { name: 'Anchor' }));

        expect(close).toHaveBeenCalledTimes(1);
    });

    it('ignores context menu events when autoClose is false, but still closes on Escape', async () => {
        const { close } = renderMenu({ autoClose: false });

        fireEvent.contextMenu(screen.getByRole('button', { name: 'Anchor' }));
        expect(close).not.toHaveBeenCalled();

        screen.getByRole('button', { name: 'Rename' }).focus();
        await userEvent.keyboard('{Escape}');
        expect(close).toHaveBeenCalledTimes(1);
    });

    it('renders a separator and lets keyboard users activate only enabled actions', async () => {
        const { action } = renderMenu();

        expect(screen.getByRole('separator')).toBeVisible();
        const disabled = screen.getByRole('button', { name: 'Delete' });
        expect(disabled).toBeDisabled();
        await userEvent.click(disabled);
        expect(action).not.toHaveBeenCalled();

        screen.getByRole('button', { name: 'Rename' }).focus();
        await userEvent.keyboard('{Enter}');
        expect(action).toHaveBeenCalledTimes(1);
    });
});
