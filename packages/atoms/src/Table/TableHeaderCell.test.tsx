import type { ComponentProps } from 'react';

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { TableHeaderCell } from './TableHeaderCell';

const Header = (props: ComponentProps<typeof TableHeaderCell>) => (
    <table>
        <thead>
            <tr>
                <TableHeaderCell {...props}>Name</TableHeaderCell>
            </tr>
        </thead>
    </table>
);

describe('TableHeaderCell', () => {
    it('renders a plain column header without sort controls', () => {
        render(<Header className="header" />);

        const header = screen.getByRole('columnheader', { name: 'Name' });
        expect(header).toHaveAttribute('scope', 'col');
        expect(header).toHaveClass('header');
        expect(header).not.toHaveAttribute('aria-sort');
        expect(within(header).queryByRole('button')).not.toBeInTheDocument();
    });

    it('sorts with Enter, Space or a click and does not submit a form', async () => {
        const onSort = vi.fn();
        const onSubmit = vi.fn();
        const user = userEvent.setup();
        render(
            <form onSubmit={onSubmit}>
                <Header onSort={onSort} />
            </form>
        );

        const header = screen.getByRole('columnheader');
        const button = within(header).getByRole('button', { name: 'Name' });
        expect(header).not.toHaveAttribute('aria-sort');
        await user.tab();
        expect(button).toHaveFocus();
        await user.keyboard('{Enter}');
        expect(onSort).toHaveBeenCalledTimes(1);
        await user.keyboard(' ');
        expect(onSort).toHaveBeenCalledTimes(2);
        await user.click(button);
        expect(onSort).toHaveBeenCalledTimes(3);
        expect(onSubmit).not.toHaveBeenCalled();
    });

    it.each([
        [SORT_DIRECTION.ASC, 'ascending'],
        [SORT_DIRECTION.DESC, 'descending'],
    ])('exposes %s on the column header', (direction, ariaSort) => {
        render(<Header direction={direction} onSort={vi.fn()} />);

        expect(screen.getByRole('columnheader')).toHaveAttribute('aria-sort', ariaSort);
        expect(screen.getByRole('button', { name: 'Name' })).not.toHaveAttribute('aria-sort');
    });

    it('indicates loading without changing the name of the sort button', () => {
        const { rerender } = render(<Header onSort={vi.fn()} isLoading />);

        expect(screen.getByRole('columnheader')).toHaveAttribute('aria-busy', 'true');
        expect(screen.getByTestId('circle-loader')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Name' })).toBeInTheDocument();

        rerender(<Header onSort={vi.fn()} />);
        expect(screen.getByRole('columnheader')).not.toHaveAttribute('aria-busy');
        expect(screen.queryByTestId('circle-loader')).not.toBeInTheDocument();
    });

    it('keeps an explicit sort state for a custom header', () => {
        render(<Header aria-sort="other" />);
        expect(screen.getByRole('columnheader')).toHaveAttribute('aria-sort', 'other');
    });
});
