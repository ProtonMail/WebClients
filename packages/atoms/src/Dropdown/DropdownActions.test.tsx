// @vitest-environment jsdom

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { DropdownActionProps } from './DropdownActions';
import { DropdownActions } from './DropdownActions';
import { DropdownActionsIcon } from './DropdownActionsIcon';

const primary = { key: 'edit', text: 'Edit', label: 'Edit item' };
const overflow = { key: 'duplicate', text: 'Duplicate', label: 'Duplicate item' };
const actions: DropdownActionProps[] = [primary, overflow];
const icon = <span aria-hidden="true">⋯</span>;

describe('DropdownActions', () => {
    it('renders nothing without actions', () => {
        render(<DropdownActions />);
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('renders a single action as a standalone button', async () => {
        const onClick = vi.fn();
        render(<DropdownActions list={[{ ...primary, onClick }]} />);

        await userEvent.click(screen.getByRole('button', { name: 'Edit item' }));
        expect(onClick).toHaveBeenCalledOnce();
        expect(screen.queryByTestId('dropdownActions:dropdown')).not.toBeInTheDocument();
    });

    it('keeps the primary action outside the overflow menu', async () => {
        const onClick = vi.fn();
        render(<DropdownActions list={[primary, { ...overflow, onClick }]} />);

        const trigger = screen.getByTestId('dropdownActions:dropdown');
        expect(screen.getByRole('button', { name: 'Edit item' })).toBeVisible();
        expect(screen.queryByRole('button', { name: 'Duplicate item' })).not.toBeInTheDocument();

        await userEvent.click(trigger);
        expect(screen.getAllByRole('button', { name: 'Edit item' })).toHaveLength(1);
        await userEvent.click(screen.getByRole('button', { name: 'Duplicate item' }));
        expect(onClick).toHaveBeenCalledOnce();
    });

    it('keeps a disabled overflow action with a tooltip visible but inert', async () => {
        const onClick = vi.fn();
        render(<DropdownActions list={[primary, { ...overflow, disabled: true, tooltip: 'Owner only', onClick }]} />);

        await userEvent.click(screen.getByTestId('dropdownActions:dropdown'));
        const action = screen.getByRole('button', { name: 'Duplicate item' });
        expect(action).toBeVisible();
        expect(screen.getByRole('button', { name: 'More info: Owner only' })).toBeVisible();
        await userEvent.click(action);
        expect(onClick).not.toHaveBeenCalled();
    });

    it.each([{ disabled: true }, { loading: true }])('disables the split button with %o', (props) => {
        render(<DropdownActions list={actions} {...props} />);

        expect(screen.getByRole('button', { name: 'Edit item' })).toBeDisabled();
        expect(screen.getByTestId('dropdownActions:dropdown')).toBeDisabled();
    });

    it('puts all actions in the menu when an icon is supplied', async () => {
        render(<DropdownActions list={actions} iconElement={icon} />);

        const trigger = screen.getByRole('button', { name: 'Open actions dropdown' });
        expect(screen.queryByRole('button', { name: 'Edit item' })).not.toBeInTheDocument();
        await userEvent.click(trigger);
        expect(screen.getByRole('button', { name: 'Edit item' })).toBeVisible();
        expect(screen.getByRole('button', { name: 'Duplicate item' })).toBeVisible();
    });
});

describe('DropdownActionsIcon', () => {
    it('autofocuses the labeled trigger and opens with the keyboard', async () => {
        render(<DropdownActionsIcon list={actions} iconElement={icon} aria-label="Item actions" autoFocus />);

        expect(screen.getByRole('button', { name: 'Item actions' })).toHaveFocus();
        await userEvent.keyboard('{Enter}');
        expect(screen.getByRole('button', { name: 'Edit item' })).toBeVisible();
    });

    it.each([{ disabled: true }, { loading: true }])('disables the icon trigger with %o', (props) => {
        render(<DropdownActionsIcon list={actions} iconElement={icon} aria-label="Item actions" {...props} />);
        expect(screen.getByRole('button', { name: 'Item actions' })).toBeDisabled();
    });
});
